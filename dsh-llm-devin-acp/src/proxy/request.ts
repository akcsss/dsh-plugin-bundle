/**
 * Build `GetChatMessage` and `GetCliModelConfigs` requests for the Devin client.
 *
 * Proxy chat calls preserve per-session trajectory/cascade/fingerprint identity
 * and deterministic per-message UUIDs so consecutive steps keep warm KV-cache
 * affinity on the upstream replica. Tool descriptions go into the system prompt:
 * the upstream treats the tool-definition description field as a classification
 * hint, so that field is the tool name and natural-language schema annotations
 * are stripped. Historical images stay attached in `user`/`tool` messages so
 * consecutive steps do not invalidate the KV-cache prefix; offloaded occurrences
 * (`block.offloaded === true`) become deterministic placeholders, and exceeding
 * the request image budget fails with `IMAGE_OFFLOAD_REQUIRED`.
 * @module dsh-llm-devin-acp/proxy/request
 */

import { createHash, randomBytes, randomUUID } from 'node:crypto'
import {
  IMAGE_OFFLOAD_REQUIRED_CODE, LlmError, offloadedImageText, requiredImageOffload,
  type ContentBlock, type GenerateOptions, type ImageBlock, type RequestMessage, type ToolSchema,
} from '@deepseek-ai/dsh-llm'
import {
  DEFAULT_PROXY_IMAGE_OFFLOAD_BYTE_QUANTUM, DEFAULT_PROXY_IMAGE_OFFLOAD_COUNT_QUANTUM,
  DEFAULT_PROXY_MAX_IMAGE_BYTES, DEFAULT_PROXY_MAX_IMAGES,
} from '../config.ts'
import type { Effort } from '../catalog.ts'
import {
  ProtoWriter, fieldMap, stringValue, submessage, varintValue, wireFields,
} from './proto.ts'
import type { ImageResolver } from '../history.ts'

/** Connect path for CLI model configs (includes per-model cache keepalive TTLs). */
export const CLI_MODEL_CONFIGS_PATH = '/exa.api_server_pb.ApiServerService/GetCliModelConfigs'
/** Default prompt cache TTL (5 minutes) when the server configures no keepalive interval. */
export const DEFAULT_PROMPT_CACHE_TTL_MS = 300_000
/** Extended prompt cache TTL (1 hour) when upstream reports 1h cache creation tokens. */
export const EXTENDED_1H_CACHE_TTL_MS = 3_600_000

/** Sticky session identity reused across steps of one proxy conversation. */
export interface ProxySessionIdentity {
  readonly fingerprint: string
  readonly trajectoryId: string
  readonly cascadeId: string
}

/**
 * Create a fresh sticky proxy session identity.
 * @returns random fingerprint, trajectory id, and cascade id.
 */
export function createProxySession(): ProxySessionIdentity {
  return {
    fingerprint: randomBytes(FINGERPRINT_BYTES).toString('hex'),
    trajectoryId: randomUUID(),
    cascadeId: randomUUID(),
  }
}

