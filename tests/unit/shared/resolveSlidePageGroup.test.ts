import type { ProjectSlide } from '../../../src/shared/types'
import { resolveSlidePageGroup } from '../../../src/shared/textMeasurement'

function page(
  id: string,
  overrides: Partial<ProjectSlide> & {
    pageIndex: number
    pageCount: number
    sourceSlideId: string
  }
): ProjectSlide {
  return { id, text: id, ...overrides }
}

describe('resolveSlidePageGroup', () => {
  const fourPages: ProjectSlide[] = [
    page('cue:p2', { pageIndex: 2, pageCount: 4, sourceSlideId: 'cue', text: 'three' }),
    page('cue:p0', { pageIndex: 0, pageCount: 4, sourceSlideId: 'cue', text: 'one' }),
    page('other:p0', { pageIndex: 0, pageCount: 2, sourceSlideId: 'other', text: 'other' }),
    page('cue:p3', { pageIndex: 3, pageCount: 4, sourceSlideId: 'cue', text: 'four' }),
    page('cue:p1', { pageIndex: 1, pageCount: 4, sourceSlideId: 'cue', text: 'two' })
  ]

  it('returns sorted multi-page group and 0-based pageIndex for the active slide', () => {
    const group = resolveSlidePageGroup(fourPages, 'cue:p1')
    expect(group).not.toBeNull()
    expect(group!.sourceSlideId).toBe('cue')
    expect(group!.pageCount).toBe(4)
    expect(group!.pageIndex).toBe(1)
    expect(group!.pages.map((p) => p.id)).toEqual(['cue:p0', 'cue:p1', 'cue:p2', 'cue:p3'])
    expect(`${group!.pageIndex + 1} of ${group!.pageCount}`).toBe('2 of 4')
  })

  it('returns null when page metadata is missing', () => {
    expect(
      resolveSlidePageGroup(
        [
          { id: 'a', text: 'plain' },
          { id: 'b', text: 'plain2' }
        ],
        'a'
      )
    ).toBeNull()
    expect(
      resolveSlidePageGroup(
        [page('cue:p0', { pageIndex: 0, pageCount: 2, sourceSlideId: 'cue' })],
        'missing'
      )
    ).toBeNull()
  })

  it('returns null when pageCount is 1', () => {
    expect(
      resolveSlidePageGroup(
        [page('cue:p0', { pageIndex: 0, pageCount: 1, sourceSlideId: 'cue' })],
        'cue:p0'
      )
    ).toBeNull()
  })

  it('sorts stably by pageIndex then id when input is unsorted', () => {
    const unsorted: ProjectSlide[] = [
      page('cue:p1-b', { pageIndex: 1, pageCount: 3, sourceSlideId: 'cue' }),
      page('cue:p0', { pageIndex: 0, pageCount: 3, sourceSlideId: 'cue' }),
      page('cue:p1-a', { pageIndex: 1, pageCount: 3, sourceSlideId: 'cue' }),
      page('cue:p2', { pageIndex: 2, pageCount: 3, sourceSlideId: 'cue' })
    ]
    const group = resolveSlidePageGroup(unsorted, 'cue:p1-a')
    expect(group!.pages.map((p) => p.id)).toEqual(['cue:p0', 'cue:p1-a', 'cue:p1-b', 'cue:p2'])
    expect(group!.pageIndex).toBe(1)
  })

  it('prefers stamped pageCount when peer slides are incomplete', () => {
    const partial: ProjectSlide[] = [
      page('cue:p0', { pageIndex: 0, pageCount: 5, sourceSlideId: 'cue' }),
      page('cue:p1', { pageIndex: 1, pageCount: 5, sourceSlideId: 'cue' }),
      page('cue:p2', { pageIndex: 2, pageCount: 5, sourceSlideId: 'cue' })
    ]
    const group = resolveSlidePageGroup(partial, 'cue:p2')
    expect(group!.pageCount).toBe(5)
    expect(group!.pages).toHaveLength(3)
    expect(group!.pageIndex).toBe(2)
  })

  it('clamps navigation edges to available peer pages (first/last)', () => {
    const group = resolveSlidePageGroup(fourPages, 'cue:p0')
    expect(group!.pageIndex).toBe(0)
    const firstId = group!.pages[Math.max(0, group!.pageIndex - 1)]!.id
    expect(firstId).toBe('cue:p0')

    const last = resolveSlidePageGroup(fourPages, 'cue:p3')
    expect(last!.pageIndex).toBe(3)
    const lastId = last!.pages[Math.min(last!.pages.length - 1, last!.pageIndex + 1)]!.id
    expect(lastId).toBe('cue:p3')
  })
})
