/**
 * Typert Remote service `devinAcp`: provider preflight & runtime status,
 * per-session token usage, warmup, and live configuration for the Web client's
 * settings card, composer status pill, and model parameter rows.
 * @module dsh-llm-devin-acp/remote
 */
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { MAX_ACCOUNT_REMARK, isAccountId } from "./accounts.js";
import { EFFORTS } from "./catalog.js";
import { CONFIG_VERSION, CUSTOM_FUSION_PREFIX, DEFAULT_MAX_SIDEKICK_STEPS, MAX_FUSION_PRESETS, MAX_SIDEKICK_PROMPT_CHARS, asCacheKeepaliveMode, asEngineMode, asModeSelector, asPermissionPolicy, isCustomFusionId, } from "./config.js";
/** Package name used for Typert descriptor identities. */
export const PACKAGE_NAME = 'dsh-llm-devin-acp';
/** Cordis service key and wire namespace. */
export const SERVICE_NAME = 'devinAcp';
const MAX_USAGE_HINTS = 64;
const MAX_HINT_SNIPPET = 80;
/**
 * Validate a `usage` request payload.
 * @param value - raw wire payload.
 * @returns the validated request.
 */
export function parseUsageRequest(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        throw new TypeError('Invalid devin usage request');
    const record = value;
    const sessionId = record.sessionId;
    if (typeof sessionId !== 'string' || sessionId.length === 0)
        throw new TypeError('Invalid devin usage request.sessionId');
    if (record.hints === undefined)
        return { sessionId };
    if (!Array.isArray(record.hints) || record.hints.length > MAX_USAGE_HINTS)
        throw new TypeError('Invalid devin usage request.hints');
    const hints = [];
    for (const raw of record.hints) {
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
            throw new TypeError('Invalid devin usage request.hints entry');
        const item = raw;
        if (typeof item.startMs !== 'number' || !Number.isFinite(item.startMs) || item.startMs < 0)
            throw new TypeError('Invalid devin usage hint.startMs');
        if (typeof item.endMs !== 'number' || !Number.isFinite(item.endMs) || item.endMs < item.startMs)
            throw new TypeError('Invalid devin usage hint.endMs');
        if (item.snippet !== undefined && typeof item.snippet !== 'string')
            throw new TypeError('Invalid devin usage hint.snippet');
        const snippet = typeof item.snippet === 'string' ? item.snippet.trim().slice(0, MAX_HINT_SNIPPET) : '';
        hints.push({
            startMs: item.startMs,
            endMs: item.endMs,
            ...(snippet.length > 0 ? { snippet } : {}),
        });
    }
    return { sessionId, hints };
}
function recordOf(value, label) {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        throw new TypeError(`Invalid devin ${label}`);
    return value;
}
function accountIdOf(value, label) {
    if (typeof value !== 'string' || !isAccountId(value.trim()))
        throw new TypeError(`Invalid devin ${label}.accountId`);
    return value.trim();
}
/**
 * Validate a request naming one account.
 * @param value - raw wire payload.
 * @returns the validated request.
 */
export function parseAccountRequest(value) {
    return { accountId: accountIdOf(recordOf(value, 'account request').accountId, 'account request') };
}
/**
 * Validate a `loginCode` request.
 * @param value - raw wire payload.
 * @returns the validated request.
 */
export function parseLoginCodeRequest(value) {
    const record = recordOf(value, 'loginCode request');
    const code = typeof record.code === 'string' ? record.code.trim() : '';
    if (code.length === 0 || code.length > 4096 || /[\s\u0000-\u001f\u007f]/.test(code))
        throw new TypeError('Invalid devin loginCode request.code');
    return { accountId: accountIdOf(record.accountId, 'loginCode request'), code };
}
/**
 * Validate an `apiKey` request. The key never enters an error message.
 * @param value - raw wire payload.
 * @returns the validated request.
 */
export function parseApiKeyRequest(value) {
    const record = recordOf(value, 'apiKey request');
    const apiKey = typeof record.apiKey === 'string' ? record.apiKey.trim() : '';
    if (apiKey.length < 8 || apiKey.length > 4096 || /[\s\u0000-\u001f\u007f]/.test(apiKey))
        throw new TypeError('Invalid devin API key: paste the whole key on one line');
    return { accountId: accountIdOf(record.accountId, 'apiKey request'), apiKey };
}
/**
 * Validate an optional `warmup` request.
 * @param value - raw wire payload.
 * @returns the validated request.
 */
