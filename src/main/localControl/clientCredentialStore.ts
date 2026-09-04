import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import path from 'node:path'
import {
  normalizeLocalControlScopes,
  type LocalControlPermissionScope
} from '../../shared/localControl/permissions'
import { atomicWriteJson, readJsonFile } from './atomicJson'

const STORE_VERSION = 1 as const
const SCRYPT_KEYLEN = 32

export interface LocalControlClientRecord {
  clientId: string
  displayName: string
  tokenHash: string
  tokenSalt: string
  scopes: LocalControlPermissionScope[]
  createdAtMs: number
  expiresAtMs: number | null
  revokedAtMs: number | null
  lastSeenAtMs: number | null
}

interface CredentialStoreFile {
  version: typeof STORE_VERSION
  clients: LocalControlClientRecord[]
}

export interface PublicLocalControlClient {
  clientId: string
  displayName: string
  scopes: LocalControlPermissionScope[]
  createdAtMs: number
  expiresAtMs: number | null
  revokedAtMs: number | null
  lastSeenAtMs: number | null
}

function hashToken(token: string, saltHex: string): string {
  return scryptSync(token, Buffer.from(saltHex, 'hex'), SCRYPT_KEYLEN).toString('hex')
}

function safeEqualHex(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, 'hex')
    const bb = Buffer.from(b, 'hex')
    if (ba.length !== bb.length) return false
    return timingSafeEqual(ba, bb)
  } catch {
    return false
  }
}

export function mintLocalControlToken(): string {
  return `v1.${randomBytes(32).toString('base64url')}`
}

export function mintLocalControlClientId(): string {
  return `lc_${randomBytes(12).toString('hex')}`
}

export class ClientCredentialStore {
  private clients = new Map<string, LocalControlClientRecord>()
  private loaded = false
  private readonly filePath: string | null

  constructor(
    rootDir: string | null,
    private nowMs: () => number = () => Date.now()
  ) {
    this.filePath = rootDir ? path.join(rootDir, 'clients.json') : null
  }

  setNowMs(nowMs: () => number): void {
    this.nowMs = nowMs
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return
    this.loaded = true
    if (!this.filePath) return
    const data = await readJsonFile<CredentialStoreFile>(this.filePath)
    if (!data || data.version !== STORE_VERSION || !Array.isArray(data.clients)) return
    for (const raw of data.clients) {
      if (!raw || typeof raw.clientId !== 'string') continue
      this.clients.set(raw.clientId, {
        ...raw,
        scopes: normalizeLocalControlScopes(raw.scopes),
        tokenHash: String(raw.tokenHash ?? ''),
        tokenSalt: String(raw.tokenSalt ?? ''),
        displayName: String(raw.displayName ?? 'client').slice(0, 64),
        createdAtMs: Number(raw.createdAtMs) || this.nowMs(),
        expiresAtMs: raw.expiresAtMs == null ? null : Number(raw.expiresAtMs),
        revokedAtMs: raw.revokedAtMs == null ? null : Number(raw.revokedAtMs),
        lastSeenAtMs: raw.lastSeenAtMs == null ? null : Number(raw.lastSeenAtMs)
      })
    }
  }

  private async persist(): Promise<void> {
    if (!this.filePath) return
    const payload: CredentialStoreFile = {
      version: STORE_VERSION,
      clients: [...this.clients.values()]
    }
    await atomicWriteJson(this.filePath, payload)
  }

  async createClient(input: {
    displayName: string
    scopes: readonly LocalControlPermissionScope[]
    expiresAtMs?: number | null
  }): Promise<{ record: LocalControlClientRecord; token: string }> {
    await this.ensureLoaded()
    const token = mintLocalControlToken()
    const tokenSalt = randomBytes(16).toString('hex')
    const record: LocalControlClientRecord = {
      clientId: mintLocalControlClientId(),
      displayName: input.displayName.slice(0, 64) || 'client',
      tokenHash: hashToken(token, tokenSalt),
      tokenSalt,
      scopes: normalizeLocalControlScopes(input.scopes),
      createdAtMs: this.nowMs(),
      expiresAtMs: input.expiresAtMs ?? null,
      revokedAtMs: null,
      lastSeenAtMs: null
    }
    this.clients.set(record.clientId, record)
    await this.persist()
    return { record, token }
  }

  async verifyToken(
    token: string
  ): Promise<
    | { ok: true; record: LocalControlClientRecord }
    | { ok: false; reason: 'invalid' | 'revoked' | 'expired' }
  > {
    await this.ensureLoaded()
    if (typeof token !== 'string' || token.length < 8 || token.length > 512) {
      return { ok: false, reason: 'invalid' }
    }
    for (const record of this.clients.values()) {
      const candidate = hashToken(token, record.tokenSalt)
      if (!safeEqualHex(candidate, record.tokenHash)) continue
      if (record.revokedAtMs != null) return { ok: false, reason: 'revoked' }
      if (record.expiresAtMs != null && this.nowMs() >= record.expiresAtMs) {
        return { ok: false, reason: 'expired' }
      }
      record.lastSeenAtMs = this.nowMs()
      await this.persist()
      return { ok: true, record }
    }
    return { ok: false, reason: 'invalid' }
  }

  async revokeClient(clientId: string): Promise<boolean> {
    await this.ensureLoaded()
    const record = this.clients.get(clientId)
    if (!record) return false
    if (record.revokedAtMs == null) {
      record.revokedAtMs = this.nowMs()
      await this.persist()
    }
    return true
  }

  async revokeAll(): Promise<number> {
    await this.ensureLoaded()
    let count = 0
    const now = this.nowMs()
    for (const record of this.clients.values()) {
      if (record.revokedAtMs == null) {
        record.revokedAtMs = now
        count += 1
      }
    }
    if (count > 0) await this.persist()
    return count
  }

  async listPublicClients(): Promise<PublicLocalControlClient[]> {
    await this.ensureLoaded()
    return [...this.clients.values()].map((c) => ({
      clientId: c.clientId,
      displayName: c.displayName,
      scopes: [...c.scopes],
      createdAtMs: c.createdAtMs,
      expiresAtMs: c.expiresAtMs,
      revokedAtMs: c.revokedAtMs,
      lastSeenAtMs: c.lastSeenAtMs
    }))
  }

  /** Test helper — wipe in-memory (+ disk) state. */
  async clearForTests(): Promise<void> {
    this.clients.clear()
    this.loaded = true
    await this.persist()
  }
}
