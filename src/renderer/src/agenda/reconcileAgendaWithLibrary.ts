import type {
  MediaInfo,
  ProjectItem,
  ProjectSlide,
  SlideInfo,
  SongWithTags
} from '../../../shared/types'
import { mediaPathsMatch, normalizeMediaPathForMatch } from '../../../shared/mediaPath'
import { isLocalFileUrl, toLocalFileUrl } from '../../../shared/utils'
import { syncLiveOutputText } from '../live/liveOutputSync'
import {
  parseLibrarySongIdFromAgendaItemId,
  syncLyricTrackingForLiveItem
} from '../live/lyricTrackingLiveBind'
import { useMediaStore } from '../stores/mediaStore'
import { usePresentationStore } from '../stores/presentationStore'
import { useServiceEventStore } from '../stores/serviceEventStore'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { useSettingsStore } from '../stores/settingsStore'
import { lyricsToSlidesWithDisplayFit } from '../utils/lyricsSlidesWithDisplayFit'
import { parseSlideDeckContent } from '../utils/parseSlideDeckContent'

export { mediaPathsMatch, normalizeMediaPathForMatch }

export interface MediaRelinkEntry {
  id?: string | null
  oldPath?: string | null
  newPath: string
}

function matchesLibrarySong(item: ProjectItem, songId: string): boolean {
  if (item.type !== 'song') return false
  if (item.librarySongId != null) return item.librarySongId === songId
  return parseLibrarySongIdFromAgendaItemId(item.id) === songId
}

function syncActiveLivePresentation(
  itemId: string,
  nextSlides: ProjectSlide[],
  loop?: boolean
): void {
  if (useServiceFlowStore.getState().liveId !== itemId) return
  const pres = usePresentationStore.getState()
  if (typeof loop === 'boolean') {
    pres.setLoop(loop)
  }
  pres.setLiveSlides(nextSlides)
  const matched = nextSlides.find((s) => s.id === pres.liveSlideId) ?? nextSlides[0] ?? null
  if (matched) {
    if (pres.liveSlideId !== matched.id) {
      pres.setLiveSlideId(matched.id)
    }
    syncLiveOutputText(matched.text || '')
  } else {
    pres.setLiveSlideId('')
    syncLiveOutputText('')
  }
}

export async function reconcileAgendaSongUpdate(
  song: SongWithTags,
  options?: { respectPinnedPolicy?: boolean }
): Promise<void> {
  const flow = useServiceFlowStore.getState()
  const matchingItems = flow.items.filter((item) => matchesLibrarySong(item, song.id))
  if (matchingItems.length === 0) return

  const respectPinned = options?.respectPinnedPolicy ?? true
  const settings = useSettingsStore.getState()
  const itemsToReproject: ProjectItem[] = []

  const nextItems = flow.items.map((item) => {
    if (!matchesLibrarySong(item, song.id)) {
      return item
    }
    const isPinnedAtDifferentVersion =
      respectPinned &&
      item.songVersionPolicy === 'pinned' &&
      item.songVersionId != null &&
      song.latestVersionId != null &&
      item.songVersionId !== song.latestVersionId

    if (isPinnedAtDifferentVersion) {
      return {
        ...item,
        title: song.title,
        librarySongId: song.id
      }
    }

    itemsToReproject.push(item)
    return {
      ...item,
      title: song.title,
      librarySongId: song.id,
      songVersionId: song.latestVersionId ?? item.songVersionId ?? null
    }
  })

  const projected = new Map<string, ProjectSlide[]>()
  for (const item of itemsToReproject) {
    const newSlides = await lyricsToSlidesWithDisplayFit(song.lyrics, item.id, {
      templates: settings.displayTemplates,
      assignments: settings.displayTemplateAssignments,
      defaultPresentationFont: settings.defaultPresentationFont,
      roleContent: { title: song.title },
      songId: song.id,
      versionId: song.latestVersionId,
      songUpdatedAt: song.updatedAt
    })
    projected.set(item.id, newSlides)
  }
  const latestFlow = useServiceFlowStore.getState()
  // Never publish stale projections over a newly opened plan or a changed cue.
  const replacements = new Map(nextItems.map((next, i) => [flow.items[i], next]))
  const slidesByItemId = { ...latestFlow.slidesByItemId }
  const items = latestFlow.items.map((item) => {
    const next = replacements.get(item)
    if (
      !next ||
      next === item ||
      latestFlow.slidesByItemId[item.id] !== flow.slidesByItemId[item.id]
    )
      return item
    const slides = projected.get(item.id)
    if (slides) slidesByItemId[item.id] = slides
    return next
  })
  if (!items.some((item, i) => item !== latestFlow.items[i])) return
  latestFlow.commitDraft({ items, slidesByItemId, activeId: latestFlow.activeId })
  for (const item of itemsToReproject) {
    const newSlides = projected.get(item.id)
    if (!newSlides || slidesByItemId[item.id] !== newSlides) continue
    syncActiveLivePresentation(item.id, newSlides)
    const openRun = useServiceEventStore.getState().openRun
    if (latestFlow.liveId === item.id && openRun?.status === 'ACTIVE') {
      const updatedItem = items.find((candidate) => candidate.id === item.id) ?? item
      const activeSlideId = usePresentationStore.getState().liveSlideId || newSlides[0]?.id
      void syncLyricTrackingForLiveItem({
        runId: openRun.id,
        nextItem: updatedItem,
        initialSlideId: activeSlideId,
        slides: newSlides
      })
    }
  }
}

