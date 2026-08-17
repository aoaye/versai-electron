import { duplicateSlide, moveSlide } from '../../../src/renderer/src/utils/slideListOps'

describe('moveSlide', () => {
  const slides = [
    { id: 's1', text: 'Slide 1' },
    { id: 's2', text: 'Slide 2' },
    { id: 's3', text: 'Slide 3' }
  ]

  it('is a no-op at the top and bottom boundaries', () => {
    expect(moveSlide(slides, 's1', 'up')).toEqual(slides)
    expect(moveSlide(slides, 's3', 'down')).toEqual(slides)
  })

  it('is a no-op for an unknown id', () => {
    expect(moveSlide(slides, 'missing', 'up')).toEqual(slides)
  })

  it('swaps with the neighbour', () => {
    expect(moveSlide(slides, 's2', 'up').map((s) => s.id)).toEqual(['s2', 's1', 's3'])
    expect(moveSlide(slides, 's2', 'down').map((s) => s.id)).toEqual(['s1', 's3', 's2'])
  })
})

describe('duplicateSlide', () => {
  it('inserts a copy immediately after the source with a caller-supplied id', () => {
    const slides = [
      { id: 's1', text: 'Slide 1', transitionDuration: 500, layout: 'text-only' as const },
      { id: 's2', text: 'Slide 2', transitionDuration: 300, layout: 'lower-third' as const }
    ]
    const updated = duplicateSlide(slides, slides[0], 's1-dup')
    expect(updated).toHaveLength(3)
    expect(updated[0].id).toBe('s1')
    expect(updated[1].id).toBe('s1-dup')
    expect(updated[1].text).toBe('Slide 1')
    expect(updated[1].transitionDuration).toBe(500)
    expect(updated[1].layout).toBe('text-only')
    expect(updated[2].id).toBe('s2')
  })
})
