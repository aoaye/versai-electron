import {
  createOrderedSelection,
  dropInsertBeforeIndex,
  nearestSurvivor,
  orderSelectedIds,
  pointerSelectionIntent,
  primarySelectedId,
  reduceOrderedSelection,
  reorderPreservingSelection,
  type OrderedSelectionState
} from '../../../src/shared/orderedSelection'

const IDS = ['a', 'b', 'c', 'd', 'e'] as const

function sel(
  selectedIds: string[],
  cursorId: string | null = selectedIds[0] ?? null,
  anchorId: string | null = cursorId
): OrderedSelectionState {
  return { selectedIds, cursorId, anchorId }
}

describe('pointerSelectionIntent', () => {
  it('maps replace / toggle / range / additiveRange from modifiers', () => {
    expect(pointerSelectionIntent({ mod: false, shift: false })).toBe('replace')
    expect(pointerSelectionIntent({ mod: true, shift: false })).toBe('toggle')
    expect(pointerSelectionIntent({ mod: false, shift: true })).toBe('range')
    expect(pointerSelectionIntent({ mod: true, shift: true })).toBe('additiveRange')
  })
})

describe('reduceOrderedSelection pointer grammar', () => {
  it('replace selects only the target and sets cursor and anchor', () => {
    const next = reduceOrderedSelection(sel(['a', 'c'], 'c', 'a'), { type: 'replace', id: 'b' })
    expect(next).toEqual({ selectedIds: ['b'], cursorId: 'b', anchorId: 'b' })
  })

  it('toggle adds or removes without using last-selected as anchor', () => {
    const withB = reduceOrderedSelection(sel(['a'], 'a', 'a'), {
      type: 'toggle',
      id: 'c',
      orderedIds: IDS
    })
    expect(withB.selectedIds).toEqual(['a', 'c'])
    expect(withB.cursorId).toBe('c')
    expect(withB.anchorId).toBe('c')

    const withoutA = reduceOrderedSelection(withB, {
      type: 'toggle',
      id: 'a',
      orderedIds: IDS
    })
    expect(withoutA.selectedIds).toEqual(['c'])
    expect(withoutA.anchorId).toBe('a')
  })

  it('range uses explicit anchorId, never last selected id', () => {
    // Selection is [a, c] in doc order, but last append was c; anchor stays a.
    const state = sel(['a', 'c'], 'c', 'a')
    const next = reduceOrderedSelection(state, { type: 'range', id: 'd', orderedIds: IDS })
    expect(next.selectedIds).toEqual(['a', 'b', 'c', 'd'])
    expect(next.cursorId).toBe('d')
    expect(next.anchorId).toBe('a')
  })

  it('additiveRange unions the anchor→target span into the existing set', () => {
    const state = sel(['a'], 'a', 'a')
    const toggled = reduceOrderedSelection(state, {
      type: 'toggle',
      id: 'e',
      orderedIds: IDS
    })
    // anchor is now e; additive range from e to c adds c,d,e
    const next = reduceOrderedSelection(toggled, {
      type: 'additiveRange',
      id: 'c',
      orderedIds: IDS
    })
    expect(next.selectedIds).toEqual(['a', 'c', 'd', 'e'])
    expect(next.cursorId).toBe('c')
    expect(next.anchorId).toBe('e')
  })
})

describe('reduceOrderedSelection keyboard grammar', () => {
  it('moveCursor without extend replaces like a plain arrow', () => {
    const next = reduceOrderedSelection(sel(['a', 'b'], 'b', 'a'), {
      type: 'moveCursor',
      id: 'c',
      orderedIds: IDS
    })
    expect(next).toEqual({ selectedIds: ['c'], cursorId: 'c', anchorId: 'c' })
  })

  it('moveCursor with extend grows from anchor (Shift+arrow)', () => {
    const next = reduceOrderedSelection(sel(['b'], 'b', 'b'), {
      type: 'moveCursor',
      id: 'd',
      extend: true,
      orderedIds: IDS
    })
    expect(next.selectedIds).toEqual(['b', 'c', 'd'])
    expect(next.cursorId).toBe('d')
    expect(next.anchorId).toBe('b')
  })

  it('selectAll selects every id with first anchor and last cursor', () => {
    const next = reduceOrderedSelection(sel(['b'], 'b', 'b'), {
      type: 'selectAll',
      orderedIds: IDS
    })
    expect(next.selectedIds).toEqual([...IDS])
    expect(next.anchorId).toBe('a')
    expect(next.cursorId).toBe('e')
  })

  it('clear collapses to cursor-only for Escape', () => {
    const next = reduceOrderedSelection(sel(['a', 'b', 'c'], 'b', 'a'), { type: 'clear' })
    expect(next).toEqual({ selectedIds: ['b'], cursorId: 'b', anchorId: 'b' })
  })
})

