import assert from 'node:assert/strict'
import { createCipheriv, randomBytes } from 'node:crypto'
import test from 'node:test'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildCookieHeader, decryptCookiePayload, parseCookieString, resolveModelsUrl } from '../lib/auth.js'
import { findBrowser } from '../lib/browser-login.js'
import {
  canonicalModelId,
  discoverDumateCatalog,
  discoverDumateModels,
  fallbackWireModelId,
  importGatewayModels,
  normalizeDumateRequestBody,
  resolveWireModelId,
  wireSupportsToolImage,
} from '../lib/catalog.js'
import { DumateAdapter } from '../lib/adapter.js'
import { Config } from '../lib/config.js'
import { DumateRuntime } from '../lib/runtime.js'
import { baiduSessionCookies, hasLoginSession, hasSessionHint, pickLoginCookies, readSavedSession, writeSavedSession } from '../lib/session-file.js'
import { projectChatRequest } from '../lib/project.js'
import { OpenAiSseParser } from '../lib/sse.js'

test('decrypts the desktop cookie layout', () => {
  const key = randomBytes(32)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const plain = JSON.stringify([{ name: 'bce-sessionid', value: 'abc', domain: '.baidu.com' }])
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const blob = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64')
  const cookies = decryptCookiePayload(key, blob)
  assert.equal(cookies[0].name, 'bce-sessionid')
  assert.equal(cookies[0].value, 'abc')
})

test('cookie header drops analytics domains', () => {
  const header = buildCookieHeader([
    { name: 'bce-sessionid', value: 'ok', domain: '.baidu.com' },
    { name: 'HMACCOUNT', value: 'skip', domain: '.hm.baidu.com' },
  ], 'console.bce.baidu.com')
  assert.equal(header, 'bce-sessionid=ok')
  assert.equal(parseCookieString('a=1; bce-sessionid="x y"').length, 2)
})

test('built-in roster is pruned to 12 real unique models with transparent wire routing and 429 fallback', () => {
  const models = discoverDumateModels({ userDataDir: '/definitely/missing/dumate', showRate: true })
  assert.equal(models.length, 12)
  assert.equal(models[0].id, 'qwen3.5-35b-a3b')
  assert.match(models[0].name, /0\.037pt\/k/)
  assert.equal(models[0].pointsPer1kIn, 0.0045)
  assert.equal(models[0].supportsImage, true)
  const qwen4 = models.find(model => model.id === 'qwen4-max')
  assert.ok(qwen4)
  assert.equal(qwen4.pointsPer1kIn, 5)
  assert.equal(qwen4.pointsPer1kOut, 15)
  assert.equal(qwen4.supportsImage, true)
  assert.equal(qwen4.reasoning, true)
  assert.equal(models.find(m => m.id === 'qwen3.8-max')?.pointsPer1kOut, 1.91)
  assert.equal(models.find(m => m.id === 'deepseek-v41-flash')?.supportsToolImage, true)
  assert.equal(models.find(m => m.id === 'doubao-seed-2-0-pro')?.supportsImage, true)
  assert.equal(models.find(m => m.id === 'deepseek-v4-pro')?.supportsImage, false)
  assert.equal(models.find(m => m.id === 'deepseek-v4-pro')?.reasoning, true)

  // Transparent wire routing + legacy canonicalization
  assert.equal(resolveWireModelId('deepseek-v41-flash'), 'dm-auto-model/text.L0')
  assert.equal(fallbackWireModelId('dm-auto-model/text.L0'), 'deepseek-v41-flash')
  assert.equal(fallbackWireModelId('qwen4-max'), 'dm-auto-model/text.L2')
  assert.equal(fallbackWireModelId('kimi-k31'), 'dm-auto-model/text.L1')
  assert.equal(canonicalModelId('dm-auto-model/text.L0'), 'deepseek-v41-flash')
  assert.equal(wireSupportsToolImage('dm-auto-model/text.L0', true), true)
  assert.equal(wireSupportsToolImage('deepseek-v41-flash', true), false)

  for (const hidden of [
    'model-text',
    'model-mm',
    'dm-auto-model/text.L0',
    'dm-auto-model/text.L1',
    'dm-auto-model/text.L2',
    'dm-auto-model/mm.L0',
    'dm-auto-model/mm.L1',
    'dm-auto-model/mm.L2',
    'glm-5',
    'deepseek-v4-flash-0731',
    'qwen2.5-vl-32b-instruct',
    'ernie-4.5-turbo-vl-32k',
    'qwen3.5-397b-a17b',
  ]) {
    assert.equal(models.some(m => m.id === hidden), false, `expected ${hidden} to be hidden from picker`)
  }
})

