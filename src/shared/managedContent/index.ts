/**
 * Managed content public surface (VRS-238).
 *
 * Renderer-safe: types, parse/validate, dependency cycles, lifecycle guards, core reclass guard.
 * Node-only trust evaluation lives at `./trust` — deep-import from main/tests so Vite does not
 * pull `node:crypto` into the client bundle (same pattern as entitlements/signing).
 */

export * from './types'
export * from './parse'
export * from './dependencies'
export * from './lifecycle'
export * from './coreGuard'
