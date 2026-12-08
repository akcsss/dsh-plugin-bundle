/**
 * The DSH `LlmAdapter` for the Devin route: catalog, per-model context window,
 * and streaming through the Devin runtime.
 * @module dsh-llm-devin-acp/adapter
 */

import { LlmAdapter, resolveRetryPolicy } from '@deepseek-ai/dsh-llm'
import type {
  GenerateOptions, LlmModelInfo, LlmProviderInfo, LlmResolvedModelInfo, ReasoningEffortId, ResolvedRetryPolicy, StreamChunk,
} from '@deepseek-ai/dsh-llm'
import { EFFORT_NAMES } from './catalog.ts'
import type { DevinRuntime } from './runtime.ts'

/** Transport and server failures are retried by the harness retry layer. */
const RETRYABLE_CODES = ['AUTH', 'RATE_LIMIT', 'SERVER', 'TIMEOUT', 'TRANSPORT', 'QUOTA', 'CLIENT_ABORT']

const DEVIN_RETRY_POLICY: ResolvedRetryPolicy = resolveRetryPolicy({
  mode: 'normal',
  maxRetries: 3,
  retryableCodes: [...RETRYABLE_CODES],
  backoff: {
    initialDelayMs: 2_000,
    maxDelayMs: 15_000,
    jitterRatio: 0.15,
  },
}, 'llm-devin-acp.retryPolicy')

/** Devin primary-model adapter. */
export class DevinAdapter extends LlmAdapter {
  /**
   * @param runtime - process and session owner.
   * @param displayName - provider group name.
   * @param imageInput - whether request images can be read.
   */
  constructor(
    private readonly runtime: DevinRuntime,
    private readonly displayName: string,
    private readonly imageInput: () => boolean,
  ) {
    super()
  }

  override providerInfo(provider: string): LlmProviderInfo {
    return { id: provider, name: this.runtime.displayName() || this.displayName }
  }

  override providerRetryPolicy(_provider: string): ResolvedRetryPolicy | undefined {
    return DEVIN_RETRY_POLICY
  }

  private modalities(supportsImages: boolean): readonly ['text', 'image'] | readonly ['text'] {
    return supportsImages && this.imageInput() ? ['text', 'image'] as const : ['text'] as const
  }

  override listModels(provider: string): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve(this.runtime.listModels().map(model => ({
      provider,
      id: model.id,
      name: this.runtime.modelDisplayName(model.id, model.name),
      description: model.summary || 'Devin via the official ACP server (`devin acp`)',
      inputModalities: this.modalities(model.supportsImages),
    })))
  }

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    const entry = this.runtime.findModel(model)
    const efforts = entry?.efforts ?? []
    return Promise.resolve({
      provider,
      id: model,
      name: this.runtime.modelDisplayName(model, entry?.name ?? model),
      inputModalities: this.modalities(entry?.supportsImages ?? true),
      context: { contextWindow: this.runtime.contextWindowFor(model) },
      // Devin selects the level through the session's `thought_level` option,
      // so the model id stays the same whichever effort runs.
      ...efforts.length > 0 ? {
        reasoning: {
          efforts: efforts.map(effort => ({ id: effort as ReasoningEffortId, name: EFFORT_NAMES[effort] })),
          ...entry?.defaultEffort !== undefined ? { defaultEffort: entry.defaultEffort as ReasoningEffortId } : {},
        },
      } : {},
    })
  }

  override stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    return this.runtime.stream(options)
  }
}
