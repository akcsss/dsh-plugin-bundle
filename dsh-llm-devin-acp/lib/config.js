/**
 * Plugin configuration for the Devin primary-model provider.
 *
 * `native` launches the official Devin CLI's ACP server (`devin acp`) and lets
 * that agent run its own tools. `proxy` sends `GetChatMessage` to the account's
 * API server and lets DSH run every tool. Credentials stay in each account's
 * `credentials.toml`. Fields marked volatile are live settings edited through
 * the settings surface without restarting the plugin.
 * @module dsh-llm-devin-acp/config
 */
import z from '@deepseek-ai/schemastery';
/** Current shape version of the stored configuration (see `configVersion`). */
export const CONFIG_VERSION = 1;
/** Devin ACP session modes (probed from the `mode` configuration option). */
export const MODES = ['ask', 'plan', 'accept-edits', 'smart', 'bypass'];
/** Mode selector behavior: `auto` maps the DSH permission mode per request. */
export const MODE_SELECTORS = ['auto', ...MODES];
/** How the plugin answers the Devin agent's `session/request_permission` calls. */
export const PERMISSION_POLICIES = ['ask-dsh', 'auto-allow', 'auto-deny'];
/**
 * How a turn reaches a model.
 * `native` keeps the Devin agent (`devin acp`) and its built-in tools.
 * `proxy` calls `GetChatMessage` with the account key and lets DSH run every tool.
 */
export const ENGINE_MODES = ['native', 'proxy'];
/** Proxy prompt-cache keepalive retention options. */
export const CACHE_KEEPALIVE_MODES = ['off', '30m', '2h', 'always'];
/** Default proxy prompt-cache keepalive window. */
export const DEFAULT_CACHE_KEEPALIVE = '30m';
export const CUSTOM_FUSION_PREFIX = 'custom-fusion-';
export const DEFAULT_MAX_SIDEKICK_STEPS = 0;
export const MAX_FUSION_PRESETS = 32;
export const MAX_SIDEKICK_PROMPT_CHARS = 1000;
export const DEFAULT_PROXY_MAX_IMAGES = 20;
export const DEFAULT_PROXY_MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const DEFAULT_PROXY_IMAGE_OFFLOAD_COUNT_QUANTUM = 5;
export const DEFAULT_PROXY_IMAGE_OFFLOAD_BYTE_QUANTUM = 4 * 1024 * 1024;
const CUSTOM_FUSION_RE = /^custom-fusion-[a-z0-9][a-z0-9._-]{0,63}$/;
/**
 * Whether `id` is a valid custom proxy-Fusion identifier (`custom-fusion-...`).
 * @param id - candidate identifier.
 * @returns true when valid.
 */
export function isCustomFusionId(id) {
    return CUSTOM_FUSION_RE.test(id);
}
/**
 * Derive a unique valid `custom-fusion-<slug>` id from a name or model pair.
 * @param raw - seed label.
 * @param existingIds - ids already taken in the configuration.
 * @returns a unique id matching {@link isCustomFusionId}.
 */