export function parseWarmupRequest(value) {
    if (value === undefined || value === null)
        return {};
    const record = recordOf(value, 'warmup request');
    return record.accountId === undefined ? {} : { accountId: accountIdOf(record.accountId, 'warmup request') };
}
/**
 * Validate an optional `quota` request.
 * @param value - raw wire payload.
 * @returns the validated request.
 */
export function parseQuotaRequest(value) {
    if (value === undefined || value === null)
        return {};
    const record = recordOf(value, 'quota request');
    const out = {};
    if (record.accountId !== undefined)
        out.accountId = accountIdOf(record.accountId, 'quota request');
    if (record.force !== undefined) {
        if (typeof record.force !== 'boolean')
            throw new TypeError('Invalid devin quota request.force');
        out.force = record.force;
    }
    return out;
}
function parseAccountProfile(value, index) {
    const label = `configure request.accounts[${String(index)}]`;
    const record = recordOf(value, label);
    const id = record.id === undefined ? '' : record.id;
    if (typeof id !== 'string' || (id.trim().length > 0 && !isAccountId(id.trim())))
        throw new TypeError(`Invalid devin ${label}.id`);
    const displayName = record.displayName === undefined ? '' : record.displayName;
    if (typeof displayName !== 'string' || [...displayName.trim()].length > MAX_ACCOUNT_REMARK || /[\u0000-\u001f\u007f]/.test(displayName)) {
        throw new TypeError(`Invalid devin ${label}.displayName: use a single line of at most ${String(MAX_ACCOUNT_REMARK)} characters`);
    }
    for (const flag of ['enabled', 'system']) {
        if (record[flag] !== undefined && typeof record[flag] !== 'boolean')
            throw new TypeError(`Invalid devin ${label}.${flag}`);
    }
    const sched = (key, max) => {
        const raw = record[key] ?? 1;
        if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > max)
            throw new TypeError(`Invalid devin ${label}.${key}`);
        return raw;
    };
    return {
        id: id.trim(),
        displayName: displayName.trim(),
        enabled: record.enabled !== false,
        ...record.system === true ? { system: true } : {},
        visibleModels: record.visibleModels === undefined ? [] : parseVisibleModels(record.visibleModels),
        priority: sched('priority', 999),
        weight: sched('weight', 100),
    };
}
function parseVisibleModels(value) {
    if (!Array.isArray(value) || value.length > 500)
        throw new TypeError('Invalid devin visibleModels');
    const ids = [];
    for (const entry of value) {
        if (typeof entry !== 'string' || entry.trim().length === 0 || entry.length > 200) {
            throw new TypeError('Invalid devin visibleModels entry');
        }
        const id = entry.trim();
        if (!ids.includes(id))
            ids.push(id);
    }
    return ids;
}
function parseFusionModelRef(value, label) {
    if (typeof value !== 'string')
        throw new TypeError(`Invalid devin ${label}`);
    const clean = value.trim();
    if (clean.length === 0 || clean.length > 120 || /[\u0000-\u001f\u007f]/.test(clean)) {
        throw new TypeError(`Invalid devin ${label}`);
    }
    if (clean.startsWith(CUSTOM_FUSION_PREFIX) || clean.startsWith('fusion-')) {
        throw new TypeError(`Invalid devin ${label}: nested Fusion models are not supported`);
    }
    return clean;
}
function parseFusionEffort(value, label) {
    if (value === undefined)
        return undefined;
    if (typeof value !== 'string')
        throw new TypeError(`Invalid devin ${label}`);
    const clean = value.trim();
    if (clean.length === 0)
        return '';
    if (!EFFORTS.includes(clean))
        throw new TypeError(`Invalid devin ${label}`);
    return clean;
}
function parseFusionPreset(value, index) {
    const label = `configure request.fusionPresets[${String(index)}]`;
    const record = recordOf(value, label);
    const rawId = record.id === undefined ? '' : record.id;
    if (typeof rawId !== 'string')
        throw new TypeError(`Invalid devin ${label}.id`);
    const id = rawId.trim();
    if (id.length > 0 && !isCustomFusionId(id))
        throw new TypeError(`Invalid devin ${label}.id`);
    const rawName = record.name === undefined ? '' : record.name;
    if (typeof rawName !== 'string' || [...rawName.trim()].length > 80 || /[\u0000-\u001f\u007f]/.test(rawName)) {
        throw new TypeError(`Invalid devin ${label}.name: use a single line of at most 80 characters`);
    }
    if (record.enabled !== undefined && typeof record.enabled !== 'boolean') {
        throw new TypeError(`Invalid devin ${label}.enabled`);
    }
    const leadModel = parseFusionModelRef(record.leadModel, `${label}.leadModel`);
    const sidekickModel = parseFusionModelRef(record.sidekickModel, `${label}.sidekickModel`);
    const leadEffort = parseFusionEffort(record.leadEffort, `${label}.leadEffort`);
    const sidekickEffort = parseFusionEffort(record.sidekickEffort, `${label}.sidekickEffort`);
    let maxSidekickSteps = DEFAULT_MAX_SIDEKICK_STEPS;
    if (record.maxSidekickSteps !== undefined) {
        if (typeof record.maxSidekickSteps !== 'number'
            || !Number.isInteger(record.maxSidekickSteps)
            || record.maxSidekickSteps < 0
            || record.maxSidekickSteps > 100) {
            throw new TypeError(`Invalid devin ${label}.maxSidekickSteps`);
        }
        maxSidekickSteps = record.maxSidekickSteps;
    }
    let sidekickPrompt;
    if (record.sidekickPrompt !== undefined) {
        if (typeof record.sidekickPrompt !== 'string' || [...record.sidekickPrompt.trim()].length > MAX_SIDEKICK_PROMPT_CHARS) {
            throw new TypeError(`Invalid devin ${label}.sidekickPrompt: use at most ${String(MAX_SIDEKICK_PROMPT_CHARS)} characters`);
        }
        sidekickPrompt = record.sidekickPrompt.trim();
    }
    return {
        id,
        name: rawName.trim(),
        leadModel,
        ...(leadEffort !== undefined ? { leadEffort } : {}),
        sidekickModel,
        ...(sidekickEffort !== undefined ? { sidekickEffort } : {}),
        ...(maxSidekickSteps > 0 ? { maxSidekickSteps } : {}),
        ...(sidekickPrompt !== undefined ? { sidekickPrompt } : {}),
        enabled: record.enabled !== false,
    };
}
/**
 * Validate a `configure` request payload.
 * @param value - raw wire payload.
 * @returns the validated live overrides.
 */
