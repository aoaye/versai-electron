import type { ProjectItem, ProjectSlide } from '../../../shared/types'
import type { PresentationPreviewSource } from '../../../shared/presentationSource'

export type LiveSongIdentity = ProjectItem & { type: 'song' }

export function parseLibrarySongIdFromAgendaItemId(itemId: string): string | null {
  // Template songs use song-<epoch ms>-<index>, without a library link.
  // Legacy library copies use song-<library id>-<epoch ms>.
  if (/^song-\d+-\d{1,12}$/.test(itemId)) return null
  return /^song-(.+)-(\d+)$/.exec(itemId)?.[1] ?? null
}

// A resource id alone also describes a slide deck. Only accept an actual song slide.
export function resolveLiveSongIdentity(
  item: ProjectItem | undefined,
  slide: ProjectSlide | undefined,
  source?: PresentationPreviewSource | null
): LiveSongIdentity | undefined {
  if (item)
    return item.type === 'song'
      ? {
          ...item,
          type: 'song',
          librarySongId: item.librarySongId ?? parseLibrarySongIdFromAgendaItemId(item.id)
        }
      : undefined
  if (!slide || slide.scripture || !source || slide.generatedContentType !== 'song') return
  if (
    source.kind !== 'transient' &&
    !(source.kind === 'document' && source.documentKind === 'song')
  )
    return
  if (source.documentKind && source.documentKind !== 'song') return
  const id = source.resourceId ?? (source.kind === 'transient' ? source.sourceId : undefined)
  if (!id) return
  return {
    type: 'song',
    id: `song:${id}`,
    title: source.title,
    librarySongId: id,
    songVersionId: source.songVersionId
  }
}
