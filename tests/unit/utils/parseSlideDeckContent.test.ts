import { parseSlideDeckContent } from '../../../src/renderer/src/utils/parseSlideDeckContent'

describe('parseSlideDeckContent', () => {
  it('parses an object payload and reads loop', () => {
    const content = JSON.stringify({
      slides: [{ id: 'a', text: 'One' }],
      loop: false
    })
    expect(parseSlideDeckContent(content)).toMatchObject({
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
    const parsed = parseSlideDeckContent(content)
    expect(parsed.slides).toEqual([{ id: 'x', text: 'Array' }])
    expect(parsed.document?.schemaVersion).toBe(2)
  })

  it('returns empty slides with no fallback (save path)', () => {
    expect(parseSlideDeckContent(null)).toEqual({ slides: [], loop: true })
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    expect(parseSlideDeckContent('not-json')).toEqual({
      slides: [],
      loop: true,
      compatibility: {
        ok: false,
        code: 'malformed',
        message: 'Slide deck content is not valid JSON.'
      }
    })
    spy.mockRestore()
  })

  it('projects a versioned native envelope', () => {
    const content = JSON.stringify({
      type: 'native',
      loop: false,
      schemaVersion: 1,
      referenceWidth: 1920,
      referenceHeight: 1080,
      resources: [],
      slides: [
        {
          id: 'native-slide',
          elements: [
            {
              kind: 'richText',
              id: 'native-element',
              transform: { x: 0, y: 0, w: 100, h: 100 },
              zIndex: 0,
              content: {
                blocks: [{ type: 'paragraph', spans: [{ text: 'Native' }] }]
              }
            }
          ]
        }
      ]
    })

    const parsed = parseSlideDeckContent(content)
    expect(parsed.loop).toBe(false)
    expect(parsed.slides).toEqual([
      {
        id: 'native-slide',
        text: 'Native',
        elements: [{ type: 'text', x: 0, y: 0, w: 100, h: 100, text: 'Native' }]
      }
    ])
    expect(parsed.document?.schemaVersion).toBe(2)
  })

  it('fails safely for future and malformed documents', () => {
    expect(parseSlideDeckContent(JSON.stringify({ schemaVersion: 999 }))).toMatchObject({
      slides: [],
      compatibility: { ok: false, code: 'unsupported_version' }
    })
    expect(parseSlideDeckContent(JSON.stringify({ slides: [null] }))).toMatchObject({
      slides: [],
      compatibility: { ok: false, code: 'malformed' }
    })
  })

  it('does not apply emptyFallback when compatibility fails', () => {
    const parsed = parseSlideDeckContent(JSON.stringify({ schemaVersion: 999 }), {
      emptyFallback: { id: 'deck-preview-1', text: 'Title' }
    })
    expect(parsed.slides).toEqual([])
    expect(parsed.compatibility).toMatchObject({ ok: false, code: 'unsupported_version' })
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