function stableMessageUuid(seed: string): string {
  const bytes = createHash('sha256').update(seed).digest().subarray(0, 16)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

/** Client identity reported in request metadata, matching the official CLI. */
export const CLIENT_IDE = 'chisel'
/** Fallback client version when the local CLI has not been probed. */
export const FALLBACK_CLIENT_VERSION = '3000.16.16'
/** Bytes of random device fingerprint (encoded as twice as many hex characters). */
const FINGERPRINT_BYTES = 366

/** ChatMessagePrompt.source: user. */
const SOURCE_USER = 1
/** ChatMessagePrompt.source: assistant history (the upstream names this SYSTEM). */
const SOURCE_ASSISTANT = 2
/** ChatMessagePrompt.source: tool result. */
const SOURCE_TOOL = 4
/** GetChatMessageRequest.request_type: CASCADE. */
const REQUEST_TYPE_CASCADE = 5
/** Planner mode DEFAULT. */
const PLANNER_MODE_DEFAULT = 1
/** CortexTrajectoryType CASCADE. */
const TRAJECTORY_TYPE_CASCADE = 4
/** CortexStepType USER_INPUT. */
const STEP_TYPE_USER_INPUT = 14

/** Completion settings the public clients pin. */
const MAX_TOKENS = 128_000
const MAX_NEWLINES = 400
const TEMPERATURE = 1
const TOP_K = 40
const TOP_P = 0.95

const HISTORY_IMAGE = '[Image omitted from history]'
const UNREADABLE_IMAGE = '[image attachment could not be read]'

/** One image the current turn may attach. */
interface PromptImage {
  base64: string
  mimeType: string
}

/** One tool call on an assistant turn. */
interface PromptToolCall {
  id: string
  name: string
  argumentsJson: string
}

/** One ChatMessagePrompt. */
interface ChatPrompt {
  id: string
  source: number
  text: string
  toolCalls: PromptToolCall[]
  toolCallId: string
  isError: boolean
  images: PromptImage[]
  thinking: string
}

/** Optional per-request image count and base64 byte budget for proxy calls. */
export interface ProxyImageBudget {
  maxImages?: number
  maxBytes?: number
  countQuantum?: number
  byteQuantum?: number
}

/** Services the request builder needs from the runtime. */
export interface ProxyRequestInput {
  /** API key placed in metadata field 3. Never logged. */
  apiKey: string
  /** Client version string (`ide_version` and `extension_version`). */
  version: string
  /** OS name the metadata reports. */
  platform: string
  /** Upstream model uid, including the thought-level suffix when the model has one. */
  modelUid: string
  /** Sticky session identity reused across consecutive steps. */
  session?: ProxySessionIdentity
  /** Optional image budget override; omitted fields fall back to config defaults. */
  imageBudget?: ProxyImageBudget
  /** DSH request. */
  options: GenerateOptions
  /** Reads one image attachment. */
  resolveImage: ImageResolver
}

/**
 * Upstream model uid for one catalog entry and the effort this turn runs at.
 * Fusion pairings and models without a known level keep their option value.
 * @param value - catalog option value (already includes the default level).
 * @param effort - selected effort, when the model offers levels.
 * @returns the uid `chat_model_uid` carries.
 */
export function modelUidFor(value: string, effort: Effort | undefined): string {
  if (effort === undefined) return value
  const stripped = value.replace(/-(none|minimal|low|medium|high|xhigh|max)$/, '')
  if (stripped === value) return value
  return `${stripped}-${effort === 'off' ? 'none' : effort}`
}

/**
 * Chat uid for a proxy call. Fusion pairings are not themselves chat models;
 * the request uses the lead uid (the portion before `-sidekick-`).
 * @param value - catalog option value or route id.
 * @param effort - selected effort, when the model offers levels.
 * @returns the uid `chat_model_uid` carries.
 */
export function chatModelUid(value: string, effort: Effort | undefined): string {
  if (value.startsWith('fusion-')) {
    const lead = value.slice('fusion-'.length).split('-sidekick-')[0] ?? ''
    if (lead.length > 0) return modelUidFor(lead, effort)
  }
  return modelUidFor(value, effort)
}

function stripSchema(value: unknown, propertyNames: boolean): unknown {
  if (Array.isArray(value)) return value.map(item => stripSchema(item, false))
  if (value === null || typeof value !== 'object') return value
  const out: Record<string, unknown> = {}
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (!propertyNames && (key === 'description' || key === 'title' || key === '$comment' || key.toLowerCase().startsWith('x-'))) continue
    if (!propertyNames && (key === 'const' || key === 'default' || key === 'enum' || key === 'example' || key === 'examples')) {
      out[key] = child
      continue
    }
    out[key] = stripSchema(child, key === 'properties')
  }
  return out
}

function toolSection(tools: readonly ToolSchema[]): string {
  const lines: string[] = []
  for (const tool of tools) {
    const description = tool.description.trim()
    if (description.length === 0) continue
    lines.push(`\`${tool.name}\``)
    lines.push(description)
    lines.push('')
  }
  return lines.join('\n').trim()
}

