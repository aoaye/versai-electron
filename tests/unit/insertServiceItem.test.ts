import {
  insertAfterActive,
  searchActionFromEnterKey
} from '../../src/renderer/src/search/insertServiceItem'

describe('insertAfterActive', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

  it('appends when no active id', () => {
    expect(insertAfterActive(items, null, { id: 'd' }).map((i) => i.id)).toEqual([
      'a',
      'b',
      'c',
      'd'
    ])
    expect(insertAfterActive(items, undefined, { id: 'd' }).map((i) => i.id)).toEqual([
      'a',
      'b',
      'c',
      'd'
    ])
  })

  it('appends when active id is missing from list', () => {
    expect(insertAfterActive(items, 'missing', { id: 'd' }).map((i) => i.id)).toEqual([
      'a',
      'b',
      'c',
      'd'
    ])
  })

  it('inserts after the active item', () => {
    expect(insertAfterActive(items, 'a', { id: 'd' }).map((i) => i.id)).toEqual([
      'a',
      'd',
      'b',
      'c'
    ])
    expect(insertAfterActive(items, 'b', { id: 'd' }).map((i) => i.id)).toEqual([
      'a',
      'b',
      'd',
      'c'
    ])
    expect(insertAfterActive(items, 'c', { id: 'd' }).map((i) => i.id)).toEqual([
      'a',
      'b',
      'c',
      'd'
    ])
  })

  it('does not mutate the original array', () => {
    const copy = [...items]
    insertAfterActive(items, 'a', { id: 'd' })
    expect(items).toEqual(copy)
  })
})

describe('searchActionFromEnterKey', () => {
  it('maps modifier chords', () => {
    expect(
      searchActionFromEnterKey({ shiftKey: false, ctrlKey: false, metaKey: false, altKey: false })
    ).toBe('preview')
    expect(
      searchActionFromEnterKey({ shiftKey: true, ctrlKey: false, metaKey: false, altKey: false })
    ).toBe('goLive')
    expect(
      searchActionFromEnterKey({ shiftKey: false, ctrlKey: true, metaKey: false, altKey: false })
    ).toBe('add')
    expect(
      searchActionFromEnterKey({ shiftKey: false, ctrlKey: false, metaKey: true, altKey: false })
    ).toBe('add')
    expect(
      searchActionFromEnterKey({ shiftKey: true, ctrlKey: true, metaKey: false, altKey: false })
    ).toBe('add')
    expect(
      searchActionFromEnterKey({ shiftKey: true, ctrlKey: false, metaKey: false, altKey: true })
    ).toBe('edit')
  })
})
