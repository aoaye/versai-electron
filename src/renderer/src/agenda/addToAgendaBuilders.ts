import type { MediaInfo, ProjectSlide, SongWithTags } from '../../../shared/types'
import type { ServiceItem } from '../components/workspace/ServiceFlow'
import { lyricsToSlides } from '../utils/lyricsToSlides'
import { parseSlideDeckContent } from '../utils/parseSlideDeckContent'
import { insertAfterActive } from '../search/insertServiceItem'

export type AgendaInsertMode = 'after-active' | 'append'
export type AgendaSelectMode = 'always' | 'if-empty'

export interface AgendaAddPlan {
  item: ServiceItem
  slides: ProjectSlide[]
  insert: AgendaInsertMode
  select: AgendaSelectMode
}

export function insertAgendaItems(
  items: ServiceItem[],
  activeServiceId: string,
  newItem: ServiceItem,
  mode: AgendaInsertMode
): ServiceItem[] {
  if (mode === 'append') {
    return [...items, newItem]
  }
  return insertAfterActive(items, activeServiceId, newItem)
}

export function buildScriptureAgendaItem(input: {
  now: number
  title: string
  slides: ProjectSlide[]
  scriptureRef?: ServiceItem['scriptureRef']
}): AgendaAddPlan {
  const item: ServiceItem = {
    id: `scripture-${input.now}`,
    title: input.title,
    type: 'scripture',
    scriptureRef: input.scriptureRef
  }
  return { item, slides: input.slides, insert: 'after-active', select: 'always' }
}

export function buildSongAgendaItem(input: {
  now: number
  song: Pick<SongWithTags, 'id' | 'title' | 'lyrics'>
}): AgendaAddPlan {
  const itemId = `song-${input.song.id}-${input.now}`
  const item: ServiceItem = {
    id: itemId,
    title: input.song.title,
    type: 'song'
  }
  return {
    item,
    slides: lyricsToSlides(input.song.lyrics, itemId),
    insert: 'after-active',
    select: 'if-empty'
  }
}

export function buildDeckAgendaItem(input: {
  now: number
  title: string
  content: string | null | undefined
}): AgendaAddPlan {
  const itemId = `presentation-${input.now}`
  const parsed = parseSlideDeckContent(input.content, {
    emptyFallback: { id: `${itemId}-1`, text: input.title }
  })
  const item: ServiceItem = {
    id: itemId,
    title: input.title,
    type: 'presentation',
    loop: parsed.loop
  }
  return { item, slides: parsed.slides, insert: 'after-active', select: 'always' }
}

export function buildMediaAgendaItem(input: {
  now: number
  media: Pick<MediaInfo, 'title' | 'filePath' | 'mediaType' | 'loop' | 'preload'>
}): AgendaAddPlan {
  const item: ServiceItem = {
    id: `media-${input.now}`,
    title: input.media.title,
    type: 'media',
    filePath: input.media.filePath,
    mediaType: input.media.mediaType,
    loop: input.media.loop !== null ? !!input.media.loop : input.media.mediaType === 'background',
    preload: input.media.preload || 'auto'
  }
  return { item, slides: [], insert: 'after-active', select: 'always' }
}

export function buildBlankAgendaItem(input: {
  now: number
  type: 'song' | 'scripture' | 'presentation' | 'other'
  count: number
}): AgendaAddPlan {
  const itemId = `${input.type}-${input.now}`
  let title = ''
  let slides: ProjectSlide[] = []

  switch (input.type) {
    case 'song':
      title = `New Worship Song ${input.count}`
      slides = [
        { id: `${itemId}-1`, text: `${title}\nVerse 1 text goes here...` },
        { id: `${itemId}-2`, text: 'Chorus\nChorus text goes here...' }
      ]
      break
    case 'scripture':
      title = `New Scripture Reference ${input.count}`
      slides = [{ id: `${itemId}-1`, text: `Scripture Passage\n\nEnter verse text here...` }]
      break
    case 'presentation':
      title = `New Presentation ${input.count}`
      slides = [{ id: `${itemId}-1`, text: `Slide Title\n\n- Point 1\n- Point 2` }]
      break
    case 'other':
      title = `New Item ${input.count}`
      slides = [{ id: `${itemId}-1`, text: `New Item\n\nEnter details here...` }]
      break
  }

  return {
    item: { id: itemId, title, type: input.type },
    slides,
    insert: 'append',
    select: 'if-empty'
  }
}

