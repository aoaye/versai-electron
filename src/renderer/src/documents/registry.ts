/**
 * Document adapter registry (VRS-198).
 */

import type { DocumentKind } from '../../../shared/documentKinds'
import { fakeSlideDeckAdapter } from './fake/fakeSlideDeckAdapter'
import { fakeSongAdapter } from './fake/fakeSongAdapter'
import type { DocumentAdapterRegistry, DocumentSessionAdapter } from './types'

const ADAPTERS: DocumentSessionAdapter[] = [fakeSongAdapter, fakeSlideDeckAdapter]

export const documentAdapterRegistry: DocumentAdapterRegistry = new Map(
  ADAPTERS.map((adapter) => [adapter.kind, adapter])
)

export function getDocumentAdapter(kind: DocumentKind): DocumentSessionAdapter {
  const adapter = documentAdapterRegistry.get(kind)
  if (!adapter) throw new Error(`No document adapter registered for kind: ${kind}`)
  return adapter
}

export function listRegisteredDocumentKinds(): DocumentKind[] {
  return [...documentAdapterRegistry.keys()]
}
