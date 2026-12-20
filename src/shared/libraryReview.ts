import type { ServiceEvent } from './serviceEvents'

export interface AssetReview {
  id: string
  title: string
  filePath: string
  size: number | null
  state: 'available' | 'missing' | 'unreadable'
  duplicateOf?: string
}
export function similarSongs(
  songs: { title: string; artist: string | null; id: string }[]
): string[] {
  const groups = new Map<string, string[]>()
  for (const song of songs) {
    const key = song.title.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
    const labels = groups.get(key) ?? []
    labels.push([song.title, song.artist, song.id].filter(Boolean).join(' · '))
    groups.set(key, labels)
  }
  return [...groups.values()].filter((g) => g.length > 1).map((g) => g.join(' / '))
}

export function usage(
  events: ServiceEvent[]
): Array<{ itemId: string; title: string; type: string; starts: number; firstMs: number }> {
  const items = new Map<
    string,
    { itemId: string; title: string; type: string; starts: number; firstMs: number }
  >()
  const replaced = new Set(events.map((e) => e.supersedesEventId).filter(Boolean))
  for (const event of events) {
    const p = event.payload
    if (event.eventType !== 'AGENDA_ITEM_DISPLAYED' || !('itemType' in p) || replaced.has(event.id))
      continue
    const row = items.get(p.itemId) ?? {
      itemId: p.itemId,
      title: p.title ?? p.itemType,
      type: p.itemType,
      starts: 0,
      firstMs: event.startMs
    }
    row.starts++
    items.set(p.itemId, row)
  }
  return [...items.values()]
}