export function buildPickedMediaAgendaItem(input: {
  now: number
  filePath: string
}): AgendaAddPlan {
  const ext = input.filePath.split('.').pop()?.toLowerCase() || ''
  const baseName =
    input.filePath.replace(/\\/g, '/').split('/').pop()?.split('.').shift() || 'Media File'

  let mediaType: 'image' | 'video' | 'audio' | 'background' = 'video'
  if (['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) {
    mediaType = 'audio'
  } else if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) {
    mediaType = 'image'
  }

  const item: ServiceItem = {
    id: `media-${input.now}`,
    title: baseName,
    type: 'media',
    filePath: input.filePath,
    mediaType,
    loop: false,
    preload: 'auto'
  }
  return { item, slides: [], insert: 'append', select: 'if-empty' }
}

export function parseImportedDocumentToSlides(
  contentStr: string,
  ext: string,
  newItemId: string,
  baseName: string
): { slides: ProjectSlide[]; docType: 'song' | 'presentation'; title: string } {
  let initialSlides: ProjectSlide[] = []
  let docType: 'song' | 'presentation' = 'presentation'
  let title = baseName

  if (ext === 'json') {
    try {
      const data = JSON.parse(contentStr) as Record<string, unknown>
      if (Array.isArray(data)) {
        initialSlides = (data as unknown[]).map((text: unknown, index: number) => ({
          id: `${newItemId}-${index}`,
          text:
            typeof text === 'string'
              ? text
              : text &&
                  typeof text === 'object' &&
                  'text' in text &&
                  typeof (text as Record<string, unknown>).text === 'string'
                ? String((text as Record<string, unknown>).text)
                : JSON.stringify(text)
        }))
      } else if (data && typeof data === 'object') {
        if (data.type === 'song' || data.verses || data.lyrics) {
          docType = 'song'
          title = typeof data.title === 'string' ? data.title : baseName
          const verses = (data.verses || data.lyrics || []) as unknown[]
          initialSlides = verses.map((v: unknown, index: number) => {
            if (typeof v === 'string') return { id: `${newItemId}-${index}`, text: v }
            const vObj = v as Record<string, unknown>
            const name =
              typeof vObj?.name === 'string'
                ? vObj.name
                : typeof vObj?.label === 'string'
                  ? vObj.label
                  : ''
            const text = typeof vObj?.text === 'string' ? vObj.text : ''
            return { id: `${newItemId}-${index}`, text: name ? `${name}\n${text}` : text }
          })
        } else {
          title = typeof data.title === 'string' ? data.title : baseName
          const slides = (data.slides || []) as unknown[]
          initialSlides = slides.map((s: unknown, index: number) => {
            if (typeof s === 'string') return { id: `${newItemId}-${index}`, text: s }
            const sObj = s as Record<string, unknown>
            return {
              id: `${newItemId}-${index}`,
              text: typeof sObj?.text === 'string' ? sObj.text : '',
              imagePath: typeof sObj?.imagePath === 'string' ? sObj.imagePath : undefined
            }
          })
        }
      }
    } catch {
      initialSlides = [{ id: `${newItemId}-1`, text: contentStr }]
    }
  } else {
    const lines = contentStr.split('\n')
    const hasChords = lines.some((l) => l.includes('[') && l.includes(']'))
    if (hasChords || ext === 'chordpro' || ext === 'cho' || ext === 'pro') {
      docType = 'song'
      const parsedText = contentStr.replace(/\[[^\]]+\]/g, '').replace(/\{[^|}]+\}/g, '')
      const blocks = parsedText.split(/\r?\n\r?\n/).filter((b) => b.trim().length > 0)
      initialSlides = blocks.map((block, index) => ({
        id: `${newItemId}-${index}`,
        text: block.trim()
      }))
    } else {
      const blocks = contentStr.split(/\r?\n\r?\n/).filter((b) => b.trim().length > 0)
      initialSlides = blocks.map((block, index) => ({
        id: `${newItemId}-${index}`,
        text: block.trim()
      }))
    }
  }

  if (initialSlides.length === 0) {
    initialSlides = [{ id: `${newItemId}-1`, text: contentStr || 'Empty Document' }]
  }

  return { slides: initialSlides, docType, title }
}
