import { useCallback, useState } from 'react'

export interface CanvasElementSelection {
  selectedIds: string[]
  primaryId: string | null
  selectedCount: number
  select: (id: string, options?: { additive?: boolean; toggle?: boolean }) => void
  selectMany: (ids: string[], options?: { additive?: boolean }) => void
  clear: () => void
  isSelected: (id: string) => boolean
}

/**
 * Element selection for the design canvas. Independent of VRS-154 slide ordered-selection.
 */
export function useCanvasElementSelection(initialIds: string[] = []): CanvasElementSelection {
  const [selectedIds, setSelectedIds] = useState<string[]>(initialIds)

  const select = useCallback((id: string, options?: { additive?: boolean; toggle?: boolean }) => {
    setSelectedIds((current) => {
      if (options?.toggle) {
        return current.includes(id)
          ? current.filter((candidate) => candidate !== id)
          : [...current, id]
      }
      if (options?.additive) {
        return current.includes(id) ? current : [...current, id]
      }
      return [id]
    })
  }, [])

  const selectMany = useCallback((ids: string[], options?: { additive?: boolean }) => {
    setSelectedIds((current) => {
      if (!options?.additive) return [...ids]
      const next = new Set(current)
      for (const id of ids) next.add(id)
      return [...next]
    })
  }, [])

  const clear = useCallback(() => {
    setSelectedIds([])
  }, [])

  const isSelected = useCallback((id: string) => selectedIds.includes(id), [selectedIds])

  return {
    selectedIds,
    primaryId: selectedIds[selectedIds.length - 1] ?? null,
    selectedCount: selectedIds.length,
    select,
    selectMany,
    clear,
    isSelected
  }
}