function systemPromptOf(options: GenerateOptions, tools: readonly ToolSchema[], systemMessages: readonly string[]): string {
  const base = [options.system ?? '', ...systemMessages].map(part => part.trim()).filter(part => part.length > 0).join('\n\n')
  const section = toolSection(tools)
  if (section.length === 0) return base
  const headed = `# tools\n\n${section}`
  return base.length === 0 ? headed : `${base}\n\n${headed}`
}

function offloadedPlaceholder(block: ImageBlock): string {
  const attachment = block.attachment as { attachmentId?: unknown } | undefined
  return typeof attachment?.attachmentId === 'string' && attachment.attachmentId.length > 0
    ? offloadedImageText(block.attachment)
    : HISTORY_IMAGE
}

function textOf(blocks: readonly ContentBlock[], allowImages: boolean): string {
  const parts: string[] = []
  for (const block of blocks) {
    switch (block?.type) {
      case 'text':
        if (block.text.length > 0) parts.push(block.text)
        break
      case 'reasoning':
        break
      case 'image':
        if (block.offloaded === true) parts.push(offloadedPlaceholder(block))
        else if (!allowImages) parts.push(HISTORY_IMAGE)
        break
      case 'file':
        parts.push(`[file attachment: ${String((block as { name?: unknown }).name ?? 'unnamed')}]`)
        break
      case 'tool-call':
        break
      default: {
        const label = block?.type
        if (typeof label === 'string' && label.length > 0 && label !== 'tool-addition' && label !== 'tool-removal') {
          parts.push(`[${label}]`)
        }
      }
    }
  }
  return parts.join('\n')
}

function thinkingOf(blocks: readonly ContentBlock[]): string {
  const parts: string[] = []
  for (const block of blocks) {
    if (block?.type === 'reasoning' && block.text.length > 0) parts.push(block.text)
  }
  return parts.join('\n')
}

function toolCallsOf(blocks: readonly ContentBlock[]): PromptToolCall[] {
  const calls: PromptToolCall[] = []
  for (const block of blocks) {
    if (block?.type !== 'tool-call') continue
    calls.push({ id: String(block.id), name: block.name, argumentsJson: block.arguments })
  }
  return calls
}

type ImageResolutionCache = Map<string, Promise<{ data: string; mimeType: string } | undefined>>

async function resolveBlockImage(
  block: ImageBlock,
  resolveImage: ImageResolver,
  cache: ImageResolutionCache,
): Promise<{ data: string; mimeType: string } | undefined> {
  const attachment = block.attachment as { attachmentId?: unknown } | undefined
  const key = typeof attachment?.attachmentId === 'string' && attachment.attachmentId.length > 0
    ? attachment.attachmentId
    : undefined
  if (key !== undefined) {
    const cached = cache.get(key)
    if (cached !== undefined) return cached
  }
  const task = resolveImage({ attachment: block.attachment }).catch(() => undefined)
  if (key !== undefined) cache.set(key, task)
  return task
}

async function imagesOf(
  blocks: readonly ContentBlock[],
  resolveImage: ImageResolver,
  attach: boolean,
  cache: ImageResolutionCache,
): Promise<{ images: PromptImage[]; failed: boolean; blockBytes: Map<ContentBlock, number> }> {
  const blockBytes = new Map<ContentBlock, number>()
  if (!attach) return { images: [], failed: false, blockBytes }
  const images: PromptImage[] = []
  let failed = false
  for (const block of blocks) {
    if (block?.type !== 'image' || block.offloaded === true) continue
    const resolved = await resolveBlockImage(block, resolveImage, cache)
    if (resolved === undefined || resolved.data.length === 0) {
      failed = true
      blockBytes.set(block, 0)
      continue
    }
    const data = resolved.data.startsWith('data:') ? (resolved.data.split(',')[1] ?? '') : resolved.data
    if (data.length === 0) {
      failed = true
      blockBytes.set(block, 0)
      continue
    }
    blockBytes.set(block, data.length)
    images.push({ base64: data, mimeType: resolved.mimeType.length > 0 ? resolved.mimeType : 'image/png' })
  }
  return { images, failed, blockBytes }
}

