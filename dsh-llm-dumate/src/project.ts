/**
 * Project a DSH model request into the OpenAI chat body DuMate accepts.
 * @module dsh-llm-dumate/project
 */

import { normalizeDumateRequestBody, reasoningSpecFor, type DumateReasoningSpec } from './catalog.ts'

/** Image bytes already encoded for a data URL. */
export interface ProjectImage {
  data: string
  mimeType: string
}

interface LooseBlock {
  type?: string
  text?: string
  id?: string
  name?: string
  arguments?: string
  attachment?: { width?: number; height?: number; name?: string }
}

interface LooseMessage {
  role?: string
  content?: readonly LooseBlock[]
  toolCallId?: string
  isError?: boolean
}

/** Inputs needed to build one chat-completions body. */
export interface ProjectInput {
  model: string
  modelCap: number
  messages: readonly LooseMessage[]
  system?: string
  tools?: readonly { name?: string; description?: string; parameters?: Record<string, unknown>; deferLoading?: true }[]
  reasoningEffort?: string
  reasoningSpec?: DumateReasoningSpec
  supportsImage?: boolean
  supportsToolImage?: boolean
  maxTokens?: number
  temperature?: number
  stop?: readonly string[]
  resolveImage?: (block: LooseBlock) => Promise<ProjectImage | undefined>
}

function textOf(blocks: readonly LooseBlock[] | undefined): string {
  if (blocks === undefined) return ''
  const parts: string[] = []
  for (const block of blocks) {
    if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
    else if (block.type === 'file') parts.push(`[file: ${block.attachment?.name ?? 'attachment'}]`)
  }
  return parts.join('')
}

async function userContent(
  blocks: readonly LooseBlock[],
  supportsImage: boolean,
  resolveImage: ProjectInput['resolveImage'],
): Promise<unknown> {
  const parts: Record<string, unknown>[] = []
  for (const block of blocks) {
    if (block.type === 'text' && typeof block.text === 'string' && block.text.length > 0) {
      parts.push({ type: 'text', text: block.text })
    } else if (block.type === 'file') {
      parts.push({ type: 'text', text: `[file: ${block.attachment?.name ?? 'attachment'}]` })
    } else if (block.type === 'image') {
      if (!supportsImage) {
        parts.push({ type: 'text', text: '[image omitted: model does not support images]' })
        continue
      }
      const image = resolveImage === undefined ? undefined : await resolveImage(block).catch(() => undefined)
      if (image === undefined) parts.push({ type: 'text', text: '[image]' })
      else parts.push({
        type: 'image_url',
        image_url: { url: `data:${image.mimeType};base64,${image.data}` },
      })
    }
  }
  if (parts.every(part => part.type === 'text')) {
    return parts.map(part => String(part.text ?? '')).join('\n')
  }
  return parts
}

async function toolContent(
  blocks: readonly LooseBlock[],
  isError: boolean,
  supportsToolImage: boolean,
  resolveImage: ProjectInput['resolveImage'],
): Promise<unknown> {
  const hasImage = supportsToolImage && blocks.some(block => block.type === 'image')
  if (!hasImage) {
    const body = textOf(blocks)
    return isError ? `Error: ${body}` : body
  }
  const parts: Record<string, unknown>[] = []
  let prefixed = !isError
  for (const block of blocks) {
    if (block.type === 'text' && typeof block.text === 'string' && block.text.length > 0) {
      const text = prefixed ? block.text : `Error: ${block.text}`
      prefixed = true
      parts.push({ type: 'text', text })
    } else if (block.type === 'file') {
      parts.push({ type: 'text', text: `[file: ${block.attachment?.name ?? 'attachment'}]` })
    } else if (block.type === 'image') {
      const image = resolveImage === undefined ? undefined : await resolveImage(block).catch(() => undefined)
      if (image === undefined) parts.push({ type: 'text', text: '[image]' })
      else parts.push({
        type: 'image_url',
        image_url: { url: `data:${image.mimeType};base64,${image.data}` },
      })
    }
  }
  if (!prefixed) parts.unshift({ type: 'text', text: 'Error:' })
  return parts
}

