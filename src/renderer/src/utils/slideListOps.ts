export function moveSlide<T extends { id: string }>(
  list: T[],
  id: string,
  direction: 'up' | 'down'
): T[] {
  const index = list.findIndex((s) => s.id === id)
  if (index === -1) return list
  if (direction === 'up' && index === 0) return list
  if (direction === 'down' && index === list.length - 1) return list

  const targetIndex = direction === 'up' ? index - 1 : index + 1
  const updated = [...list]
  const temp = updated[index]
  updated[index] = updated[targetIndex]
  updated[targetIndex] = temp
  return updated
}

export function duplicateSlide<T extends { id: string }>(list: T[], slide: T, newId: string): T[] {
  const duplicated: T = {
    ...slide,
    id: newId
  }
  const index = list.findIndex((s) => s.id === slide.id)
  const updated = [...list]
  updated.splice(index + 1, 0, duplicated)
  return updated
}
