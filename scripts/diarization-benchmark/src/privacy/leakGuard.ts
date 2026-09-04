/**
 * Privacy leak guard for the VRS-275 diarization harness.
 *
 * Wraps the process-wide `fetch` and Node http/https request functions so any
 * attempt at outbound network activity during a benchmark run flips the guard
 * and is surfaced in the report. The harness is expected to be fully offline;
 * a tripped guard exits the CLI non-zero.
 *
 * The guard does NOT patch DNS or arbitrary file writes — those failure modes
 * are addressed by keeping the harness sandboxed to its own reports/ directory
 * and running under tsx with no network configuration. It is deliberately
 * minimal so it cannot be silently disabled by copy-paste.
 */

import * as httpModule from 'node:http'
import * as httpsModule from 'node:https'

interface FetchLike {
  (input: unknown, init?: unknown): Promise<unknown>
}

interface LeakGuardState {
  tripped: boolean
  reasons: string[]
  installed: boolean
  originalFetch?: FetchLike
  originalRequest?: typeof httpModule.request
  originalHttpsRequest?: typeof httpsModule.request
}

const state: LeakGuardState = {
  tripped: false,
  reasons: [],
  installed: false
}

function record(reason: string): void {
  state.tripped = true
  if (!state.reasons.includes(reason)) {
    state.reasons.push(reason)
  }
}

function guardedFetch(input: unknown): Promise<never> {
  const target =
    typeof input === 'string'
      ? input
      : typeof (input as { url?: string })?.url === 'string'
        ? (input as { url: string }).url
        : '<unknown>'
  const reason = `fetch attempted during diarization harness (target=${target})`
  record(reason)
  return Promise.reject(new Error(reason))
}

export function installLeakGuard(): void {
  if (state.installed) return
  state.installed = true

  const globalObj = globalThis as unknown as {
    fetch?: FetchLike
  }
  if (typeof globalObj.fetch === 'function') {
    state.originalFetch = globalObj.fetch
    globalObj.fetch = guardedFetch as unknown as FetchLike
  }

  try {
    state.originalRequest = httpModule.request
    state.originalHttpsRequest = httpsModule.request
    ;(httpModule as { request: typeof httpModule.request }).request = ((...args: unknown[]) => {
      const target = typeof args[0] === 'string' ? (args[0] as string) : '<unknown>'
      const reason = `http.request attempted during diarization harness (target=${target})`
      record(reason)
      throw new Error(reason)
    }) as typeof httpModule.request
    ;(httpsModule as { request: typeof httpsModule.request }).request = ((...args: unknown[]) => {
      const target = typeof args[0] === 'string' ? (args[0] as string) : '<unknown>'
      const reason = `https.request attempted during diarization harness (target=${target})`
      record(reason)
      throw new Error(reason)
    }) as typeof httpsModule.request
  } catch (error) {
    // Fetch guard is still installed; the http/https guard is best-effort. We
    // surface the reason but do not trip the guard, because a false positive
    // here would block CI on Node ABI differences.
    console.warn(
      `[leakGuard] http/https guard not installed (${(error as Error).message}); fetch guard active`
    )
  }
}

export function leakGuardTripped(): boolean {
  return state.tripped
}

export function leakGuardReasons(): readonly string[] {
  return state.reasons.slice()
}

/**
 * Test-only helper. Not exported from any package entry point.
 * @internal
 */
export function __resetLeakGuardForTests(): void {
  state.tripped = false
  state.reasons.length = 0
  state.installed = false
  const globalObj = globalThis as unknown as { fetch?: FetchLike }
  if (state.originalFetch) globalObj.fetch = state.originalFetch
  state.originalFetch = undefined
  try {
    if (state.originalRequest) {
      ;(httpModule as { request: typeof httpModule.request }).request = state.originalRequest
    }
    if (state.originalHttpsRequest) {
      ;(httpsModule as { request: typeof httpsModule.request }).request = state.originalHttpsRequest
    }
  } catch {
    // ignore
  }
  state.originalRequest = undefined
  state.originalHttpsRequest = undefined
}

/**
 * Explicitly report an exfiltration attempt (e.g. detected by an adapter).
 * The harness surfaces this in the final report.
 */
export function reportExfilAttempt(detail: string): void {
  record(`exfiltration attempted: ${detail}`)
}
