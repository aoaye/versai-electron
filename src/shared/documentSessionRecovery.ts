/**
 * Bounded document session recovery snapshots (VRS-201).
 * Stored in autosave recovery artifacts — not in ordinary settings/layout JSON.
 */

import type { DocumentKind } from './documentKinds'
import type { DocumentSessionId } from './documentSession'

export const DOCUMENT_SESSION_RECOVERY_SCHEMA_VERSION = 1 as const

export const DOCUMENT_RECOVERY_MAX_SESSIONS = 8
export const DOCUMENT_RECOVERY_MAX_BYTES = 512 * 1024

export interface DocumentRecoveryDraft {
  kind: DocumentKind
  title: string
  /** Opaque bounded payload (lyrics JSON, deck content, etc.) */
  payload?: string
}

export interface DocumentRecoveryEntry {
  sessionId: DocumentSessionId
  kind: DocumentKind
  title: string
  resourceId?: string
  unsavedToken?: string
  isDirty: boolean
  draft?: DocumentRecoveryDraft
}

export interface DocumentSessionRecoverySnapshot {
  schemaVersion: typeof DOCUMENT_SESSION_RECOVERY_SCHEMA_VERSION
  savedAt: number
  sessions: DocumentRecoveryEntry[]
}

export function createEmptyDocumentRecoverySnapshot(): DocumentSessionRecoverySnapshot {
  return {
    schemaVersion: DOCUMENT_SESSION_RECOVERY_SCHEMA_VERSION,
    savedAt: Date.now(),
    sessions: []
  }
}

export function normalizeDocumentRecoverySnapshot(
  raw: unknown
): DocumentSessionRecoverySnapshot | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (o.schemaVersion !== DOCUMENT_SESSION_RECOVERY_SCHEMA_VERSION) return null
  if (typeof o.savedAt !== 'number' || !Array.isArray(o.sessions)) return null

  if (!Number.isFinite(o.savedAt) || o.sessions.length > DOCUMENT_RECOVERY_MAX_SESSIONS) return null
  const ids = new Set<string>()
  const sessions: DocumentRecoveryEntry[] = []
  for (const entry of o.sessions) {
    if (!entry || typeof entry !== 'object') return null
    const e = entry as Record<string, unknown>
    const kind = e.kind
    if (kind !== 'song' && kind !== 'slide-deck') return null
    if (typeof e.sessionId !== 'string' || typeof e.title !== 'string') return null
    if (!e.sessionId || ids.has(e.sessionId) || Object.hasOwn(Object.prototype, e.sessionId))
      return null
    ids.add(e.sessionId)
    if (e.resourceId != null && e.unsavedToken != null) return null
    if (
      [e.title, e.sessionId, e.resourceId, e.unsavedToken].some(
        (v) => v != null && (typeof v !== 'string' || v.length > DOCUMENT_RECOVERY_MAX_BYTES)
      )
    )
      return null
    if (typeof e.isDirty !== 'boolean') return null
    let draft: DocumentRecoveryDraft | undefined
    if (e.draft != null) {
      if (typeof e.draft !== 'object') return null
      const d = e.draft as Record<string, unknown>
      if (d.kind !== kind || typeof d.title !== 'string') return null
      if (
        d.title.length > DOCUMENT_RECOVERY_MAX_BYTES ||
        (d.payload != null &&
          (typeof d.payload !== 'string' || d.payload.length > DOCUMENT_RECOVERY_MAX_BYTES))
      )
        return null
      draft = {
        kind,
        title: d.title,
        payload: typeof d.payload === 'string' ? d.payload : undefined
      }
    }
    sessions.push({
      sessionId: e.sessionId,
      kind,
      title: e.title,
      resourceId: typeof e.resourceId === 'string' ? e.resourceId : undefined,
      unsavedToken: typeof e.unsavedToken === 'string' ? e.unsavedToken : undefined,
      isDirty: e.isDirty,
      draft
    })
  }

  const snapshot = {
    schemaVersion: DOCUMENT_SESSION_RECOVERY_SCHEMA_VERSION,
    savedAt: o.savedAt,
    sessions
  }
  return serializedSize(snapshot) <= DOCUMENT_RECOVERY_MAX_BYTES ? snapshot : null
}

function serializedSize(value: unknown): number {
  const serialized = JSON.stringify(value)
  if (serialized.length > DOCUMENT_RECOVERY_MAX_BYTES) return Infinity
  return new TextEncoder().encode(serialized).length
}

export function boundDocumentRecoverySnapshot(
  snapshot: DocumentSessionRecoverySnapshot
): DocumentSessionRecoverySnapshot {
  let sessions = [...snapshot.sessions]
  if (sessions.length > DOCUMENT_RECOVERY_MAX_SESSIONS) {
    sessions = sessions
      .sort((a, b) => Number(b.isDirty) - Number(a.isDirty))
      .slice(0, DOCUMENT_RECOVERY_MAX_SESSIONS)
  }

  let totalBytes = serializedSize({ ...snapshot, sessions: [] })
  const bounded: DocumentRecoveryEntry[] = []
  for (const entry of sessions) {
    const payloadBytes = serializedSize(entry) + (bounded.length ? 1 : 0)
    if (totalBytes + payloadBytes > DOCUMENT_RECOVERY_MAX_BYTES) continue
    totalBytes += payloadBytes
    bounded.push(entry)
  }

  return {
    schemaVersion: snapshot.schemaVersion,
    savedAt: snapshot.savedAt,
    sessions: bounded
  }
}
