import { toLocalFileUrl } from '../utils'
import type { AssetRef } from './types'

export type DeckAssetStatus = 'ok' | 'missing' | 'empty'

export interface ResolvedDeckAsset {
  status: DeckAssetStatus
  /** Absolute filesystem path when known. */
  path: string
  /** `local-file://` URL when status is ok; empty otherwise. */
  url: string
}

export interface ResolveDeckAssetOptions {
  /** When provided, used to decide missing vs ok. Defaults to non-empty path = ok. */
  assetExists?: (path: string) => boolean
}

/**
 * Central asset resolution for deck elements (canvas, thumbnails, preview, output).
 * Does not embed binaries — only resolves path → URL / missing state.
 */
export function resolveDeckAsset(
  asset: AssetRef | null | undefined,
  options: ResolveDeckAssetOptions = {}
): ResolvedDeckAsset {
  const path = asset?.path?.trim() ?? ''
  if (!path) {
    return { status: 'empty', path: '', url: '' }
  }
  if (options.assetExists && !options.assetExists(path)) {
    return { status: 'missing', path, url: '' }
  }
  return { status: 'ok', path, url: toLocalFileUrl(path) }
}

/**
 * Relink an asset while preserving all other element/asset metadata.
 * Returns a new AssetRef with the updated path.
 */
export function relinkAsset(asset: AssetRef, newPath: string): AssetRef {
  return { kind: asset.kind, path: newPath }
}
