import type { AgendaSnapshot } from '../stores/serviceFlowStore'
import { fromLocalFileUrl, isLocalFileUrl, toLocalFileUrl } from '../../../shared/utils'
import {
  mediaPathsMatch,
  normalizeMediaPathForMatch,
  classifyMediaPath
} from '../../../shared/mediaPath'
import {
  getBuiltinDisplayTemplate,
  type DisplayTemplateAssignments
} from '../../../shared/displayTemplates'
import { rewriteSlideMediaPaths } from './reconcileAgendaWithLibrary'
import type { FileCheck } from '../../../shared/servicePackage'

export type Dependency = {
  itemId: string
  slide?: number
  kind: 'media' | 'translation' | 'font' | 'template' | 'package'
  label: string
  blocking: boolean
  status: FileCheck['status'] | 'pending' | 'restricted'
}
export type Inventory = {
  translations?: Set<string>
  templates: Set<string>
  assignments: DisplayTemplateAssignments
  font: (family: string) => boolean | undefined
}

export function inspectDependencies(snapshot: AgendaSnapshot, inventory: Inventory): Dependency[] {
  const results: Dependency[] = []
  for (const item of snapshot.items) {
    const itemId = item.id
    const seen = new Set<string>()
    function record(
      kind: Dependency['kind'],
      label: string,
      status: Dependency['status'],
      blocking = false,
      slide?: number
    ): void {
      const key = JSON.stringify([kind, label, slide])
      if (seen.has(key)) return
      seen.add(key)
      results.push({ itemId, slide, kind, label, status, blocking })
    }
    function media(file?: string, slide?: number, blocking = false): void {
      if (file) record('media', fromLocalFileUrl(file), 'pending', blocking, slide)
    }
    function font(name?: string, slide?: number): void {
      if (!name) return
      const found = inventory.font(name)
      if (!found) record('font', name, found === false ? 'missing' : 'unavailable', false, slide)
    }
    const slides = snapshot.slidesByItemId[itemId] ?? []
    if (item.portableSource?.issues)
      record('package', item.portableSource.issues, 'unavailable', !slides.length && !item.filePath)
    media(item.filePath, undefined, true)
    if (item.type === 'media' && !item.filePath && !slides.length)
      record('package', 'No media assigned', 'missing', true)
    for (const id of [
      item.scriptureSelection?.translationId,
      item.scriptureSelection?.secondaryTranslationId
    ]) {
      if (id && !inventory.translations?.has(id))
        record(
          'translation',
          id,
          inventory.translations ? 'missing' : 'unavailable',
          !slides.length
        )
    }
    for (const mapping of [
      inventory.assignments.defaults,
      ...Object.values(inventory.assignments.byOutput ?? {})
    ]) {
      const key = mapping?.[item.type]
      if (key && !inventory.templates.has(key) && !getBuiltinDisplayTemplate(key))
        record('template', key, 'missing')
    }
    slides.forEach((s, i) => {
      media(s.backgroundImage, i + 1)
      media(s.imagePath, i + 1, !s.text)
      font(s.textStyle?.fontFamily, i + 1)
      for (const el of s.elements ?? []) {
        media(el.imagePath, i + 1)
        media(el.videoPath, i + 1)
        media(el.posterPath, i + 1)
        font(el.fontFamily, i + 1)
        font(el.textStyle?.fontFamily, i + 1)
      }
    })
  }
  return results
}

export function filesToCheck(refs: Dependency[], known: Map<string, FileCheck>): string[] {
  const files = new Map<string, string>()
  for (const ref of refs) {
    if (ref.kind !== 'media') continue
    const key = normalizeMediaPathForMatch(ref.label)
    if (!known.has(key)) files.set(key, ref.label)
  }
  return [...files.values()]
}

export function replaceInDraft(
  snapshot: AgendaSnapshot,
  ref: Dependency,
  replacement: string,
  all: boolean
): AgendaSnapshot {
  if (
    ref.kind !== 'media' ||
    !classifyMediaPath(replacement) ||
    classifyMediaPath(replacement) !== classifyMediaPath(ref.label)
  )
    throw new Error('Choose a file of the same media type.')
  const slidesByItemId = { ...snapshot.slidesByItemId }
  const items = snapshot.items.map((item) => {
    if (!all && item.id !== ref.itemId) return item
    const slides = slidesByItemId[item.id]
    if (slides) {
      const updated = slides.map((s) =>
        rewriteSlideMediaPaths(s, [{ oldPath: ref.label, newPath: replacement }])
      )
      if (updated.some((s, i) => s !== slides[i])) slidesByItemId[item.id] = updated
    }
    if (!mediaPathsMatch(item.filePath, ref.label)) return item
    return {
      ...item,
      libraryMediaId: null,
      filePath:
        item.filePath && isLocalFileUrl(item.filePath) ? toLocalFileUrl(replacement) : replacement
    }
  })
  return { items, slidesByItemId, activeId: snapshot.activeId }
}