export function slugifyFusionPresetId(raw, existingIds) {
    const baseSlug = raw
        .toLowerCase()
        .replace(/^custom-fusion-/, '')
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^[^a-z0-9]+|[-._]+$/g, '')
        .slice(0, 40) || 'preset';
    const candidate = `${CUSTOM_FUSION_PREFIX}${baseSlug}`;
    if (!existingIds.has(candidate) && isCustomFusionId(candidate))
        return candidate;
    for (let i = 2; i < 1000; i += 1) {
        const suffix = `-${String(i)}`;
        const numbered = `${CUSTOM_FUSION_PREFIX}${baseSlug.slice(0, Math.max(1, 50 - suffix.length))}${suffix}`;
        if (!existingIds.has(numbered) && isCustomFusionId(numbered))
            return numbered;
    }
    return `${CUSTOM_FUSION_PREFIX}${Date.now().toString(36)}`;
}
function maybeVolatile(schema) {
    const candidate = schema;
    return typeof candidate.volatile === 'function' ? candidate.volatile() : schema;
}
/** Configuration schema. */
export const Config = z.object({
    provider: z.string().default('devin'),
    displayName: maybeVolatile(z.string().default('')),
    modelDisplayNames: maybeVolatile(z.dict(z.string()).default({})),
    command: z.string().default(''),
    env: z.dict(z.string()).default({}),
    home: z.string().default(''),
    accounts: maybeVolatile(z.array(z.object({
        id: z.string().default(''),
        displayName: z.string().default(''),
        enabled: z.boolean().default(true),
        system: z.boolean().default(false),
        visibleModels: z.array(z.string()).default([]),
        priority: z.number().step(1).min(1).max(999).default(1),
        weight: z.number().step(1).min(1).max(100).default(1),
    })).default([])),
    configVersion: maybeVolatile(z.number().step(1).min(0).default(0)),
    engineMode: maybeVolatile(z.union([
        ...ENGINE_MODES.map(mode => z.const(mode)),
        z.transform(z.const('bridge'), () => 'proxy'),
    ]).default('native')),
    cacheKeepalive: maybeVolatile(z.union(CACHE_KEEPALIVE_MODES).default(DEFAULT_CACHE_KEEPALIVE)),
    defaultMode: maybeVolatile(z.union(MODE_SELECTORS).default('auto')),
    permissionPolicy: maybeVolatile(z.union(PERMISSION_POLICIES).default('ask-dsh')),
    contextWindow: maybeVolatile(z.number().step(1).min(0).default(0)),
    visibleModels: maybeVolatile(z.array(z.string()).default([])),
    fusionPresets: maybeVolatile(z.array(z.object({
        id: z.string().default(''),
        name: z.string().default(''),
        leadModel: z.string().default(''),
        leadEffort: z.string().default(''),
        sidekickModel: z.string().default(''),
        sidekickEffort: z.string().default(''),
        maxSidekickSteps: z.number().step(1).min(0).max(100).default(DEFAULT_MAX_SIDEKICK_STEPS),
        sidekickPrompt: z.string().default(''),
        enabled: z.boolean().default(true),
    })).default([])),
    proxyMaxImages: z.number().step(1).min(1).default(DEFAULT_PROXY_MAX_IMAGES),
    proxyMaxImageBytes: z.number().step(1).min(1024).default(DEFAULT_PROXY_MAX_IMAGE_BYTES),
    proxyImageOffloadCountQuantum: z.number().step(1).min(1).default(DEFAULT_PROXY_IMAGE_OFFLOAD_COUNT_QUANTUM),
    proxyImageOffloadByteQuantum: z.number().step(1).min(1024).default(DEFAULT_PROXY_IMAGE_OFFLOAD_BYTE_QUANTUM),
    quotaEnabled: z.boolean().default(true),
    quotaRefreshMs: maybeVolatile(z.number().step(1).min(5_000).max(86_400_000).default(120_000)),
    maxLiveSessions: z.number().step(1).min(1).max(64).default(8),
    idleSessionTtlMs: z.number().step(1).min(10_000).default(480_000),
    subagentSessionTtlMs: z.number().step(1).min(5_000).default(45_000),
    idleProcessTtlMs: z.number().step(1).min(10_000).default(120_000),
    handshakeTimeoutMs: z.number().step(1).min(1_000).default(20_000),
    sessionSetupTimeoutMs: z.number().step(1).min(5_000).default(60_000),
    warmup: z.boolean().default(true),
    // The published schemastery declarations type `.volatile()` fields as plain values.
});
/**
 * Read the current value of one possibly-volatile field.
 * @param value - plain value or volatile reference.
 * @returns the current value.
 */
export function current(value) {
    if (value !== null && typeof value === 'object' && typeof value.get === 'function') {
        return value.get();
    }
    return value;
}
/**
 * Narrow an arbitrary id to a Devin session mode.
 * @param value - requested mode id.
 * @returns the mode, or undefined when the agent does not offer it.
 */
