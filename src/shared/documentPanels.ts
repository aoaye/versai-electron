/**
 * Document panel registry — distinct from singleton workspace tools (VRS-198).
 */

import type { DocumentKind } from './documentKinds'
import { DOCUMENT_KINDS, isDocumentKind } from './documentKinds'

export interface DocumentPanelDefinition {
  kind: DocumentKind
  /** Stable Dockview component registration key. */
  componentKey: string
  defaultTitle: string
  minWidthPx: number
  minHeightPx: number
}

export const DOCUMENT_PANEL_DEFINITIONS: readonly DocumentPanelDefinition[] = [
  {
    kind: 'song',
    componentKey: 'workspace.document.song',
    defaultTitle: 'Song',
    minWidthPx: 320,
    minHeightPx: 200
  },
  {
    kind: 'slide-deck',
    componentKey: 'workspace.document.slide-deck',
    defaultTitle: 'Slide Deck',
    minWidthPx: 320,
    minHeightPx: 200
  }
] as const

const BY_KIND = new Map(DOCUMENT_PANEL_DEFINITIONS.map((d) => [d.kind, d]))

export function getDocumentPanelDefinition(kind: DocumentKind): DocumentPanelDefinition {
  const def = BY_KIND.get(kind)
  if (!def) throw new Error(`Unknown document kind: ${kind}`)
  return def
}

export function isKnownDocumentComponentKey(key: unknown): key is string {
  if (typeof key !== 'string') return false
  return DOCUMENT_PANEL_DEFINITIONS.some((d) => d.componentKey === key)
}

export function documentKindForComponentKey(key: string): DocumentKind | null {
  const found = DOCUMENT_PANEL_DEFINITIONS.find((d) => d.componentKey === key)
  return found?.kind ?? null
}

export function assertDocumentRegistryKinds(): void {
  for (const kind of DOCUMENT_KINDS) {
    if (!BY_KIND.has(kind)) {
      throw new Error(`Document registry missing kind: ${kind}`)
    }
  }
}

export function isDocumentKindRegistered(value: unknown): value is DocumentKind {
  return isDocumentKind(value) && BY_KIND.has(value)
}