test('thinking normalization maps v41, levels (always/switchable), toggle, and non-reasoning models accurately', () => {
  // DeepSeek V4.1 / V4 channel (`v41`): explicit `reasoning_effort: "none"` required to disable
  const flashOff = normalizeDumateRequestBody({ model: 'deepseek-v41-flash', stream: true, reasoning_effort: 'off' })
  assert.equal(flashOff.reasoning_effort, 'none')
  assert.deepEqual(flashOff.thinking, { type: 'disabled' })
  assert.equal(flashOff.enable_thinking, false)
  assert.deepEqual(flashOff.stream_options, { include_usage: true })

  const v4ProMax = normalizeDumateRequestBody({ model: 'deepseek-v4-pro', stream: true, reasoning_effort: 'max' })
  assert.equal(v4ProMax.reasoning_effort, 'max')
  assert.deepEqual(v4ProMax.thinking, { type: 'enabled' })
  assert.equal(v4ProMax.enable_thinking, true)

  // Always-thinking native levels (`glm-53-flash`: low / medium / high)
  const glmLow = normalizeDumateRequestBody({ model: 'glm-53-flash', stream: true, reasoning_effort: 'low' })
  assert.equal(glmLow.reasoning_effort, 'low')
  assert.deepEqual(glmLow.thinking, { type: 'enabled' })
  assert.equal(glmLow.enable_thinking, true)

  const glmOffAttempt = normalizeDumateRequestBody({ model: 'glm-53-flash', stream: true, reasoning_effort: 'off' })
  assert.equal(glmOffAttempt.reasoning_effort, undefined)
  assert.equal(glmOffAttempt.thinking, undefined)

  // Switchable native levels (`kimi-k31`: off / low / medium / high)
  const kimiMed = normalizeDumateRequestBody({ model: 'kimi-k31', stream: true, reasoning_effort: 'medium' })
  assert.equal(kimiMed.reasoning_effort, 'medium')
  assert.deepEqual(kimiMed.thinking, { type: 'enabled' })
  const kimiOff = normalizeDumateRequestBody({ model: 'kimi-k31', stream: true, reasoning_effort: 'off' })
  assert.equal(kimiOff.reasoning_effort, 'none')
  assert.deepEqual(kimiOff.thinking, { type: 'disabled' })

  // Switchable toggle (`qwen38-flash`, `qwen4-max`, `qwen3.5-35b-a3b`, `doubao-seed-2-0-pro`, `qwen3.8-max`, `kimi-k3`)
  const qwenOn = normalizeDumateRequestBody({ model: 'qwen4-max', stream: true, reasoning_effort: 'high' })
  assert.equal(qwenOn.reasoning_effort, 'high')
  assert.deepEqual(qwenOn.thinking, { type: 'enabled' })
  assert.equal(qwenOn.enable_thinking, true)

  const qwen35Off = normalizeDumateRequestBody({ model: 'qwen3.5-35b-a3b', stream: true, reasoning_effort: 'off' })
  assert.equal(qwen35Off.reasoning_effort, 'none')
  assert.deepEqual(qwen35Off.thinking, { type: 'disabled' })
  assert.equal(qwen35Off.enable_thinking, false)

  // Unknown non-reasoning model ignores effort
  const plain = normalizeDumateRequestBody({ model: 'unknown-plain-model', stream: true, reasoning_effort: 'high' })
  assert.equal(plain.reasoning_effort, undefined)
  assert.equal(plain.thinking, undefined)
})

