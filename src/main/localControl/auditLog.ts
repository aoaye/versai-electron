import path from 'node:path'
import { appendFile, mkdir, rename, stat, unlink } from 'node:fs/promises'
import type { LocalControlPermissionScope } from '../../shared/localControl/permissions'
import { atomicWriteJson, readJsonFile } from './atomicJson'

export type LocalControlAuditKind =
  | 'pair'
  | 'auth'
  | 'command'
  | 'query'
  | 'subscribe'
  | 'revoke'
  | 'revoke_all'
  | 'lan_enable'
  | 'lan_disable'

export interface LocalControlAuditEntry {
  atMs: number
  clientId: string | null
  kind: LocalControlAuditKind
  commandId?: string
  correlationId?: string
  resultCode: string
  targetKind?: string
  /** True when a target id was present — never store the id/content. */
  targetIdPresent: boolean
  serviceTimeUs?: number | null
  scopes?: LocalControlPermissionScope[]
}

const MAX_MEMORY = 1000
const MAX_JSONL_BYTES = 512 * 1024
const STORE_VERSION = 1 as const

interface AuditMetaFile {
  version: typeof STORE_VERSION
  entries: LocalControlAuditEntry[]
}

function redactEntry(entry: LocalControlAuditEntry): LocalControlAuditEntry {
  return {
    atMs: entry.atMs,
    clientId: entry.clientId,
    kind: entry.kind,
    commandId: entry.commandId,
    correlationId: entry.correlationId,
    resultCode: entry.resultCode,
    targetKind: entry.targetKind,
    targetIdPresent: entry.targetIdPresent === true,
    serviceTimeUs: entry.serviceTimeUs ?? null,
    scopes: entry.scopes ? [...entry.scopes] : undefined
  }
}

export class LocalControlAuditLog {
  private entries: LocalControlAuditEntry[] = []
  private loaded = false
  private readonly metaPath: string | null
  private readonly jsonlPath: string | null

  constructor(
    rootDir: string | null,
    private nowMs: () => number = () => Date.now()
  ) {
    this.metaPath = rootDir ? path.join(rootDir, 'audit-meta.json') : null
    this.jsonlPath = rootDir ? path.join(rootDir, 'audit.jsonl') : null
  }

  setNowMs(nowMs: () => number): void {
    this.nowMs = nowMs
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return
    this.loaded = true
    if (!this.metaPath) return
    const data = await readJsonFile<AuditMetaFile>(this.metaPath)
    if (data?.version === STORE_VERSION && Array.isArray(data.entries)) {
      this.entries = data.entries.map(redactEntry).slice(-MAX_MEMORY)
    }
  }

  async append(partial: Omit<LocalControlAuditEntry, 'atMs'> & { atMs?: number }): Promise<void> {
    await this.ensureLoaded()
    const entry = redactEntry({
      ...partial,
      atMs: partial.atMs ?? this.nowMs(),
      targetIdPresent: partial.targetIdPresent === true
    })
    this.entries.push(entry)
    if (this.entries.length > MAX_MEMORY) {
      this.entries = this.entries.slice(-MAX_MEMORY)
    }
    if (this.jsonlPath) {
      await mkdir(path.dirname(this.jsonlPath), { recursive: true })
      try {
        const info = await stat(this.jsonlPath)
        if (info.size >= MAX_JSONL_BYTES) {
          const rotated = `${this.jsonlPath}.1`
          try {
            await unlink(rotated)
          } catch {
            // ignore
          }
          await rename(this.jsonlPath, rotated)
        }
      } catch {
        // file may not exist yet
      }
      await appendFile(this.jsonlPath, `${JSON.stringify(entry)}\n`, 'utf8')
    }
    if (this.metaPath) {
      await atomicWriteJson(this.metaPath, {
        version: STORE_VERSION,
        entries: this.entries
      } satisfies AuditMetaFile)
    }
  }

  async list(limit = 100): Promise<LocalControlAuditEntry[]> {
    await this.ensureLoaded()
    const n = Math.min(Math.max(limit, 1), MAX_MEMORY)
    return this.entries.slice(-n).map(redactEntry)
  }

  async clearForTests(): Promise<void> {
    this.entries = []
    this.loaded = true
    if (this.metaPath) {
      await atomicWriteJson(this.metaPath, {
        version: STORE_VERSION,
        entries: []
      } satisfies AuditMetaFile)
    }
  }
}
