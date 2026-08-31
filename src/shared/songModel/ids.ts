/** Portable ID for shared modules (main + renderer). */
export function newSongModelId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `sm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`
}
