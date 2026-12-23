export function parseLibrarySongIdFromAgendaItemId(itemId: string): string | null {
  // Template songs use song-<epoch ms>-<index>, without a library link.
  // Legacy library copies use song-<library id>-<epoch ms>.
  if (/^song-\d+-\d{1,12}$/.test(itemId)) return null
  return /^song-(.+)-(\d+)$/.exec(itemId)?.[1] ?? null
}

export function transientSongItemId(songId: string): string {
  return `song:${songId}`
}
