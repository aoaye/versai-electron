import { parseSlideDeckContent } from '../../../src/renderer/src/utils/parseSlideDeckContent'

describe('parseSlideDeckContent', () => {
  it('parses an object payload and reads loop', () => {
    const content = JSON.stringify({
      slides: [{ id: 'a', text: 'One' }],
      loop: false
    })
    expect(parseSlideDeckContent(content)).toEqual({
      slides: [{ id: 'a', text: 'One' }],
      loop: false
    })
  })

  it('defaults loop to true when the field is omitted', () => {
    const content = JSON.stringify({ slides: [{ id: 'a', text: 'One' }] })
    expect(parseSlideDeckContent(content).loop).toBe(true)
  })

  it('honours loop: false when readLoop is true', () => {
    const content = JSON.stringify({
      slides: [{ id: 'a', text: 'One' }],
      loop: false
    })
    expect(parseSlideDeckContent(content, { readLoop: true }).loop).toBe(false)
  })

  it('ignores loop when readLoop is false (MediaBrowser present)', () => {
    const content = JSON.stringify({
      slides: [{ id: 'a', text: 'One' }],
      loop: false
    })
    expect(parseSlideDeckContent(content, { readLoop: false }).loop).toBe(true)
  })

  it('parses a JSON array as slides', () => {
    const content = JSON.stringify([{ id: 'x', text: 'Array' }])
    expect(parseSlideDeckContent(content).slides).toEqual([{ id: 'x', text: 'Array' }])
  })

  it('returns empty slides with no fallback (save path)', () => {
    expect(parseSlideDeckContent(null)).toEqual({ slides: [], loop: true })
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    expect(parseSlideDeckContent('not-json')).toEqual({ slides: [], loop: true })
    spy.mockRestore()
  })

  it('substitutes emptyFallback when slides parse empty', () => {
    expect(
      parseSlideDeckContent('', {
        emptyFallback: { id: 'deck-preview-1', text: 'Title' }
      })
    ).toEqual({
      slides: [{ id: 'deck-preview-1', text: 'Title' }],
      loop: true
    })
  })
})