function encodeMetadata(into: ProtoWriter, input: ProxyRequestInput, fingerprint: string): void {
  const version = input.version.length > 0 ? input.version : FALLBACK_CLIENT_VERSION
  into.string(1, CLIENT_IDE)
  into.string(2, version)
  into.string(3, input.apiKey)
  into.string(4, 'en')
  into.string(5, input.platform)
  into.string(7, version)
  into.string(12, CLIENT_IDE)
  into.string(31, fingerprint)
}

function encodePrompt(into: ProtoWriter, prompt: ChatPrompt): void {
  into.string(1, prompt.id)
  into.varint(2, prompt.source)
  into.string(3, prompt.text)
  for (const call of prompt.toolCalls) {
    into.message(6, nested => {
      nested.string(1, call.id)
      nested.string(2, call.name)
      nested.string(3, call.argumentsJson)
    })
  }
  into.string(7, prompt.toolCallId)
  into.bool(9, prompt.isError)
  for (const image of prompt.images) {
    into.message(10, nested => {
      nested.string(1, image.base64)
      nested.string(2, image.mimeType)
    })
  }
  into.string(11, prompt.thinking)
}

function encodeTool(into: ProtoWriter, tool: ToolSchema): void {
  const schema = JSON.stringify(stripSchema(tool.parameters, false))
  into.string(1, tool.name)
  into.string(2, tool.name)
  into.string(3, schema)
}

function encodeConfiguration(into: ProtoWriter): void {
  into.varint(1, 1)
  into.varint(2, MAX_TOKENS)
  into.varint(3, MAX_NEWLINES)
  into.double(5, TEMPERATURE)
  into.varint(7, TOP_K)
  into.double(8, TOP_P)
}

function encodeTrajectory(into: ProtoWriter, trajectoryId: string): void {
  into.string(1, trajectoryId)
  into.varint(3, TRAJECTORY_TYPE_CASCADE)
  into.varint(4, STEP_TYPE_USER_INPUT)
}

/**
 * Encode one `GetChatMessageRequest` and report how many images remain attached.
 * @param input - account, model, and the DSH request.
 * @returns the protobuf body (not yet Connect-framed) and retained image count.
 * @throws {LlmError} `IMAGE_OFFLOAD_REQUIRED` when retained images exceed the budget.
 */
