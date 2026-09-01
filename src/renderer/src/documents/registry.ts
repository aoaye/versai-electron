/**
 * Document adapter registry (VRS-198 / VRS-199 / VRS-200).
 */

import type { DocumentKind } from '../../../shared/documentKinds'
import { fakeSlideDeckAdapter } from './fake/fakeSlideDeckAdapter'
import { fakeSongAdapter } from './fake/fakeSongAdapter'
import { songDocumentAdapter } from './songDocumentAdapter'
import { slideDeckDocumentAdapter } from './slideDeckDocumentAdapter'
import type { DocumentAdapterRegistry, DocumentSessionAdapter } from './types'

const PRODUCTION_ADAPTERS: DocumentSessionAdapter[] = [
  songDocumentAdapter,
  slideDeckDocumentAdapter
]

export const documentAdapterRegistry: DocumentAdapterRegistry = new Map(
  PRODUCTION_ADAPTERS.map((adapter) => [adapter.kind, adapter])
)

let testRegistryOverride: DocumentAdapterRegistry | null = null

export function setDocumentAdapterRegistryForTests(registry: DocumentAdapterRegistry | null): void {
  testRegistryOverride = registry
}

function activeRegistry(): DocumentAdapterRegistry {
  return testRegistryOverride ?? documentAdapterRegistry
}

export function getDocumentAdapter(kind: DocumentKind): DocumentSessionAdapter {
  const adapter = activeRegistry().get(kind)
  if (!adapter) throw new Error(`No document adapter registered for kind: ${kind}`)
  return adapter
}

export function listRegisteredDocumentKinds(): DocumentKind[] {
  return [...activeRegistry().keys()]
}

/** Test registry with fake song adapter (VRS-198 unit tests). */
export function createFakeDocumentAdapterRegistry(): DocumentAdapterRegistry {
  return new Map([
    ['song', fakeSongAdapter],
    ['slide-deck', fakeSlideDeckAdapter]
  ])
}
