import type { ProjectItem, SongWithTags } from '../../../shared/types'
import { parseLibrarySongIdFromAgendaItemId } from '../live/lyricTrackingLiveBind'
import { useServiceFlowStore, type AgendaSnapshot } from '../stores/serviceFlowStore'
import { useSettingsStore } from '../stores/settingsStore'
import { lyricsToSlidesWithDisplayFit } from '../utils/lyricsSlidesWithDisplayFit'

export function sourceId(item: ProjectItem): string | null {
  return item.librarySongId ?? parseLibrarySongIdFromAgendaItemId(item.id)
}

export function songOccurrences(plan: AgendaSnapshot, target: ProjectItem): ProjectItem[] {
  const id = sourceId(target)
  return plan.items.filter(
    (item) => item.type === 'song' && (id ? sourceId(item) === id : item.id === target.id)
  )
}

export async function editAgendaSong(
  plan: AgendaSnapshot,
  target: ProjectItem,
  all: boolean,
  value: string | SongWithTags
): Promise<void> {
  const affected = all ? songOccurrences(plan, target) : [target]
  const source = typeof value === 'string' ? undefined : value
  const lyrics = typeof value === 'string' ? value : value.lyrics
  if (!lyrics?.trim()) throw new Error('Add lyrics before saving.')
  if (source && source.id !== sourceId(target)) throw new Error('The library link has changed.')
  const settings = useSettingsStore.getState()
  const slidesByItemId = { ...plan.slidesByItemId }
  for (const item of affected) {
    const slides = await lyricsToSlidesWithDisplayFit(lyrics, item.id, {
      templates: settings.displayTemplates,
      assignments: settings.displayTemplateAssignments,
      defaultPresentationFont: settings.defaultPresentationFont,
      roleContent: { title: source?.title ?? item.title },
      songId: source?.id,
      versionId: source?.latestVersionId,
      songUpdatedAt: source?.updatedAt
    })
    if (!slides.length) throw new Error('These lyrics produced no slides.')
    slidesByItemId[item.id] = slides
  }
  if (source) {
    const current = await window.api.songs.getById(source.id)
    if (
      !current.success ||
      !current.data ||
      current.data.latestVersionId !== source.latestVersionId ||
      current.data.lyrics !== source.lyrics ||
      current.data.title !== source.title ||
      String(current.data.updatedAt) !== String(source.updatedAt)
    )
      throw new Error('The library song changed or is unavailable. Reopen to compare again.')
  }
  const flow = useServiceFlowStore.getState()
  if (
    !plan.items.includes(target) ||
    flow.items !== plan.items ||
    flow.slidesByItemId !== plan.slidesByItemId
  )
    throw new Error('The agenda changed. Copy your edits and reopen this song.')
  const items = plan.items.map((item) => {
    if (!affected.includes(item)) return item
    if (!source) return { ...item, serviceLyrics: lyrics }
    const next = {
      ...item,
      title: source.title,
      librarySongId: source.id,
      songVersionId: source.latestVersionId ?? null
    }
    delete next.serviceLyrics
    return next
  })
  flow.commitDraft({ items, slidesByItemId, activeId: flow.activeId })
}