test('imports live /v1/models filtering internal/gated entries and exposes exact adapter reasoning specs', async () => {
  assert.equal(
    resolveModelsUrl('https://dumate-svc.baidu.com/gateway/apis/v1/chat/completions'),
    'https://dumate-svc.baidu.com/gateway/apis/v1/models',
  )
  const sample = [
    { id: 'BG-6.2-S', limit: { input: 1050000, output: 128000 }, modalities: { input: ['text', 'image'], output: ['text'] }, thinking: { mode: 'never' } },
    { id: 'glm-54', limit: { input: 1000000, output: 128000 }, modalities: { input: ['text', 'image'], output: ['text'] }, thinking: { mode: 'always', levels: ['low', 'medium', 'high'], default_effort: 'medium' } },
    { id: 'tmp1-model-text', limit: { input: 1000000, output: 384000 }, modalities: { input: ['text', 'image'], output: ['image'] }, thinking: { mode: 'never' } },
    { id: 'model-routing', limit: { input: 200000, output: 32000 }, modalities: { input: ['text'], output: ['text'] }, thinking: { mode: 'never' } },
    { id: 'model-text', limit: { input: 1000000, output: 384000 }, modalities: { input: ['text', 'image'], output: ['text'], tool_result: ['text', 'image'] }, thinking: { mode: 'never' } },
    { id: 'model-mm', limit: { input: 1000000, output: 384000 }, modalities: { input: ['text', 'image'], output: ['text'], tool_result: ['text', 'image'] }, thinking: { mode: 'never' } },
    { id: 'dm-auto-model/mm.L0', limit: { input: 1000000, output: 384000 }, modalities: { input: ['text', 'image'], output: ['text'], tool_result: ['text', 'image'] }, thinking: { mode: 'never' } },
    { id: 'glm-5', limit: { input: 1000000, output: 128000 }, modalities: { input: ['text'], output: ['text'] }, thinking: { mode: 'never' } },
    { id: 'qwen3.5-397b-a17b', limit: { input: 200000, output: 32000 }, modalities: { input: ['text'], output: ['text'] }, thinking: { mode: 'never' } },
    { id: 'qwen3-embedding-4b', limit: { input: 200000, output: 32000 }, modalities: { input: ['text'], output: ['text'] }, thinking: { mode: 'never' } },
    { id: 'qwen4-max', limit: { input: 983000, output: 128000 }, modalities: { input: ['text', 'image', 'video'], output: ['text'], tool_result: ['text'] }, thinking: { mode: 'switchable' } },
    { id: 'glm-53-flash', limit: { input: 1000000, output: 128000 }, modalities: { input: ['text', 'image', 'video'], output: ['text'], tool_result: ['text'] }, thinking: { mode: 'always', levels: ['low', 'medium', 'high'], default_effort: 'medium' } },
    { id: 'kimi-k31', limit: { input: 1048576, output: 128000 }, modalities: { input: ['text', 'image', 'video'], output: ['text'], tool_result: ['text'] }, thinking: { mode: 'switchable', levels: ['low', 'medium', 'high'], default_effort: 'low' } },
    { id: 'dm-auto-model/text.L0', limit: { input: 1000000, output: 384000 }, modalities: { input: ['text', 'image'], output: ['text'], tool_result: ['text', 'image'] }, thinking: { mode: 'never' } },
  ]
  const filtered = importGatewayModels(sample)
  assert.deepEqual(filtered.map(m => m.id), ['qwen4-max', 'glm-53-flash', 'kimi-k31'])
  assert.equal(filtered.find(m => m.id === 'qwen4-max')?.supportsToolImage, true)

  const customAllowed = importGatewayModels(sample, { allowGated: true })
  assert.equal(customAllowed.some(m => m.id === 'glm-54'), true)

  const cat = discoverDumateCatalog({ liveGatewayModels: sample, showRate: true })
  assert.equal(cat.source, 'gateway-live')

  const rt = new DumateRuntime(Config({ userDataDir: '/definitely/missing/dumate' }), async () => undefined)
  const adapter = new DumateAdapter(rt, '百度搭子')
  const glmResolved = await adapter.resolveModel('dumate', 'glm-53-flash')
  assert.deepEqual(glmResolved.reasoning?.efforts.map(e => e.id), ['low', 'medium', 'high'])
  assert.equal(glmResolved.reasoning?.defaultEffort, 'medium')
  assert.equal(glmResolved.defaultMaxTokens, 65_536)

  const kimiResolved = await adapter.resolveModel('dumate', 'kimi-k31')
  assert.deepEqual(kimiResolved.reasoning?.efforts.map(e => e.id), ['off', 'low', 'medium', 'high'])
  assert.equal(kimiResolved.reasoning?.defaultEffort, 'low')

  const qwen35Resolved = await adapter.resolveModel('dumate', 'qwen3.5-35b-a3b')
  assert.deepEqual(qwen35Resolved.reasoning?.efforts.map(e => e.id), ['off', 'high'])
  assert.equal(qwen35Resolved.reasoning?.defaultEffort, 'off')
  assert.deepEqual(qwen35Resolved.inputModalities, ['text', 'image'])
  assert.equal(qwen35Resolved.defaultMaxTokens, 32_000)

  assert.equal(filtered.find(m => m.id === 'qwen4-max')?.supportsToolImage, true)
  assert.equal(filtered.find(m => m.id === 'kimi-k31')?.supportsToolImage, true)
})

