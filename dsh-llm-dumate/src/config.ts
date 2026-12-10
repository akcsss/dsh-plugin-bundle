/**
 * Plugin configuration for `dsh-llm-dumate`.
 * @module dsh-llm-dumate/config
 */

import type { Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'

/** Validated plugin configuration. */
export interface Config {
  /** Provider route id registered with the LLM service. */
  provider: string
  /** Human-readable provider name in the model picker. */
  displayName: string
  /** DuMate desktop user-data directory. Empty uses the platform default. */
  userDataDir: Volatile<string>
  /** Cookie header used when the desktop login file is absent. */
  manualCookie: Volatile<string>
  /** Chat-completions URL. Empty uses the desktop gateway. */
  gatewayUrl: Volatile<string>
  /** Claim the account's daily check-in points after startup. */
  autoCheckin: Volatile<boolean>
  /** Automatically complete web-eligible growth-plan tasks and claim draws. */
  autoGrowthPlan: Volatile<boolean>
  /** Append the measured points-per-1k label to model names. */
  showRateInModelName: Volatile<boolean>
  /** Model ids to show. Empty shows the discovered catalog. */
  enabledModelIds: Volatile<string[]>
}

/** Live credential inputs read from config, without the cookie logged. */
export interface CredentialOptions {
  userDataDir: string
  manualCookie: string
  gatewayUrl: string
}

/**
 * Read the current value of a volatile or plain config field.
 * @param value - volatile wrapper or direct value.
 * @returns current value.
 */
export function current<T>(value: T | Volatile<T>): T {
  if (value !== null && typeof value === 'object' && typeof (value as { get?: unknown }).get === 'function') {
    return (value as { get(): T }).get()
  }
  return value as T
}

/**
 * Snapshot the credential fields the gateway call needs.
 * @param config - plugin configuration.
 * @returns trimmed directory, cookie, and gateway URL.
 */
export function credentialOptionsFrom(config: Config): CredentialOptions {
  return {
    userDataDir: current(config.userDataDir).trim(),
    manualCookie: current(config.manualCookie).trim(),
    gatewayUrl: current(config.gatewayUrl).trim(),
  }
}

/** Configuration schema. The cookie stays in the local profile config. */
export const Config: z<Config> = z.object({
  provider: z.string().default('dumate'),
  displayName: z.string().default('百度搭子'),
  userDataDir: z.string().default('').volatile(),
  manualCookie: z.string().default('').role('secret').volatile(),
  gatewayUrl: z.string().default('').volatile(),
  autoCheckin: z.boolean().default(true).volatile(),
  autoGrowthPlan: z.boolean().default(true).volatile(),
  showRateInModelName: z.boolean().default(true).volatile(),
  enabledModelIds: z.array(z.string()).default([]).volatile(),
}) as unknown as z<Config>
