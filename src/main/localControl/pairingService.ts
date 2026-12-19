import { randomBytes } from 'node:crypto'
import type { LocalControlPermissionScope } from '../../shared/localControl/permissions'
import { normalizeLocalControlScopes } from '../../shared/localControl/permissions'
import type { ClientCredentialStore } from './clientCredentialStore'

const DEFAULT_TTL_MS = 90_000
const MAX_FAILURES = 5
const FAILURE_WINDOW_MS = 60_000

export interface ActivePairingSession {
  code: string
  scopes: LocalControlPermissionScope[]
  displayNameHint: string | null
  expiresAtMs: number
  credentialExpiresAtMs: number | null
}

export class PairingService {
  private active: ActivePairingSession | null = null
  private failures: number[] = []
  private lockedUntilMs = 0

  constructor(
    private readonly credentials: ClientCredentialStore,
    private nowMs: () => number = () => Date.now()
  ) {}

  setNowMs(nowMs: () => number): void {
    this.nowMs = nowMs
  }

  getActive(): (Omit<ActivePairingSession, 'code'> & { codeHint: string }) | null {
    this.expireIfNeeded()
    if (!this.active) return null
    return {
      codeHint: `${this.active.code.slice(0, 2)}****`,
      scopes: this.active.scopes,
      displayNameHint: this.active.displayNameHint,
      expiresAtMs: this.active.expiresAtMs,
      credentialExpiresAtMs: this.active.credentialExpiresAtMs
    }
  }

  startPairing(input: {
    scopes: readonly LocalControlPermissionScope[]
    ttlMs?: number
    displayNameHint?: string
    credentialExpiresAtMs?: number | null
  }): { code: string; expiresAtMs: number; scopes: LocalControlPermissionScope[] } {
    const scopes = normalizeLocalControlScopes(input.scopes)
    if (scopes.length === 0) {
      throw new Error('pairing requires at least one scope')
    }
    const requested = input.ttlMs ?? DEFAULT_TTL_MS
    const ttl = Number.isFinite(requested)
      ? Math.min(Math.max(requested, 15_000), 300_000)
      : DEFAULT_TTL_MS
    const code = randomBytes(5).toString('hex').slice(0, 8).toUpperCase()
    const expiresAtMs = this.nowMs() + ttl
    this.active = {
      code,
      scopes,
      displayNameHint: input.displayNameHint?.slice(0, 64) ?? null,
      expiresAtMs,
      credentialExpiresAtMs: input.credentialExpiresAtMs ?? null
    }
    return { code, expiresAtMs, scopes }
  }

  cancelPairing(): void {
    this.active = null
  }

  private expireIfNeeded(): void {
    if (this.active && this.nowMs() >= this.active.expiresAtMs) {
      this.active = null
    }
  }

  private recordFailure(): void {
    const now = this.nowMs()
    this.failures = this.failures.filter((t) => now - t < FAILURE_WINDOW_MS)
    this.failures.push(now)
    if (this.failures.length >= MAX_FAILURES) {
      this.lockedUntilMs = now + FAILURE_WINDOW_MS
      this.failures = []
    }
  }

  async redeem(input: { code: string; clientName?: string }): Promise<
    | {
        ok: true
        clientId: string
        token: string
        scopes: LocalControlPermissionScope[]
        expiresAtMs: number | null
      }
    | { ok: false; reason: 'locked' | 'invalid' | 'expired' }
  > {
    const now = this.nowMs()
    if (now < this.lockedUntilMs) {
      return { ok: false, reason: 'locked' }
    }
    const session = this.active
    const normalized = String(input.code ?? '')
      .trim()
      .toUpperCase()
    if (!session) {
      // Do not count failures when no pairing is active — prevents LAN DoS lockout.
      return { ok: false, reason: 'invalid' }
    }
    if (now >= session.expiresAtMs) {
      this.active = null
      this.recordFailure()
      return {
        ok: false,
        reason: normalized === session.code ? 'expired' : 'invalid'
      }
    }
    if (normalized !== session.code) {
      this.recordFailure()
      return { ok: false, reason: 'invalid' }
    }
    // Single-use: clear before create so concurrent redeem cannot double-issue.
    this.active = null
    const displayName = input.clientName?.slice(0, 64) || session.displayNameHint || 'Paired client'
    const { record, token } = await this.credentials.createClient({
      displayName,
      scopes: session.scopes,
      expiresAtMs: session.credentialExpiresAtMs
    })
    return {
      ok: true,
      clientId: record.clientId,
      token,
      scopes: [...record.scopes],
      expiresAtMs: record.expiresAtMs
    }
  }
}