describe('reconcile and afterDelete', () => {
  it('reconcile drops missing ids and repairs invalid cursor/anchor', () => {
    const next = reduceOrderedSelection(sel(['a', 'gone', 'c'], 'gone', 'gone'), {
      type: 'reconcile',
      orderedIds: ['a', 'c', 'd']
    })
    expect(next.selectedIds).toEqual(['a', 'c'])
    expect(next.cursorId).toBe('a')
    expect(next.anchorId).toBe('a')
  })

  it('afterDelete moves cursor/anchor to the nearest surviving slide', () => {
    const state = sel(['b', 'c', 'd'], 'c', 'b')
    const next = reduceOrderedSelection(state, {
      type: 'afterDelete',
      orderedIdsBefore: IDS,
      deletedIds: ['b', 'c']
    })
    expect(next.selectedIds).toEqual(['d'])
    expect(next.cursorId).toBe('d')
    expect(next.anchorId).toBe('d')
  })

  it('nearestSurvivor prefers the next item at the deleted index, else previous', () => {
    expect(nearestSurvivor(IDS, ['a'], 'a')).toBe('b')
    expect(nearestSurvivor(IDS, ['e'], 'e')).toBe('d')
    expect(nearestSurvivor(IDS, ['b', 'c'], 'c')).toBe('d')
    expect(nearestSurvivor(['only'], ['only'], 'only')).toBeNull()
  })
})

describe('helpers', () => {
  it('orderSelectedIds keeps document order', () => {
    expect(orderSelectedIds(IDS, ['e', 'a', 'c'])).toEqual(['a', 'c', 'e'])
  })

  it('primarySelectedId prefers cursor when selected', () => {
    expect(primarySelectedId(sel(['a', 'c'], 'c', 'a'))).toBe('c')
    expect(primarySelectedId(sel(['a'], null, null))).toBe('a')
  })

  it('reorderPreservingSelection keeps relative order of a non-contiguous set', () => {
    // Move a,c,e before index 3 (d) → remaining b,d with insert at adjusted 2?
    // insertBeforeIndex 3 means before d in original [a,b,c,d,e]
    // removed before 3: a,c → adjusted = 3-2 = 1 → [b] + [a,c,e] + [d] = b,a,c,e,d
    expect(reorderPreservingSelection(IDS, ['a', 'c', 'e'], 3)).toEqual(['b', 'a', 'c', 'e', 'd'])
    // Drop at start
    expect(reorderPreservingSelection(IDS, ['c', 'e'], 0)).toEqual(['c', 'e', 'a', 'b', 'd'])
    // Drop at end
    expect(reorderPreservingSelection(IDS, ['a', 'c'], 5)).toEqual(['b', 'd', 'e', 'a', 'c'])
  })

  it('dropInsertBeforeIndex places downward drops after the hovered item', () => {
    expect(dropInsertBeforeIndex(['a', 'b', 'c'], 'a', 'c')).toBe(3)
    expect(dropInsertBeforeIndex(['a', 'b', 'c'], 'c', 'a')).toBe(0)
    expect(dropInsertBeforeIndex(['a', 'b', 'c'], 'b', 'c')).toBe(3)
    expect(reorderPreservingSelection(['a', 'b', 'c'], ['a'], 3)).toEqual(['b', 'c', 'a'])
  })

  it('createOrderedSelection seeds a single id', () => {
    expect(createOrderedSelection('x')).toEqual({
      selectedIds: ['x'],
      cursorId: 'x',
      anchorId: 'x'
    })
    expect(createOrderedSelection(null)).toEqual({
      selectedIds: [],
      cursorId: null,
      anchorId: null
    })
  })
})
