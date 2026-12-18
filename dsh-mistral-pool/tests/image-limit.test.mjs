import test from 'node:test'
import assert from 'node:assert/strict'
import { isImageLimitUpstreamError } from '../lib/image-budget.js'

const check = args => isImageLimitUpstreamError({ status: 400, sentImageCount: 2, ...args })

test('#20: unrelated token counts, IDs and code prefixes must not trigger image offload', () => {
  for (const message of ['prompt is 3051 tokens over the context limit', 'prompt is 3052 tokens over the context limit',
    'request ID: 3051', '3051', 'code 30510', 'code 3051.5', 'decode: 3051', '{"code":"3051X"}', '{"code":30510}', '{"request":3051}']) {
    assert.equal(check({ message }), false, message)
    assert.equal(check({ bodyText: message }), false, message)
  }
})

test('#20: structured, JSON and ACP error codes retain the existing status and image guards', () => {
  for (const args of [{ code: 3051 }, { code: '3051' }, { message: 'Mistral API error (HTTP 400, code 3051)' },
    { bodyText: '{"error":{"code":"3051"}}' }, { bodyText: '{"code": 3051}' }, { message: 'code=3051' }]) {
    assert.equal(check(args), true)
    assert.equal(check({ ...args, status: undefined }), true)
    assert.equal(check({ ...args, status: 429 }), false)
    assert.equal(check({ ...args, sentImageCount: 1 }), false)
  }
  assert.equal(check({ message: 'too many images' }), true)
})