test('projects tools, tool images when supported, and keeps a text-only user message as a string', async () => {
  const body = await projectChatRequest({
    model: 'qwen3.5-35b-a3b',
    modelCap: 32_000,
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'hi' }] },
      {
        role: 'assistant',
        content: [{ type: 'tool-call', id: 'call_1', name: 'echo', arguments: '{"q":1}' }],
      },
      { role: 'tool', toolCallId: 'call_1', content: [{ type: 'text', text: 'pong' }] },
    ],
  })
  assert.equal(body.model, 'qwen3.5-35b-a3b')
  assert.equal(body.max_tokens, 32_000)
  const messages = body.messages
  assert.equal(messages[0].role, 'user')
  assert.equal(messages[0].content, 'hi')
  assert.equal(messages[1].tool_calls[0].function.name, 'echo')
  assert.equal(messages[2].tool_call_id, 'call_1')
  assert.equal(messages[2].content, 'pong')

  const withToolImg = await projectChatRequest({
    model: 'dm-auto-model/text.L0',
    modelCap: 384_000,
    supportsToolImage: true,
    resolveImage: async () => ({ data: 'QUJD', mimeType: 'image/png' }),
    messages: [
      {
        role: 'tool',
        toolCallId: 'call_img',
        content: [{ type: 'text', text: 'shot' }, { type: 'image', attachment: { width: 16, height: 16 } }],
      },
    ],
  })
  assert.equal(Array.isArray(withToolImg.messages[0].content), true)
  assert.equal(withToolImg.messages[0].content[1].type, 'image_url')
  assert.equal(withToolImg.messages[0].content[1].image_url.url, 'data:image/png;base64,QUJD')

  // Mid-history system updates stay in-history and text-only models omit images safely
  const textOnly = await projectChatRequest({
    model: 'glm-53',
    modelCap: 128_000,
    supportsImage: false,
    system: 'base system',
    resolveImage: async () => ({ data: 'QUJD', mimeType: 'image/png' }),
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'look' }, { type: 'image', attachment: { width: 16, height: 16 } }] },
      { role: 'system', content: [{ type: 'text', text: 'mid-turn update' }] },
    ],
  })
  assert.equal(textOnly.messages[0].role, 'system')
  assert.equal(textOnly.messages[0].content, 'base system')
  assert.equal(textOnly.messages[1].role, 'user')
  assert.match(textOnly.messages[1].content, /image omitted/i)
  assert.equal(textOnly.messages[2].role, 'system')
  assert.equal(textOnly.messages[2].content, 'mid-turn update')
})