export function asDevinMode(value) {
    return typeof value === 'string' && MODES.includes(value) ? value : undefined;
}
/**
 * Narrow an arbitrary id to a Devin mode selector (`auto` or one of {@link MODES}).
 * @param value - requested mode selector id.
 * @returns the mode selector, or undefined when invalid.
 */
export function asModeSelector(value) {
    return typeof value === 'string' && MODE_SELECTORS.includes(value) ? value : undefined;
}
/**
 * Narrow an arbitrary id to a Devin permission policy.
 * @param value - requested permission policy id.
 * @returns the permission policy, or undefined when invalid.
 */
export function asPermissionPolicy(value) {
    return typeof value === 'string' && PERMISSION_POLICIES.includes(value)
        ? value
        : undefined;
}
/**
 * Narrow an arbitrary id to an engine mode.
 * @param value - requested engine mode.
 * @returns the mode, or undefined when it is not one of {@link ENGINE_MODES}.
 */
export function asEngineMode(value) {
    return typeof value === 'string' && ENGINE_MODES.includes(value) ? value : undefined;
}
/**
 * Narrow an arbitrary id to a cache keepalive mode.
 * @param value - requested keepalive mode.
 * @returns the mode, or undefined when invalid.
 */
export function asCacheKeepaliveMode(value) {
    return typeof value === 'string' && CACHE_KEEPALIVE_MODES.includes(value)
        ? value
        : undefined;
}
/**
 * Convert a {@link CacheKeepaliveMode} into a maximum idle keepalive duration in milliseconds.
 * @param mode - keepalive mode.
 * @returns idle budget in ms (`0` when off, `Infinity` when always).
 */
export function cacheKeepaliveBudgetMs(mode) {
    switch (mode) {
        case 'off': return 0;
        case '30m': return 30 * 60_000;
        case '2h': return 2 * 60 * 60_000;
        case 'always': return Number.POSITIVE_INFINITY;
    }
}
/**
 * Map a DSH request permission mode onto a Devin session mode.
 * @param permissionMode - DSH permission mode from the request signal context, when known.
 * @param fallback - selector from the configuration.
 * @returns the Devin session mode to apply.
 */
/**
 * Map the composer's native DSH permission preset onto Devin's session mode.
 *
 * The user selects 仅可查看 / 工作区内修改 / 完全权限 / 自动审查 once, in DSH's own
 * seat; the plugin must not offer a second mode selector. `read-only` maps to
 * Devin's read-only plan profile, `workspace-write` to edit-only Code,
 * `danger-full-access` to Bypass, and its approval-enabled form (the Auto
 * review preset) to Smart, where a fast model judges risky actions.
 * @param sandboxMode - DSH sandbox mode, when the request carried one.
 * @param approval - DSH approval policy, when the request carried one.
 * @param fallback - configured selector used when the request had no context.
 * @returns the Devin session mode to select.
 */
export function devinModeForDsh(sandboxMode, approval, fallback) {
    switch (sandboxMode) {
        case 'read-only':
            return 'plan';
        case 'workspace-write':
            return 'accept-edits';
        case 'danger-full-access':
            // Unknown approval stays Smart: a full-access sandbox alone should not
            // silently turn into Bypass when the snapshot was partial.
            return approval === 'never' ? 'bypass' : 'smart';
        default:
            return devinModeFor(undefined, fallback);
    }
}
export function devinModeFor(permissionMode, fallback) {
    const selector = current(fallback) ?? 'auto';
    if (selector !== 'auto')
        return selector;
    switch (permissionMode) {
        case 'read-only':
        case 'plan':
            return 'plan';
        case 'accept-edits':
            return 'accept-edits';
        case 'smart':
            return 'smart';
        case 'dangerous':
        case 'yolo':
        case 'bypass':
            return 'bypass';
        default:
            return 'accept-edits';
    }
}
