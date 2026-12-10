/**
 * DSH `LlmAdapter` for the DuMate gateway.
 * @module dsh-llm-dumate/adapter
 */
import { LlmAdapter } from '@deepseek-ai/dsh-llm';
function effortLabel(id, wireStyle) {
    if (id === 'off')
        return '关闭';
    if (id === 'low')
        return '低';
    if (id === 'medium')
        return '中';
    if (id === 'high')
        return wireStyle === 'toggle' ? '开启' : '高';
    return '最大';
}
function describeModel(model) {
    const parts = [];
    if (model.pointsPer1kOut !== undefined)
        parts.push(`${model.pointsPer1kOut} pt/k`);
    if (model.supportsImage)
        parts.push('视觉');
    if (model.reasoningSpec !== undefined) {
        parts.push(model.reasoningSpec.mode === 'always' ? '深度思考' : '思考可调');
    }
    parts.push('百度搭子');
    return parts.join(' · ');
}
/** Primary-model adapter that forwards chat to the signed-in DuMate account. */
export class DumateAdapter extends LlmAdapter {
    runtime;
    displayName;
    constructor(runtime, displayName) {
        super();
        this.runtime = runtime;
        this.displayName = displayName;
    }
    providerInfo(provider) {
        return { id: provider, name: this.displayName };
    }
    async listModels(provider) {
        return this.runtime.models().map(model => ({
            provider,
            id: model.id,
            name: model.name,
            description: describeModel(model),
            inputModalities: model.supportsImage ? ['text', 'image'] : ['text'],
        }));
    }
    async resolveModel(provider, model) {
        const entry = this.runtime.find(model);
        const spec = entry.reasoningSpec;
        const defaultMaxTokens = Math.min(entry.maxTokens, spec !== undefined ? 65_536 : 32_768);
        return {
            provider,
            id: model,
            name: entry.name,
            inputModalities: entry.supportsImage ? ['text', 'image'] : ['text'],
            context: { contextWindow: entry.contextWindow },
            defaultMaxTokens,
            ...(spec !== undefined ? {
                reasoning: {
                    efforts: spec.efforts.map(id => ({
                        id: id,
                        name: effortLabel(id, spec.wireStyle),
                    })),
                    defaultEffort: spec.defaultEffort,
                },
            } : {}),
            systemPromptUpdate: 'in-history',
        };
    }
    stream(options) {
        return this.runtime.stream(options);
    }
}
