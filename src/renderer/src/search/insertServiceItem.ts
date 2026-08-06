/**
 * Insert a service-flow item after the currently selected item,
 * or append when nothing is selected / active id is missing.
 */
export function insertAfterActive<T extends { id: string }>(
  items: T[],
  activeId: string | null | undefined,
  newItem: T
): T[] {
  if (!activeId) return [...items, newItem]
  const index = items.findIndex((item) => item.id === activeId)
  if (index < 0) return [...items, newItem]
  const next = items.slice()
  next.splice(index + 1, 0, newItem)
  return next
}

export type SearchResultAction = 'preview' | 'goLive' | 'add' | 'edit'

/** Map palette Enter chords to actions (caller must only invoke when search is focused). */
export function searchActionFromEnterKey(e: {
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}): SearchResultAction {
  if (e.altKey) return 'edit'
  if (e.ctrlKey || e.metaKey) return 'add'
  if (e.shiftKey) return 'goLive'
  return 'preview'
}