export async function encodeChatRequestDetailed(input: ProxyRequestInput): Promise<{ body: Uint8Array; retainedImages: number }> {
  const tools = input.options.tools ?? []
  const messages = input.options.messages.filter(message => message.role !== 'developer')
  const systemTexts: string[] = []
  for (const message of messages) {
    if (message.role !== 'system') continue
    const text = (message.content as readonly ContentBlock[])
      .filter((block): block is ContentBlock & { type: 'text'; text: string } => block?.type === 'text' && block.text.trim().length > 0)
      .map(block => block.text.trim())
      .join('\n')
    if (text.length > 0) systemTexts.push(text)
  }
  const imageCache: ImageResolutionCache = new Map()
  const allBlockBytes = new Map<ContentBlock, number>()
  const inputMessages: RequestMessage[] = []
  const prompts: ChatPrompt[] = []
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index]
    if (message === undefined || message.role === 'system') continue
    if (message.role === 'user' || message.role === 'tool') inputMessages.push(message)
    const promptIndex = prompts.length
    const blocks = message.content as readonly ContentBlock[]
    const allowImages = message.role !== 'assistant'
    const { images, failed, blockBytes } = await imagesOf(blocks, input.resolveImage, allowImages, imageCache)
    for (const [block, bytes] of blockBytes) allBlockBytes.set(block, bytes)
    const text = textOf(blocks, allowImages)
    const withFailure = failed ? (text.length > 0 ? `${text}\n${UNREADABLE_IMAGE}` : UNREADABLE_IMAGE) : text
    const rawId = (message as { id?: unknown }).id
    const assistantCalls = message.role === 'assistant' ? toolCallsOf(blocks) : []
    const toolCallId = message.role === 'tool' ? String(message.toolCallId) : ''
    const promptId = stableMessageUuid(
      typeof rawId === 'string' && rawId.length > 0
        ? `msg:${rawId}`
        : JSON.stringify([promptIndex, message.role, withFailure, assistantCalls, toolCallId]),
    )
    if (message.role === 'assistant') {
      prompts.push({
        id: promptId,
        source: SOURCE_ASSISTANT,
        text: withFailure,
        toolCalls: assistantCalls,
        toolCallId: '',
        isError: false,
        images: [],
        thinking: thinkingOf(blocks),
      })
    } else if (message.role === 'tool') {
      prompts.push({
        id: promptId,
        source: SOURCE_TOOL,
        text: withFailure,
        toolCalls: [],
        toolCallId,
        isError: message.isError === true,
        images,
        thinking: '',
      })
    } else {
      prompts.push({
        id: promptId,
        source: SOURCE_USER,
        text: withFailure,
        toolCalls: [],
        toolCallId: '',
        isError: false,
        images,
        thinking: '',
      })
    }
  }
  const maxImages = input.imageBudget?.maxImages ?? DEFAULT_PROXY_MAX_IMAGES
  const maxBytes = input.imageBudget?.maxBytes ?? DEFAULT_PROXY_MAX_IMAGE_BYTES
  const countQuantum = Math.min(
    input.imageBudget?.countQuantum ?? DEFAULT_PROXY_IMAGE_OFFLOAD_COUNT_QUANTUM,
    maxImages,
  )
  const byteQuantum = input.imageBudget?.byteQuantum ?? DEFAULT_PROXY_IMAGE_OFFLOAD_BYTE_QUANTUM
  const offloadImages = requiredImageOffload(
    inputMessages,
    // `allBlockBytes` already holds exact base64 string lengths (`data.length`).
    { representation: 'raw', maxImages, maxBytes, countQuantum, byteQuantum },
    block => allBlockBytes.get(block) ?? 0,
  )
  if (offloadImages > 0) {
    throw new LlmError(
      `Devin proxy request images exceed the route image budget; ${String(offloadImages)} more oldest occurrence(s) must be offloaded.`,
      IMAGE_OFFLOAD_REQUIRED_CODE,
      { offloadImages },
    )
  }
  const fingerprint = input.session?.fingerprint ?? randomBytes(FINGERPRINT_BYTES).toString('hex')
  const trajectoryId = input.session?.trajectoryId ?? randomUUID()
  const cascadeId = input.session?.cascadeId ?? randomUUID()
  const writer = new ProtoWriter()
  writer.message(1, nested => { encodeMetadata(nested, input, fingerprint) })
  writer.string(2, systemPromptOf(input.options, tools, systemTexts))
  for (const prompt of prompts) writer.message(3, nested => { encodePrompt(nested, prompt) })
  writer.varint(7, REQUEST_TYPE_CASCADE)
  writer.message(8, encodeConfiguration)
  for (const tool of tools) writer.message(10, nested => { encodeTool(nested, tool) })
  writer.message(15, nested => { encodeTrajectory(nested, trajectoryId) })
  writer.string(16, cascadeId)
  writer.varint(20, PLANNER_MODE_DEFAULT)
  writer.string(21, input.modelUid)
  writer.string(22, randomUUID())
  const retainedImages = prompts.reduce((sum, prompt) => sum + prompt.images.length, 0)
  return { body: writer.finish(), retainedImages }
}

/**
 * Encode one `GetChatMessageRequest`.
 * @param input - account, model, and the DSH request.
 * @returns the protobuf body (not yet Connect-framed).
 */
export async function encodeChatRequest(input: ProxyRequestInput): Promise<Uint8Array> {
  return (await encodeChatRequestDetailed(input)).body
}

function encodeKeepaliveConfiguration(into: ProtoWriter, maxTokens: number): void {
  into.varint(1, 1)
  into.varint(2, maxTokens)
  into.varint(3, 1)
  into.double(5, TEMPERATURE)
  into.varint(7, TOP_K)
  into.double(8, TOP_P)
}

