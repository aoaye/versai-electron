/**
 * Restorable document session descriptors (VRS-198).
 * Stores identity only — never raw unsaved editor payloads.
 */

import type { DocumentKind } from './documentKinds'
import { isDocumentKind } from './documentKinds'
import type { DocumentSessionId } from './documentSession'
import { normalizeDocumentResourceRef } from './documentSession'

export const DOCUMENT_SESSION_SNAPSHOT_SCHEMA_VERSION = 1 as const

export interface RestorableDocumentDescriptor {
  schemaVersion: typeof DOCUMENT_SESSION_SNAPSHOT_SCHEMA_VERSION
  sessionId: DocumentSessionId
  kind: DocumentKind
  title: string
  resourceRef: {
    kind: DocumentKind
    resourceId?: string
    unsavedToken?: string
  }
  updatedAt: number
}

export interface DocumentSessionSnapshot {
  schemaVersion: typeof DOCUMENT_SESSION_SNAPSHOT_SCHEMA_VERSION
  descriptors: RestorableDocumentDescriptor[]
}

export interface DocumentSessionLayoutBinding {
  sessionId: DocumentSessionId
  dockviewPanelId: string
  kind: DocumentKind
  componentKey: string
}

export function createEmptyDocumentSessionSnapshot(): DocumentSessionSnapshot {
  return { schemaVersion: DOCUMENT_SESSION_SNAPSHOT_SCHEMA_VERSION, descriptors: [] }
}

export function normalizeRestorableDocumentDescriptor(
  input: unknown
): RestorableDocumentDescriptor | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Partial<RestorableDocumentDescriptor>
  if (raw.schemaVersion !== DOCUMENT_SESSION_SNAPSHOT_SCHEMA_VERSION) return null
  if (
    typeof raw.sessionId !== 'string' ||
    !raw.sessionId ||
    Object.hasOwn(Object.prototype, raw.sessionId)
  )
    return null
  if (!isDocumentKind(raw.kind)) return null
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null
  if (typeof raw.updatedAt !== 'number' || !Number.isFinite(raw.updatedAt)) return null
  const resourceRef = normalizeDocumentResourceRef(raw.resourceRef)
  if (!resourceRef || resourceRef.kind !== raw.kind) return null
  return {
    schemaVersion: DOCUMENT_SESSION_SNAPSHOT_SCHEMA_VERSION,
    sessionId: raw.sessionId,
    kind: raw.kind,
    title: raw.title.trim(),
    resourceRef,
    updatedAt: raw.updatedAt
  }
}

export function normalizeDocumentSessionSnapshot(input: unknown): DocumentSessionSnapshot | null {
  if (input == null) return null
  if (typeof input !== 'object') return null
  const raw = input as Partial<DocumentSessionSnapshot>
  if (raw.schemaVersion !== DOCUMENT_SESSION_SNAPSHOT_SCHEMA_VERSION) return null
  if (!Array.isArray(raw.descriptors)) return null
  const descriptors: RestorableDocumentDescriptor[] = []
  for (const item of raw.descriptors) {
    const normalized = normalizeRestorableDocumentDescriptor(item)
    if (!normalized) return null
    descriptors.push(normalized)
  }
  return { schemaVersion: DOCUMENT_SESSION_SNAPSHOT_SCHEMA_VERSION, descriptors }
}

export function normalizeDocumentSessionLayoutBindings(
  input: unknown
): DocumentSessionLayoutBinding[] | undefined {
  if (input == null) return undefined
  if (!Array.isArray(input)) return undefined
  const out: DocumentSessionLayoutBinding[] = []
  for (const item of input) {
    if (!item || typeof item !== 'object') return undefined
    const raw = item as Partial<DocumentSessionLayoutBinding>
    if (typeof raw.sessionId !== 'string' || !raw.sessionId) return undefined
    if (typeof raw.dockviewPanelId !== 'string' || !raw.dockviewPanelId) return undefined
    if (!isDocumentKind(raw.kind)) return undefined
    if (typeof raw.componentKey !== 'string' || !raw.componentKey) return undefined
    out.push({
      sessionId: raw.sessionId,
      dockviewPanelId: raw.dockviewPanelId,
      kind: raw.kind,
      componentKey: raw.componentKey
    })
  }
  return out
}

/** Reject layout/session payloads that embed raw document editor content. */
export function layoutContainsForbiddenDocumentContent(value: unknown, depth = 0): boolean {
  if (depth > 12 || value == null) return false
  if (typeof value === 'string') {
    const lower = value.toLowerCase()
    return (
      lower.includes('"lyrics"') || lower.includes('"slides"') || lower.includes('"deckcontent"')
    )
  }
  if (Array.isArray(value)) {
    return value.some((v) => layoutContainsForbiddenDocumentContent(v, depth + 1))
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>
    const forbiddenKeys = ['lyrics', 'slides', 'deckContent', 'editorPayload', 'documentContent']
    for (const key of forbiddenKeys) {
      if (key in obj) return true
    }
    return Object.values(obj).some((v) => layoutContainsForbiddenDocumentContent(v, depth + 1))
  }
  return false
}
