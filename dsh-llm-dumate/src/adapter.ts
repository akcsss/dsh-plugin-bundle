/**
 * DSH `LlmAdapter` for the DuMate gateway.
 * @module dsh-llm-dumate/adapter
 */

import { LlmAdapter } from '@deepseek-ai/dsh-llm'
import type {
  GenerateOptions,
  LlmModelInfo,
  LlmProviderInfo,
  LlmResolvedModelInfo,
  ReasoningEffortId,
  StreamChunk,
} from '@deepseek-ai/dsh-llm'
import type { DumateEffortId, DumateModel, DumateReasoningSpec } from './catalog.ts'
import type { DumateRuntime } from './runtime.ts'

function effortLabel(id: DumateEffortId, wireStyle: DumateReasoningSpec['wireStyle']): string {
  if (id === 'off') return '关闭'
  if (id === 'low') return '低'
  if (id === 'medium') return '中'
  if (id === 'high') return wireStyle === 'toggle' ? '开启' : '高'
  return '最大'
}

function describeModel(model: DumateModel): string {
  const parts: string[] = []
  if (model.pointsPer1kOut !== undefined) parts.push(`${model.pointsPer1kOut} pt/k`)
  if (model.supportsImage) parts.push('视觉')
  if (model.reasoningSpec !== undefined) {
    parts.push(model.reasoningSpec.mode === 'always' ? '深度思考' : '思考可调')
  }
  parts.push('百度搭子')
  return parts.join(' · ')
}

/** Primary-model adapter that forwards chat to the signed-in DuMate account. */
export class DumateAdapter extends LlmAdapter {
  constructor(
    private readonly runtime: DumateRuntime,
    private readonly displayName: string,
  ) {
    super()
  }

  override providerInfo(provider: string): LlmProviderInfo {
    return { id: provider, name: this.displayName }
  }

  override async listModels(provider: string): Promise<readonly LlmModelInfo[]> {
    return this.runtime.models().map(model => ({
      provider,
      id: model.id,
      name: model.name,
      description: describeModel(model),
      inputModalities: model.supportsImage ? ['text', 'image'] as const : ['text'] as const,
    }))
  }

  override async resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    const entry = this.runtime.find(model)
    const spec = entry.reasoningSpec
    const defaultMaxTokens = Math.min(entry.maxTokens, spec !== undefined ? 65_536 : 32_768)
    return {
      provider,
      id: model,
      name: entry.name,
      inputModalities: entry.supportsImage ? ['text', 'image'] as const : ['text'] as const,
      context: { contextWindow: entry.contextWindow },
      defaultMaxTokens,
      ...(spec !== undefined ? {
        reasoning: {
          efforts: spec.efforts.map(id => ({
            id: id as ReasoningEffortId,
            name: effortLabel(id, spec.wireStyle),
          })),
          defaultEffort: spec.defaultEffort as ReasoningEffortId,
        },
      } : {}),
      systemPromptUpdate: 'in-history',
    }
  }

  override stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    return this.runtime.stream(options)
  }
}