export function reconcileAgendaDeckUpdate(deck: SlideInfo): void {
  if (!deck.id) return
  const flow = useServiceFlowStore.getState()
  const matching = flow.items.filter(
    (item) => item.type === 'presentation' && item.librarySlideId === deck.id
  )
  if (matching.length === 0) return

  const parsedByItem = new Map<string, ReturnType<typeof parseSlideDeckContent>>()
  for (const item of matching) {
    parsedByItem.set(
      item.id,
      parseSlideDeckContent(deck.content, {
        emptyFallback: { id: `${item.id}-1`, text: deck.title }
      })
    )
  }

  const nextItems = flow.items.map((item) => {
    const parsed = parsedByItem.get(item.id)
    if (!parsed) return item
    return {
      ...item,
      title: deck.title,
      loop: parsed.loop
    }
  })
  const slidesByItemId = { ...flow.slidesByItemId }
  for (const [id, parsed] of parsedByItem) slidesByItemId[id] = parsed.slides
  flow.commitDraft({ items: nextItems, slidesByItemId, activeId: flow.activeId })

  for (const item of matching) {
    const parsed = parsedByItem.get(item.id)!
    syncActiveLivePresentation(item.id, parsed.slides, parsed.loop)
  }
}

function rewriteMatchingPath(
  candidate: string | undefined,
  relinks: readonly MediaRelinkEntry[]
): string | undefined {
  if (!candidate) return candidate
  for (const relink of relinks) {
    if (relink.oldPath && mediaPathsMatch(candidate, relink.oldPath)) {
      return isLocalFileUrl(candidate) ? toLocalFileUrl(relink.newPath) : relink.newPath
    }
  }
  return candidate
}