export function parseConfigureRequest(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        throw new TypeError('Invalid devin configure request');
    const record = value;
    const out = {};
    if (record.displayName !== undefined) {
        if (typeof record.displayName !== 'string' || record.displayName.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(record.displayName)) {
            throw new TypeError('Invalid devin displayName: use a single line of at most 80 characters');
        }
        out.displayName = record.displayName.trim();
    }
    if (record.modelDisplayNames !== undefined) {
        const names = record.modelDisplayNames;
        if (names === null || typeof names !== 'object' || Array.isArray(names) || Object.keys(names).length > 500) {
            throw new TypeError('Invalid devin modelDisplayNames');
        }
        const cleaned = {};
        for (const [key, alias] of Object.entries(names)) {
            if (key.trim().length === 0 || key.length > 200)
                throw new TypeError('Invalid devin modelDisplayNames key');
            if (typeof alias !== 'string' || alias.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(alias)) {
                throw new TypeError(`Invalid devin modelDisplayNames[${key}]`);
            }
            if (alias.trim().length > 0)
                cleaned[key.trim()] = alias.trim();
        }
        out.modelDisplayNames = cleaned;
    }
    if (record.contextWindow !== undefined) {
        if (typeof record.contextWindow !== 'number' || !Number.isInteger(record.contextWindow) || record.contextWindow < 0 || record.contextWindow > 2_097_152) {
            throw new TypeError('Invalid devin contextWindow');
        }
        out.contextWindow = record.contextWindow;
    }
    if (record.engineMode !== undefined) {
        const engineMode = asEngineMode(record.engineMode);
        if (engineMode === undefined)
            throw new TypeError('Invalid devin engineMode');
        out.engineMode = engineMode;
    }
    if (record.cacheKeepalive !== undefined) {
        const mode = asCacheKeepaliveMode(record.cacheKeepalive);
        if (mode === undefined)
            throw new TypeError('Invalid devin cacheKeepalive');
        out.cacheKeepalive = mode;
    }
    if (record.defaultMode !== undefined) {
        const mode = asModeSelector(record.defaultMode);
        if (mode === undefined)
            throw new TypeError('Invalid devin defaultMode');
        out.defaultMode = mode;
    }
    if (record.permissionPolicy !== undefined) {
        const policy = asPermissionPolicy(record.permissionPolicy);
        if (policy === undefined)
            throw new TypeError('Invalid devin permissionPolicy');
        out.permissionPolicy = policy;
    }
    if (record.visibleModels !== undefined) {
        out.visibleModels = parseVisibleModels(record.visibleModels);
    }
    if (record.fusionPresets !== undefined) {
        if (!Array.isArray(record.fusionPresets) || record.fusionPresets.length > MAX_FUSION_PRESETS) {
            throw new TypeError('Invalid devin configure request.fusionPresets');
        }
        out.fusionPresets = record.fusionPresets.map(parseFusionPreset);
    }
    if (record.accounts !== undefined) {
        if (!Array.isArray(record.accounts) || record.accounts.length > 64)
            throw new TypeError('Invalid devin configure request.accounts');
        out.accounts = record.accounts.map(parseAccountProfile);
    }
    if (record.quotaRefreshMs !== undefined) {
        if (typeof record.quotaRefreshMs !== 'number' || !Number.isInteger(record.quotaRefreshMs) || record.quotaRefreshMs < 5_000 || record.quotaRefreshMs > 86_400_000) {
            throw new TypeError('Invalid devin quotaRefreshMs');
        }
        out.quotaRefreshMs = record.quotaRefreshMs;
    }
    return out;
}
function parseObject(label) {
    return (value) => {
        if (value === null || typeof value !== 'object' || Array.isArray(value))
            throw new TypeError(`Invalid ${label}`);
        return value;
    };
}
function codec(typeSymbol, parse) {
    return { mode: 'strict', typeSymbol, create: () => ({ parse }) };
}
const statusCodec = codec(`${PACKAGE_NAME}#Status`, parseObject('devin status'));
const usageCodec = codec(`${PACKAGE_NAME}#Usage`, parseObject('devin usage'));
const usageRequestCodec = codec(`${PACKAGE_NAME}#UsageRequest`, parseUsageRequest);
const configureCodec = codec(`${PACKAGE_NAME}#ConfigureRequest`, parseConfigureRequest);
const warmupCodec = codec(`${PACKAGE_NAME}#WarmupRequest`, parseWarmupRequest);
const quotaCodec = codec(`${PACKAGE_NAME}#Quota`, parseObject('devin quota'));
const quotaRequestCodec = codec(`${PACKAGE_NAME}#QuotaRequest`, parseQuotaRequest);
const accountRequestCodec = codec(`${PACKAGE_NAME}#AccountRequest`, parseAccountRequest);
const loginCodeCodec = codec(`${PACKAGE_NAME}#LoginCodeRequest`, parseLoginCodeRequest);
const apiKeyCodec = codec(`${PACKAGE_NAME}#ApiKeyRequest`, parseApiKeyRequest);
const accountsCodec = codec(`${PACKAGE_NAME}#Accounts`, (value) => {
    if (!Array.isArray(value))
        throw new TypeError('Invalid devin accounts');
    return value;
});
const ticketCodec = codec(`${PACKAGE_NAME}#LoginTicket`, parseObject('devin login ticket'));
const loginResultCodec = codec(`${PACKAGE_NAME}#LoginResult`, parseObject('devin login result'));
function invocation(method, result, request, optional = false) {
    return {
        id: `${PACKAGE_NAME}#${SERVICE_NAME}/${method}`,
        service: SERVICE_NAME,
        namespace: SERVICE_NAME,
        method,
        invocation: { kind: 'direct' },
        parameters: request === undefined ? [] : [{ name: 'request', wire: 'request', source: 'json', ...optional ? { acceptsUndefined: true } : {}, codec: request }],
        result,
    };
}
/** Invocation descriptors registered with the Host Gateway. */
export const INVOCATIONS = [
    invocation('status', statusCodec),
    invocation('usage', usageCodec, usageRequestCodec),
    invocation('quota', quotaCodec, quotaRequestCodec, true),
    invocation('warmup', statusCodec, warmupCodec, true),
    invocation('configure', statusCodec, configureCodec),
    invocation('accounts', accountsCodec),
    invocation('login', ticketCodec, accountRequestCodec),
    invocation('loginCode', loginResultCodec, loginCodeCodec),
    invocation('cancelLogin', statusCodec, accountRequestCodec),
    invocation('apiKey', loginResultCodec, apiKeyCodec),
];
/** Remote facade over the Devin runtime. */
export class DevinRemote extends TypertRemoteService {
    options;
    /**
     * @param ctx - owning context.
     * @param options - runtime and settings namespace.
     */
    constructor(ctx, options) {
        super(ctx, SERVICE_NAME);
        this.options = options;
    }
    /** Run the pending boot-migration write, which needs a context outside the load transaction. */
    async prepare() {
        await this.options.beforeCall?.();
    }
    /**
     * Provider preflight and runtime status.
     * @returns the status snapshot.
     */
    async status() {
        await this.prepare();
        const currentStatus = this.options.runtime.status();
        if (currentStatus.checkedAt === undefined) {
            return this.options.runtime.refreshPreflight();
        }
        return currentStatus;
    }
    /**
     * Token and turn state of one DSH session plus the aggregate provider status.
     * @param request - the session id to look up.
     * @returns the session usage snapshot and provider status.
     */
    usage(request) {
        const { sessionId, hints } = parseUsageRequest(request);
        const telemetry = this.options.runtime.sessionTelemetry(sessionId, hints);
        const session = this.options.runtime.usage(sessionId) ?? null;
        const cache = this.options.runtime.cacheStatus(sessionId, telemetry, session);
        return {
            session,
            telemetry,
            cache,
            status: this.options.runtime.status(),
            quota: this.options.runtime.quotaStatus(session?.accountId),
        };
    }
    /**
     * Read the plan quota of one account, honoring the reader's cache unless
     * `force` is set.
     * @param request - optional account id and cache bypass.
     * @returns the quota status (never rejects).
     */
    async quota(request) {
        await this.prepare();
        const parsed = parseQuotaRequest(request);
        return this.options.runtime.quota.read(parsed.accountId, parsed.force === true);
    }
    /**
     * Refresh CLI preflight, every account's credential, and the model catalog
     * of every signed-in account (or one account) without sending a prompt.
     * @param request - optional single account.
     * @returns the status after warmup.
     */
    async warmup(request) {
        await this.prepare();
        await this.options.runtime.warmup(parseWarmupRequest(request).accountId);
        return this.options.runtime.status();
    }
    /**
     * Apply live settings and persist them into the profile settings when writable.
     * @param request - updated configuration fields.
     * @returns updated status.
     */
    async configure(request) {
        const patch = parseConfigureRequest(request);
        await this.prepare();
        const status = this.options.runtime.configure(patch);
        const stored = { ...patch };
        // Store the pool-assigned ids, so a new account keeps its sandbox directory;
        // an edited account list is already the current shape.
        if (patch.accounts !== undefined) {
            stored.accounts = this.options.runtime.storedAccounts();
            stored.configVersion = CONFIG_VERSION;
        }
        if (patch.fusionPresets !== undefined) {
            stored.fusionPresets = this.options.runtime.storedFusionPresets();
        }
        await this.persist(stored);
        return status;
    }
    /**
     * Every configured account with its sign-in, process state, and cooldown.
     * @returns one row per account.
     */
    async accounts() {
        await this.prepare();
        await this.options.runtime.refreshAccounts();
        return this.options.runtime.accounts();
    }
    /**
     * Start a browser sign-in for a sandboxed account.
     * @param request - the account to sign in.
     * @returns the sign-in URL and a terminal fallback.
     */
    login(request) {
        return this.options.runtime.beginLogin(parseAccountRequest(request).accountId);
    }
    /**
     * Finish a browser sign-in with the code the page displayed.
     * @param request - the account and its code.
     * @returns whether the account now holds a credential.
     */
    loginCode(request) {
        const parsed = parseLoginCodeRequest(request);
        return this.options.runtime.completeLogin(parsed.accountId, parsed.code);
    }
    /**
     * Abandon a pending browser sign-in.
     * @param request - the account whose sign-in should stop.
     * @returns status afterwards.
     */
    cancelLogin(request) {
        this.options.runtime.cancelLogin(parseAccountRequest(request).accountId);
        return this.options.runtime.status();
    }
    /**
     * Validate and store a pasted API key for a sandboxed account.
     * @param request - the account and its key.
     * @returns whether the key was accepted.
     */
    apiKey(request) {
        const parsed = parseApiKeyRequest(request);
        return this.options.runtime.setApiKey(parsed.accountId, parsed.apiKey);
    }
    async persist(values) {
        const settings = this.ctx.get('settings');
        if (settings?.writable !== true || typeof settings.update !== 'function' || Object.keys(values).length === 0)
            return;
        await settings.update(this.options.settingsNs, values);
    }
}
/**
 * Register the invocation descriptors with the Host Gateway when present.
 * @param ctx - plugin context.
 */
export function registerRemote(ctx) {
    ctx.inject(['typert'], (scope) => {
        scope.effect(() => {
            const registrar = scope.get('typert');
            if (registrar === undefined || typeof registrar.register !== 'function')
                return () => undefined;
            return registrar.register({
                package: PACKAGE_NAME,
                face: 'host',
                schemas: [],
                model: { services: [], events: [], objects: [] },
                invocations: INVOCATIONS,
            });
        }, 'devin-acp: remote descriptors');
    });
}
