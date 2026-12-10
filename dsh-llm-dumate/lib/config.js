/**
 * Plugin configuration for `dsh-llm-dumate`.
 * @module dsh-llm-dumate/config
 */
import z from '@deepseek-ai/schemastery';
/**
 * Read the current value of a volatile or plain config field.
 * @param value - volatile wrapper or direct value.
 * @returns current value.
 */
export function current(value) {
    if (value !== null && typeof value === 'object' && typeof value.get === 'function') {
        return value.get();
    }
    return value;
}
/**
 * Snapshot the credential fields the gateway call needs.
 * @param config - plugin configuration.
 * @returns trimmed directory, cookie, and gateway URL.
 */
export function credentialOptionsFrom(config) {
    return {
        userDataDir: current(config.userDataDir).trim(),
        manualCookie: current(config.manualCookie).trim(),
        gatewayUrl: current(config.gatewayUrl).trim(),
    };
}
/** Configuration schema. The cookie stays in the local profile config. */
export const Config = z.object({
    provider: z.string().default('dumate'),
    displayName: z.string().default('百度搭子'),
    userDataDir: z.string().default('').volatile(),
    manualCookie: z.string().default('').role('secret').volatile(),
    gatewayUrl: z.string().default('').volatile(),
    autoCheckin: z.boolean().default(true).volatile(),
    autoGrowthPlan: z.boolean().default(true).volatile(),
    showRateInModelName: z.boolean().default(true).volatile(),
    enabledModelIds: z.array(z.string()).default([]).volatile(),
});