function rewriteSlideMediaPaths(
  slide: ProjectSlide,
  relinks: readonly MediaRelinkEntry[]
): ProjectSlide {
  let changed = false
  const nextImagePath = rewriteMatchingPath(slide.imagePath, relinks)
  if (nextImagePath !== slide.imagePath) changed = true

  const nextBg = rewriteMatchingPath(slide.backgroundImage, relinks)
  if (nextBg !== slide.backgroundImage) changed = true

  let nextElements = slide.elements
  if (slide.elements && slide.elements.length > 0) {
    let elChanged = false
    const mapped = slide.elements.map((el) => {
      const rewrittenImage = rewriteMatchingPath(el.imagePath, relinks)
      const rewrittenVideo = rewriteMatchingPath(el.videoPath, relinks)
      const rewrittenPoster = rewriteMatchingPath(el.posterPath, relinks)
      if (
        rewrittenImage !== el.imagePath ||
        rewrittenVideo !== el.videoPath ||
        rewrittenPoster !== el.posterPath
      ) {
        elChanged = true
        return {
          ...el,
          ...(rewrittenImage !== undefined ? { imagePath: rewrittenImage } : {}),
          ...(rewrittenVideo !== undefined ? { videoPath: rewrittenVideo } : {}),
          ...(rewrittenPoster !== undefined ? { posterPath: rewrittenPoster } : {})
        }
      }
      return el
    })
    if (elChanged) {
      nextElements = mapped
      changed = true
    }
  }

  if (!changed) return slide
  return {
    ...slide,
    imagePath: nextImagePath,
    backgroundImage: nextBg,
    elements: nextElements
  }
}

export function reconcileAgendaMediaRelink(relinks: readonly MediaRelinkEntry[]): void {
  if (relinks.length === 0) return

  const flow = useServiceFlowStore.getState()
  const effectiveRelinks = relinks.map((r) => {
    if (r.oldPath || r.id == null) return r
    const linkedItem = flow.items.find((item) => item.libraryMediaId === r.id)
    return linkedItem?.filePath ? { ...r, oldPath: linkedItem.filePath } : r
  })

  let itemsChanged = false
  const nextItems = flow.items.map((item) => {
    const matched = effectiveRelinks.find(
      (r) =>
        (r.id != null && item.libraryMediaId != null && item.libraryMediaId === r.id) ||
        (r.oldPath != null && mediaPathsMatch(item.filePath, r.oldPath))
    )
    if (!matched || mediaPathsMatch(item.filePath, matched.newPath)) return item
    itemsChanged = true
    return {
      ...item,
      libraryMediaId: matched.id ?? item.libraryMediaId ?? null,
      filePath:
        item.filePath && isLocalFileUrl(item.filePath)
          ? toLocalFileUrl(matched.newPath)
          : matched.newPath
    }
  })

  let slidesChanged = false
  const nextSlidesByItemId: Record<string, ProjectSlide[]> = {}
  for (const [itemId, slides] of Object.entries(flow.slidesByItemId)) {
    let listChanged = false
    const updatedSlides = slides.map((slide) => {
      const next = rewriteSlideMediaPaths(slide, effectiveRelinks)
      if (next !== slide) listChanged = true
      return next
    })
    if (listChanged) slidesChanged = true
    nextSlidesByItemId[itemId] = listChanged ? updatedSlides : slides
  }
  if (itemsChanged || slidesChanged)
    flow.commitDraft({
      items: itemsChanged ? nextItems : flow.items,
      slidesByItemId: slidesChanged ? nextSlidesByItemId : flow.slidesByItemId,
      activeId: flow.activeId
    })
  if (slidesChanged) {
    if (flow.liveId && nextSlidesByItemId[flow.liveId]) {
      syncActiveLivePresentation(flow.liveId, nextSlidesByItemId[flow.liveId])
    }
  }

  const mediaState = useMediaStore.getState()
  const nextPreview = rewriteMatchingPath(mediaState.previewBackgroundMedia, effectiveRelinks)
  if (nextPreview !== undefined && nextPreview !== mediaState.previewBackgroundMedia) {
    mediaState.setPreviewBackgroundMedia(nextPreview)
  }
  const nextLiveBg = rewriteMatchingPath(mediaState.liveBackgroundMedia, effectiveRelinks)
  if (nextLiveBg !== undefined && nextLiveBg !== mediaState.liveBackgroundMedia) {
    mediaState.setLiveBackgroundMedia(nextLiveBg)
  }
}

export function buildMediaSnapshotMap(
  mediaSources: ReadonlyArray<readonly MediaInfo[]>
): Map<string, string> {
  const map = new Map<string, string>()
  for (const list of mediaSources) {
    for (const m of list) {
      if (m.id && m.filePath) map.set(m.id, m.filePath)
    }
  }
  return map
}