test('parses text, cached usage, and stop', () => {
  const parser = new OpenAiSseParser()
  const raw = [
    'data: {"choices":[{"delta":{"content":"你"},"finish_reason":null}]}',
    '',
    'data: {"choices":[{"delta":{"content":"好"},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":2,"prompt_tokens_details":{"cached_tokens":1}}}',
    '',
    'data: [DONE]',
    '',
  ].join('\n')
  const chunks = [...parser.push(raw), ...parser.end()]
  const text = chunks.filter(chunk => chunk.type === 'text-delta').map(chunk => chunk.text).join('')
  assert.equal(text, '你好')
  const usage = chunks.find(chunk => chunk.type === 'usage').usage
  assert.equal(usage.inputTokens, 2)
  assert.equal(usage.cacheReadTokens, 1)
  assert.equal(usage.outputTokens, 2)
  assert.equal(chunks.at(-1).reason, 'stop')
})

test('parses a split tool call', () => {
  const parser = new OpenAiSseParser()
  const first = 'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_9","function":{"name":"echo","arguments":""}}]}}]}\n\n'
  const second = 'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{\\"q\\":1}"}}]},"finish_reason":"tool_calls"}]}\n\ndata: [DONE]\n\n'
  const chunks = [...parser.push(first), ...parser.push(second), ...parser.end()]
  const end = chunks.find(chunk => chunk.type === 'block-end' && chunk.block.type === 'tool-call')
  assert.equal(end.block.id, 'call_9')
  assert.equal(end.block.name, 'echo')
  assert.equal(end.block.arguments, '{"q":1}')
  assert.equal(chunks.at(-1).reason, 'tool-calls')
})

test('login cookies keep only the Baidu session pair', () => {
  const picked = pickLoginCookies([
    { name: 'BAIDUID', value: 'track', domain: '.baidu.com' },
    { name: 'bce-user-info', value: 'csrf', domain: 'console.bce.baidu.com' },
    { name: 'bce-sessionid', value: 'sess', domain: '.bce.baidu.com' },
    { name: 'other', value: 'nope', domain: 'example.com' },
  ])
  assert.deepEqual(picked.map(cookie => cookie.name), ['bce-sessionid', 'bce-user-info'])
  assert.equal(hasLoginSession(picked), true)
  assert.equal(hasLoginSession(picked.filter(cookie => cookie.name !== 'bce-user-info')), false)
  const wider = baiduSessionCookies([
    ...picked,
    { name: 'BDUSS', value: 'bd', domain: '.baidu.com' },
    { name: 'HMACCOUNT', value: 'skip', domain: '.hm.baidu.com' },
    { name: 'other', value: 'nope', domain: 'example.com' },
  ])
  assert.equal(wider.some(cookie => cookie.name === 'HMACCOUNT'), false)
  assert.equal(wider.some(cookie => cookie.name === 'other'), false)
  assert.equal(hasSessionHint(wider), true)
  assert.equal(hasSessionHint(wider.filter(cookie => cookie.name === 'bce-user-info')), false)
})