/**
 * Rebuild a recorded `GetChatMessageRequest` payload for a silent cache-keepalive ping:
 * every prefix field (metadata, system, prompts, images, tools, trajectory, cascadeId, modelUid)
 * stays byte-identical while rotating `execution_id` (field 22) and optionally capping output
 * generation in `configuration` (field 8, default `max_tokens = 1`).
 * @param requestBody - previously encoded `GetChatMessageRequest` protobuf bytes.
 * @param maxTokens - output token cap (`1` by default, or `null` to keep original config).
 * @returns a fresh protobuf body ready for `streamChat`.
 */
export function buildKeepalivePingBody(requestBody: Uint8Array, maxTokens: number | null = 1): Uint8Array {
  const writer = new ProtoWriter()
  let wroteConfig = false
  let wroteExecId = false
  for (const entry of wireFields(requestBody)) {
    if (entry.field === 8 && entry.bytes !== undefined) {
      wroteConfig = true
      if (maxTokens === null) writer.bytes(8, entry.bytes)
      else writer.message(8, nested => encodeKeepaliveConfiguration(nested, maxTokens))
      continue
    }
    if (entry.field === 22) {
      wroteExecId = true
      writer.string(22, randomUUID())
      continue
    }
    if (entry.varint !== undefined) writer.varint(entry.field, entry.varint)
    else if (entry.bytes !== undefined) writer.bytes(entry.field, entry.bytes)
  }
  if (!wroteConfig) {
    if (maxTokens === null) writer.message(8, encodeConfiguration)
    else writer.message(8, nested => encodeKeepaliveConfiguration(nested, maxTokens))
  }
  if (!wroteExecId) writer.string(22, randomUUID())
  return writer.finish()
}

/**
 * Decode per-model prompt-cache keepalive intervals (`client_traits.cache_keepalive.ping_interval_seconds`)
 * from a `GetCliModelConfigs` protobuf response.
 * @param data - raw protobuf payload from `GetCliModelConfigs`.
 * @returns map of model uid / base slug to cache TTL in milliseconds.
 */
export function parseCliModelCacheTtls(data: Uint8Array): Record<string, number> {
  const out: Record<string, number> = {}
  if (data.length === 0) return out
  let root: ReturnType<typeof fieldMap>
  try {
    root = fieldMap(data)
  } catch {
    return out
  }
  for (const entry of root.get(1) ?? []) {
    if (entry.bytes === undefined) continue
    try {
      const cfg = fieldMap(entry.bytes)
      const traits = submessage(cfg, 35)
      const keepalive = traits === undefined ? undefined : submessage(traits, 1)
      const rawSeconds = keepalive === undefined ? undefined : varintValue(keepalive, 2)
      if (rawSeconds === undefined) continue
      const seconds = Number(rawSeconds)
      if (!Number.isFinite(seconds) || seconds <= 0) continue
      const ttlMs = seconds * 1_000
      const uid = stringValue(cfg, 22)?.trim() ?? ''
      if (uid.length > 0) out[uid] = ttlMs
      const info = submessage(cfg, 23)
      const slug = (info === undefined ? undefined : stringValue(info, 23))?.trim() ?? ''
      if (slug.length > 0 && out[slug] === undefined) out[slug] = ttlMs
    } catch {
      // Skip malformed entry and continue decoding the remaining catalog.
    }
  }
  return out
}

/**
 * Encode the unary `GetCascadeModelConfigs` request (metadata only).
 * @param apiKey - account key.
 * @param version - client version.
 * @param platform - OS name.
 * @returns the protobuf body.
 */
export function encodeModelConfigsRequest(apiKey: string, version: string, platform: string): Uint8Array {
  const fingerprint = randomBytes(FINGERPRINT_BYTES).toString('hex')
  const writer = new ProtoWriter()
  writer.message(1, nested => {
    encodeMetadata(nested, {
      apiKey,
      version,
      platform,
      modelUid: '',
      options: { provider: '', model: '', messages: [] },
      resolveImage: () => Promise.resolve(undefined),
    }, fingerprint)
  })
  return writer.finish()
}
