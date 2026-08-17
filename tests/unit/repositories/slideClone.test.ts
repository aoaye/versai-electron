import { buildClonedSlideInfo } from '../../../src/db/repositories/slideClone'
import type { ClonedSlideSource } from '../../../src/db/repositories/slideClone'

describe('buildClonedSlideInfo', () => {
  const original: ClonedSlideSource = {
    id: 'slides-12345',
    title: 'Opening Worship',
    category: 'Sermon',
    content: JSON.stringify([{ id: 's1', text: 'Welcome' }]),
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01')
  }

  it('appends (Copy), defaults category, and mints a slides- id', () => {
    const now = new Date('2026-08-17T12:00:00.000Z')
    const cloned = buildClonedSlideInfo(original, now)
    expect(cloned.id).toMatch(/^slides-\d+-[a-z0-9]+$/)
    expect(cloned.id).not.toBe(original.id)
    expect(cloned.title).toBe('Opening Worship (Copy)')
    expect(cloned.category).toBe('Sermon')
    expect(cloned.content).toBe(original.content)
    expect(cloned.createdAt).toBe(now)
    expect(cloned.updatedAt).toBe(now)
  })

  it('defaults missing category to General', () => {
    const cloned = buildClonedSlideInfo({ ...original, category: undefined })
    expect(cloned.category).toBe('General')
  })

  it('shares content by string value so editing the clone string does not mutate the source object', () => {
    const cloned = buildClonedSlideInfo(original)
    cloned.content = JSON.stringify([{ id: 's1', text: 'Modified' }])
    expect(original.content).toBe(JSON.stringify([{ id: 's1', text: 'Welcome' }]))
  })
})
