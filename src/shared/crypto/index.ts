/**
 * Shared crypto helpers.
 *
 * Barrel-safe: canonicalizeJson only (pure, no Node).
 * Node-only Ed25519 lives at `./ed25519` — deep-import from main/tests so Vite
 * does not pull `node:crypto` into the renderer bundle.
 */

export { canonicalizeJson } from './canonicalizeJson'
