/**
 * Preview/Live source descriptors (VRS-201).
 */

import type { DocumentKind } from './documentKinds'

export type PreviewSourceKind = 'agenda' | 'transient' | 'document' | 'scripture'

export interface PresentationPreviewSource {
  kind: PreviewSourceKind
  /** Agenda item id, document sessionId, resource id, or transient key */
  sourceId: string
  title: string
  documentKind?: DocumentKind
  songVersionId?: string
  resourceId?: string
  /** Revision token captured at preview time (updatedAt ms, content hash, etc.) */
  sourceRevision: string
  capturedAt: number
}

export interface PresentationLiveSnapshot {
  /** Playback policy captured at take, independent of subsequent preview changes. */
  loop?: boolean
  takenFrom: PresentationPreviewSource | null
  takenAt: number
}

export function createTransientPreviewSource(
  sourceId: string,
  title: string,
  sourceRevision: string,
  resourceId?: string
): PresentationPreviewSource {
  return {
    kind: 'transient',
    sourceId,
    title,
    resourceId: resourceId ?? sourceId,
    sourceRevision,
    capturedAt: Date.now()
  }
}

export function createDocumentPreviewSource(input: {
  sessionId: string
  title: string
  kind: DocumentKind
  resourceId?: string
  sourceRevision: string
}): PresentationPreviewSource {
  return {
    kind: 'document',
    sourceId: input.sessionId,
    title: input.title,
    documentKind: input.kind,
    resourceId: input.resourceId,
    sourceRevision: input.sourceRevision,
    capturedAt: Date.now()
  }
}

export function createAgendaPreviewSource(
  itemId: string,
  title: string,
  sourceRevision: string
): PresentationPreviewSource {
  return {
    kind: 'agenda',
    sourceId: itemId,
    title,
    sourceRevision,
    capturedAt: Date.now()
  }
}

export function createScripturePreviewSource(
  sourceId: string,
  title: string,
  sourceRevision: string
): PresentationPreviewSource {
  return {
    kind: 'scripture',
    sourceId,
    title,
    sourceRevision,
    capturedAt: Date.now()
  }
}

export function normalizePresentationPreviewSource(raw: unknown): PresentationPreviewSource | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const kind = o.kind
  if (kind !== 'agenda' && kind !== 'transient' && kind !== 'document' && kind !== 'scripture') {
    return null
  }
  if (typeof o.sourceId !== 'string' || typeof o.title !== 'string') return null
  if (typeof o.sourceRevision !== 'string' || typeof o.capturedAt !== 'number') return null
  const documentKind = o.documentKind
  if (documentKind !== undefined && documentKind !== 'song' && documentKind !== 'slide-deck') {
    return null
  }
  return {
    kind,
    sourceId: o.sourceId,
    title: o.title,
    documentKind,
    ...(typeof o.songVersionId === 'string' && o.songVersionId
      ? { songVersionId: o.songVersionId }
      : {}),
    resourceId: typeof o.resourceId === 'string' ? o.resourceId : undefined,
    sourceRevision: o.sourceRevision,
    capturedAt: o.capturedAt
  }
}