test('saved browser session round-trips without loosening the file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dumate-session-'))
  const path = join(dir, 'session.json')
  try {
    writeSavedSession('bce-sessionid=sess; bce-user-info=csrf', '测试账号', path)
    assert.equal(statSync(path).mode & 0o777, 0o600)
    const saved = readSavedSession(path)
    assert.equal(saved.accountName, '测试账号')
    assert.match(saved.cookie, /bce-sessionid=sess/)
    assert.equal(readSavedSession(join(dir, 'missing.json')), undefined)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a missing browser override is reported without reading a binary', () => {
  const previous = process.env.DUMATE_BROWSER_PATH
  process.env.DUMATE_BROWSER_PATH = join(tmpdir(), 'no-such-dumate-browser')
  try {
    assert.throws(() => findBrowser(), /DUMATE_BROWSER_PATH/)
  } finally {
    if (previous === undefined) delete process.env.DUMATE_BROWSER_PATH
    else process.env.DUMATE_BROWSER_PATH = previous
  }
})

test('SSE rejects truncated EOF, accumulates split tool names, handles missing index, split CRLF, and interleaved reasoning', () => {
  // 1. Truncated EOF without [DONE] or finish_reason must error and withhold incomplete tool call
  const trunc = new OpenAiSseParser()
  const truncChunks = [
    ...trunc.push('data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c_part","function":{"name":"run","arguments":"{\\"x\\":"}}]}}]}\n\n'),
    ...trunc.end(),
  ]
  assert.equal(truncChunks.some(c => c.type === 'block-end' && c.block.type === 'tool-call'), false)
  assert.equal(truncChunks.at(-1)?.type, 'finish')
  assert.equal(truncChunks.at(-1)?.reason, 'error')

  // 2. Split tool name + missing index correlated by id
  const splitTool = new OpenAiSseParser()
  const splitChunks = [
    ...splitTool.push('data: {"choices":[{"delta":{"tool_calls":[{"id":"c_name","function":{"name":"get_"}}]}}]}\n\n'),
    ...splitTool.push('data: {"choices":[{"delta":{"tool_calls":[{"id":"c_name","function":{"name":"price","arguments":"{\\"k\\":1}"}}]},"finish_reason":"tool_calls"}]}\n\ndata: [DONE]\n\n'),
    ...splitTool.end(),
  ]
  const ends = splitChunks.filter(c => c.type === 'block-end' && c.block.type === 'tool-call')
  assert.equal(ends.length, 1)
  assert.equal(ends[0].block.name, 'get_price')
  assert.equal(ends[0].block.arguments, '{"k":1}')

  // 3. Cross-chunk CRLF split in multi-line data event + interleaved reasoning -> text -> reasoning
  const inter = new OpenAiSseParser()
  const interChunks = [
    ...inter.push('data: {"choices":[{"delta":{"reasoning_content":"A"}}]}\r'),
    ...inter.push('\n\r\ndata: {"choices":[{"delta":{"content":"mid"}}]}\n\ndata: {"choices":[{"delta":{"reasoning_content":"B"}}],"finish_reason":"stop"}\n\ndata: [DONE]\n\n'),
    ...inter.end(),
  ]
  const blockEnds = interChunks.filter(c => c.type === 'block-end').map(c => `${c.block.type}:${c.block.text}`)
  assert.deepEqual(blockEnds, ['reasoning:A', 'text:mid', 'reasoning:B'])
})

test('DSH runtime credentialOptions forwards custom sessionPath and projectChatRequest sanitizes maxTokens and empty toolCallId', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dumate-sess-iso-'))
  const customSession = join(dir, 'custom-session.json')
  try {
    const rt = new DumateRuntime(Config({ userDataDir: join(dir, 'missing') }), async () => undefined, {
      sessionPath: customSession,
    })
    assert.equal(rt.credentialOptions().sessionPath, customSession)

    const body = await projectChatRequest({
      model: 'qwen3.5-35b-a3b',
      modelCap: 32_000,
      maxTokens: 1234.9,
      messages: [
        { role: 'tool', toolCallId: '', source: { callId: 'call_real' }, content: [{ type: 'text', text: 'ok' }] },
      ],
    })
    assert.equal(body.max_tokens, 1234)
    assert.equal(body.messages[0].tool_call_id, 'call_real')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
