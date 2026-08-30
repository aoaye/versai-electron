export interface OrderedSelectionState {
  /** Selected ids, kept in document order when derived from the ordered list. */
  selectedIds: string[]
  /** Keyboard/primary focus id; drives inspector when set. */
  cursorId: string | null
  /** Shift-range origin; never inferred from last selected id. */
  anchorId: string | null
}

export type OrderedSelectionAction =
  | { type: 'replace'; id: string }
  | { type: 'toggle'; id: string; orderedIds: readonly string[] }
  | { type: 'range'; id: string; orderedIds: readonly string[] }
  | { type: 'additiveRange'; id: string; orderedIds: readonly string[] }
  | { type: 'moveCursor'; id: string; extend?: boolean; orderedIds: readonly string[] }
  | { type: 'selectAll'; orderedIds: readonly string[] }
  | { type: 'clear' }
  | { type: 'reconcile'; orderedIds: readonly string[] }
  | {
      type: 'afterDelete'
      orderedIdsBefore: readonly string[]
      deletedIds: readonly string[]
    }

export interface PointerModifiers {
  /** Platform modifier: Ctrl on Win/Linux, Command on macOS. */
  mod: boolean
  shift: boolean
}

export type PointerSelectionIntent = 'replace' | 'toggle' | 'range' | 'additiveRange'