function toolCallsOf(blocks: readonly LooseBlock[]): Record<string, unknown>[] {
  const calls: Record<string, unknown>[] = []
  for (const block of blocks) {
    if (block.type !== 'tool-call') continue
    calls.push({
      id: typeof block.id === 'string' && block.id.length > 0 ? block.id : `call_${calls.length}`,
      type: 'function',
      function: {
        name: typeof block.name === 'string' && block.name.length > 0 ? block.name : 'tool',
        arguments: typeof block.arguments === 'string' && block.arguments.length > 0 ? block.arguments : '{}',
      },
    })
  }
  return calls
}

/**
 * Build the JSON body for one DuMate chat completion.
 * @param input - the DSH request plus the model's output cap.
 * @returns a normalized request body.
 */
export async function projectChatRequest(input: ProjectInput): Promise<Record<string, unknown>> {
  let systemText = input.system ?? ''
  const messages: Record<string, unknown>[] = []
  for (const message of input.messages) {
    const blocks = message.content ?? []
    if (message.role === 'system') {
      const text = textOf(blocks)
      if (text.length > 0) {
        if (messages.length === 0 && systemText.length === 0) systemText = text
        else messages.push({ role: 'system', content: text })
      }
      continue
    }
    if (message.role === 'developer') {
      const text = textOf(blocks)
      if (text.length > 0) messages.push({ role: 'user', content: text })
      continue
    }
    if (message.role === 'tool') {
      const fallback = (message as { source?: { callId?: unknown } }).source?.callId
      const rawCallId = typeof message.toolCallId === 'string' ? message.toolCallId.trim() : ''
      const callId = rawCallId.length > 0 ? rawCallId : (typeof fallback === 'string' ? fallback.trim() : '')
      if (callId.length === 0) continue
      const content = await toolContent(blocks, message.isError === true, input.supportsToolImage === true, input.resolveImage)
      messages.push({
        role: 'tool',
        tool_call_id: callId,
        content,
      })
      continue
    }
    if (message.role === 'assistant') {
      const calls = toolCallsOf(blocks)
      const text = textOf(blocks)
      const reasoning = blocks
        .filter(block => block.type === 'reasoning' && typeof block.text === 'string')
        .map(block => block.text ?? '')
        .join('')
      if (text.length === 0 && calls.length === 0 && reasoning.length === 0) continue
      const assistant: Record<string, unknown> = {
        role: 'assistant',
        content: text.length > 0 ? text : null,
      }
      if (calls.length > 0) assistant.tool_calls = calls
      if (reasoning.length > 0) assistant.reasoning_content = reasoning
      messages.push(assistant)
      continue
    }
    const content = await userContent(blocks, input.supportsImage !== false, input.resolveImage)
    if (content === '' || (Array.isArray(content) && content.length === 0)) continue
    messages.push({ role: 'user', content })
  }

  if (systemText.length > 0) messages.unshift({ role: 'system', content: systemText })

  const spec = input.reasoningSpec ?? reasoningSpecFor(input.model)
  const reasoningOn = spec !== undefined && (
    spec.mode === 'always'
    || (input.reasoningEffort !== undefined && input.reasoningEffort !== 'off' && input.reasoningEffort !== 'none')
  )
  const fallback = reasoningOn ? 65_536 : 32_768
  const requested = typeof input.maxTokens === 'number' && Number.isFinite(input.maxTokens) && input.maxTokens > 0
    ? Math.floor(input.maxTokens)
    : fallback
  const body: Record<string, unknown> = {
    model: input.model,
    messages,
    stream: true,
    max_tokens: Math.min(input.modelCap, Math.max(1, requested)),
  }
  if (input.reasoningEffort !== undefined && input.reasoningEffort.length > 0) {
    body.reasoning_effort = input.reasoningEffort
  }
  if (typeof input.temperature === 'number') body.temperature = input.temperature
  if (input.stop !== undefined && input.stop.length > 0) body.stop = [...input.stop]
  const tools = (input.tools ?? []).flatMap(tool => {
    if (typeof tool.name !== 'string' || tool.name.length === 0) return []
    const parameters = tool.parameters !== undefined && typeof tool.parameters === 'object'
      ? tool.parameters
      : { type: 'object', properties: {} }
    return [{
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description ?? '',
        parameters,
      },
    }]
  })
  if (tools.length > 0) body.tools = tools
  return normalizeDumateRequestBody(body, spec)
}
