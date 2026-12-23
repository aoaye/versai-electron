/**
 * Document ↔ Preview/Live bridge (VRS-201).
 */

import type { ProjectSlide, SlideInfo, SongWithTags } from '../../../shared/types'
import type { DocumentSessionId } from '../../../shared/documentSession'
import {
  createDocumentPreviewSource,
  createScripturePreviewSource,
  createTransientPreviewSource,
  type PresentationPreviewSource
} from '../../../shared/presentationSource'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { usePresentationStore } from '../stores/presentationStore'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { useSettingsStore } from '../stores/settingsStore'
import { getSongForSession } from './songDocumentAdapter'
import { getSlideDeckBaselineUpdatedAt, getSlideDeckForSession } from './slideDeckDocumentAdapter'
import { lyricsToSlidesWithDisplayFit } from '../utils/lyricsSlidesWithDisplayFit'
import { parseSlideDeckContent } from '../utils/parseSlideDeckContent'
import { applyGeneratedSlidesLive } from '../live/goLiveSequences'

function songRevision(song: SongWithTags): string {
  return String(song.updatedAt ? new Date(song.updatedAt).getTime() : Date.now())
}

function deckRevision(deck: SlideInfo): string {
  const baseline = deck.updatedAt ? new Date(deck.updatedAt).getTime() : Date.now()
  return String(baseline)
}

function applyTransientPreview(
  slides: ProjectSlide[],
  source: PresentationPreviewSource,
  activeSlideId?: string
): void {
  const presentation = usePresentationStore.getState()
  presentation.setPreviewSource(source)
  presentation.setTransientPreviewSlides(slides)
  presentation.setActiveSlideId(activeSlideId ?? slides[0]?.id ?? '')
  useServiceFlowStore.getState().setActiveId('')
}

export async function previewLibrarySong(
  song: SongWithTags,
  stillCurrent: () => boolean = () => true
): Promise<ProjectSlide[]> {
  const settings = useSettingsStore.getState()
  const parsedSlides = await lyricsToSlidesWithDisplayFit(song.lyrics, `${song.id}-preview`, {
    templates: settings.displayTemplates,
    assignments: settings.displayTemplateAssignments,
    defaultPresentationFont: settings.defaultPresentationFont,
    roleContent: { title: song.title },
    songId: song.id,
    versionId: song.latestVersionId,
    songUpdatedAt: song.updatedAt
  })
  if (!stillCurrent() || !parsedSlides.length) return []
  applyTransientPreview(
    parsedSlides,
    {
      ...createTransientPreviewSource(song.id, song.title, songRevision(song)),
      documentKind: 'song',
      songVersionId: song.latestVersionId ?? undefined
    },
    parsedSlides[0]?.id
  )
  return parsedSlides
}

export function previewLibrarySlideDeck(deck: SlideInfo): ProjectSlide[] {
  const parsed = parseSlideDeckContent(deck.content, {
    emptyFallback: { id: `${deck.id}-preview-1`, text: deck.title }
  })
  applyTransientPreview(
    parsed.slides,
    {
      ...createTransientPreviewSource(deck.id, deck.title, deckRevision(deck)),
      documentKind: 'slide-deck'
    },
    parsed.slides[0]?.id
  )
  usePresentationStore.getState().setLoop(parsed.loop)
  return parsed.slides
}

export function previewScriptureSlides(
  title: string,
  slides: ProjectSlide[],
  sourceId: string,
  sourceRevision: string
): void {
  applyTransientPreview(
    slides,
    createScripturePreviewSource(sourceId, title, sourceRevision),
    slides[0]?.id
  )
}

export async function previewDocumentSession(sessionId: DocumentSessionId): Promise<boolean> {
  const store = useDocumentWorkspaceStore.getState()
  const session = store.sessions[sessionId]
  if (!session) return false

  if (session.kind === 'song') {
    const song = getSongForSession(sessionId)
    if (!song) return false
    const settings = useSettingsStore.getState()
    const parsedSlides = await lyricsToSlidesWithDisplayFit(song.lyrics, `${song.id}-preview`, {
      templates: settings.displayTemplates,
      assignments: settings.displayTemplateAssignments,
      defaultPresentationFont: settings.defaultPresentationFont,
      roleContent: { title: song.title },
      songId: song.id,
      versionId: song.latestVersionId,
      songUpdatedAt: song.updatedAt
    })
    applyTransientPreview(
      parsedSlides,
      {
        ...createDocumentPreviewSource({
          sessionId,
          title: song.title,
          kind: 'song',
          resourceId: song.id,
          sourceRevision: songRevision(song)
        }),
        songVersionId: song.latestVersionId ?? undefined
      },
      parsedSlides[0]?.id
    )
    return true
  }

  if (session.kind === 'slide-deck') {
    const deck = getSlideDeckForSession(sessionId)
    if (!deck) return false
    const parsed = parseSlideDeckContent(deck.content, {
      emptyFallback: { id: `${deck.id}-preview-1`, text: deck.title }
    })
    applyTransientPreview(
      parsed.slides,
      createDocumentPreviewSource({
        sessionId,
        title: deck.title,
        kind: 'slide-deck',
        resourceId: deck.id,
        sourceRevision: String(getSlideDeckBaselineUpdatedAt(sessionId) ?? deckRevision(deck))
      }),
      parsed.slides[0]?.id
    )
    usePresentationStore.getState().setLoop(parsed.loop)
    return true
  }

  return false
}

export async function getCurrentPreviewRevision(
  source: PresentationPreviewSource
): Promise<string | null> {
  if (source.kind === 'document' && source.documentKind === 'song' && source.resourceId) {
    const res = await window.api.songs.getById(source.resourceId)
    if (!res.success || !res.data) return null
    return songRevision(res.data)
  }
  if (source.kind === 'document' && source.documentKind === 'slide-deck' && source.resourceId) {
    const res = await window.api.slides.getById(source.resourceId)
    if (!res.success || !res.data) return null
    return deckRevision(res.data)
  }
  if (source.kind === 'transient' && source.resourceId) {
    const songRes = await window.api.songs.getById(source.resourceId)
    if (songRes.success && songRes.data) return songRevision(songRes.data)
    const deckRes = await window.api.slides.getById(source.resourceId)
    if (deckRes.success && deckRes.data) return deckRevision(deckRes.data)
  }
  return source.sourceRevision
}

export async function refreshPreviewFromSource(): Promise<boolean> {
  const source = usePresentationStore.getState().previewSource
  if (!source) return false

  if (source.kind === 'document') {
    return previewDocumentSession(source.sourceId as DocumentSessionId)
  }
  if (source.kind === 'transient' && source.resourceId) {
    const songRes = await window.api.songs.getById(source.resourceId)
    if (songRes.success && songRes.data) {
      await previewLibrarySong(songRes.data)
      return true
    }
    const deckRes = await window.api.slides.getById(source.resourceId)
    if (deckRes.success && deckRes.data) {
      previewLibrarySlideDeck(deckRes.data)
      return true
    }
  }
  return false
}

export function presentPreviewSlides(slides: ProjectSlide[]): void {
  applyGeneratedSlidesLive(slides)
}

export function isPreviewSourceStale(
  source: PresentationPreviewSource,
  currentRevision: string | null
): boolean {
  if (!currentRevision) return true
  return currentRevision !== source.sourceRevision
}
