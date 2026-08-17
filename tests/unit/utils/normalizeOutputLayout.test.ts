import { normalizeOutputLayout } from '../../../src/renderer/src/utils/normalizeOutputLayout'

describe('normalizeOutputLayout', () => {
  it('keeps full and lower-third', () => {
    expect(normalizeOutputLayout('full')).toBe('full')
    expect(normalizeOutputLayout('lower-third')).toBe('lower-third')
  })

  it('maps legacy layout values to full', () => {
    expect(normalizeOutputLayout('confidence')).toBe('full')
    expect(normalizeOutputLayout('upper-third')).toBe('full')
    expect(normalizeOutputLayout('custom')).toBe('full')
    expect(normalizeOutputLayout(undefined)).toBe('full')
  })
})
