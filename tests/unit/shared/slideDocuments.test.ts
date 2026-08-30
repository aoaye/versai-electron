import type { ProjectSlide } from '../../../src/shared/types'
import {
  createStarterNativeDeckContent,
  createStarterNativeDeckDocument,
  DEFAULT_REFERENCE_HEIGHT,
  DEFAULT_REFERENCE_WIDTH,
  migrateNativeDeckDocument,
  NATIVE_DECK_SCHEMA_VERSION,
  parseNativeDeckDocument,
  projectNativeDeckForPresentation,
  serializeNativeDeckDocument,
  stableUuid,
  syncEditorSlidesIntoDocument,
  withEditorSlideDefaults,
  type NativeDeckDocument
} from '../../../src/shared/slideDocuments'

describe('native slide documents', () => {
  const nativeFixture: NativeDeckDocument = {
    schemaVersion: NATIVE_DECK_SCHEMA_VERSION,
    referenceWidth: 1920,
    referenceHeight: 1080,
    resources: [{ name: 'logo', asset: { kind: 'path', path: '/media/logo.png' } }],
    slides: [
      {
        id: '7f1771a7-c756-4fc1-90a5-1306bc0ecb0a',
        notes: 'Speaker note',
        transition: 'fade',
        transitionDuration: 350,
        duration: 8,
        background: { kind: 'color', color: '#101010' },
        elements: [
          {
            kind: 'richText',
            id: '9fc0d6c7-f999-43bd-b275-ea65e98bdb55',
            transform: { x: 5, y: 5, w: 90, h: 35 },
            zIndex: 2,
            locked: true,
            groupId: 'heading',
            boxStyle: { backgroundColor: '#000000', opacity: 0.8 },
            textStyle: { color: '#ffffff', fontSize: 42, fontFamily: 'Outfit' },
            content: {
              blocks: [
                {
                  type: 'paragraph',
                  align: 'center',
                  spans: [
                    {
                      text: 'Native ',
                      marks: [{ type: 'bold' }, { type: 'color', value: '#ffffff' }]
                    },
                    { text: 'deck', marks: [{ type: 'italic' }] }
                  ]
                }
              ]
            }
          },
          {
            kind: 'image',
            id: '29e46113-22ad-4293-8176-6998fc982fe6',
            transform: { x: 10, y: 45, w: 35, h: 45 },
            zIndex: 3,
            asset: { kind: 'path', path: '/media/photo.jpg' },
            objectFit: 'cover'
          },
          {
            kind: 'shape',
            id: 'd60c1b17-6382-4d2f-93c0-77d96896fa4f',
            transform: { x: 50, y: 45, w: 30, h: 30 },
            zIndex: 4,
            shapeType: 'ellipse',
            boxStyle: { backgroundColor: '#ff0000' }
          },
          {
            kind: 'video',
            id: '24ca4fd2-f083-47c7-bd81-03bb18974d7b',
            transform: { x: 0, y: 0, w: 100, h: 100 },
            zIndex: 1,
            asset: { kind: 'path', path: '/media/clip.mp4' }
          }
        ]
      }
    ]
  }

  it('round-trips every supported native property', () => {
    const serialized = serializeNativeDeckDocument(nativeFixture)
    const parsed = parseNativeDeckDocument(JSON.parse(serialized))
    expect(parsed).toEqual({ ok: true, value: nativeFixture })
  })

  it('accepts a native persistence envelope without leaking envelope fields', () => {
    const parsed = parseNativeDeckDocument({
      type: 'native',
      loop: false,
      ...nativeFixture
    })
    expect(parsed).toEqual({ ok: true, value: nativeFixture })
  })

  it('migrates legacy ids deterministically with RFC 4122 UUIDs', () => {
    const legacy: ProjectSlide[] = [
      {
        id: 'legacy-slide',
        text: 'Text',
        elements: [
          { type: 'text', x: 0, y: 0, w: 50, h: 100, text: 'Left' },
          { type: 'image', x: 50, y: 0, w: 50, h: 100, imagePath: '/right.png' }
        ]
      }
    ]
    const first = migrateNativeDeckDocument(legacy)
    const second = migrateNativeDeckDocument(legacy)

    expect(first).toEqual(second)
    expect(first.slides[0].id).toBe('legacy-slide')
    for (const element of first.slides[0].elements) {
      expect(element.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
      )
    }
    expect(stableUuid('same seed')).toBe(stableUuid('same seed'))
    const projected = projectNativeDeckForPresentation(first)
    expect(migrateNativeDeckDocument(projected)).toEqual(first)
  })

  it.each([
    [
      'text-only',
      {
        id: 'text',
        text: 'Welcome',
        layout: 'text-only',
        textColor: '#ffffff'
      }
    ],
    [
      'image-only',
      {
        id: 'image',
        text: '',
        layout: 'image-only',
        imagePath: '/image.png'
      }
    ],
    [
      'split-horizontal',
      {
        id: 'split-h',
        text: 'Left',
        layout: 'split-horizontal',
        imagePath: '/right.png'
      }
    ],
    [
      'split-vertical',
      {
        id: 'split-v',
        text: 'Top',
        layout: 'split-vertical',
        imagePath: '/bottom.png'
      }
    ],
    [
      'color background',
      {
        id: 'color',
        text: 'Color',
        backgroundType: 'color',
        backgroundColor: '#123456'
      }
    ],
    [
      'image background',
      {
        id: 'background-image',
        text: 'Image',
        backgroundType: 'image',
        backgroundImage: '/background.png'
      }
    ],
    [
      'video background',
      {
        id: 'background-video',
        text: 'Video',
        backgroundType: 'video',
        backgroundImage: '/background.mp4'
      }
    ],
    [
      'no background',
      {
        id: 'background-none',
        text: 'None',
        backgroundType: 'none'
      }
    ],
    [
      'lower-third',
      {
        id: 'lower-third',
        text: 'Caption',
        layout: 'lower-third',
        imagePath: '/stage.png'
      }
    ],
    [
      'text and image elements',
      {
        id: 'elements',
        text: 'Legacy flat value',
        notes: 'Keep me',
        transition: 'cut',
        transitionDuration: 200,
        duration: 5,
        elements: [
          {
            type: 'text',
            x: 5,
            y: 10,
            w: 40,
            h: 80,
            text: 'Element text',
            color: '#abcdef',
            fontSize: 28,
            fontFamily: 'Inter',
            align: 'right'
          },
          {
            type: 'image',
            x: 50,
            y: 10,
            w: 45,
            h: 80,
            imagePath: '/element.png'
          }
        ]
      }
    ]
  ])('projects the %s legacy fixture without loss', (_name, fixture) => {
    const slides = [fixture as ProjectSlide]
    expect(projectNativeDeckForPresentation(migrateNativeDeckDocument(slides))).toEqual(slides)
  })

  it('preserves native-only fields across editor project→sync save', () => {
    const projected = withEditorSlideDefaults(projectNativeDeckForPresentation(nativeFixture))
    const synced = syncEditorSlidesIntoDocument(projected, nativeFixture)
    expect(synced).toBe(nativeFixture)
    expect(synced).toEqual(nativeFixture)
  })

  it('updates text on sync while keeping shape, video, resources, and marks', () => {
    const projected = withEditorSlideDefaults(projectNativeDeckForPresentation(nativeFixture))
    const edited = projected.map((slide) => ({ ...slide, text: 'Edited native' }))
    const synced = syncEditorSlidesIntoDocument(edited, nativeFixture)
    expect(synced.resources).toEqual(nativeFixture.resources)
    expect(synced.slides[0].elements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'shape', id: 'd60c1b17-6382-4d2f-93c0-77d96896fa4f' }),
        expect.objectContaining({
          kind: 'video',
          id: '24ca4fd2-f083-47c7-bd81-03bb18974d7b',
          asset: { kind: 'path', path: '/media/clip.mp4' }
        }),
        expect.objectContaining({
          kind: 'image',
          id: '29e46113-22ad-4293-8176-6998fc982fe6',
          objectFit: 'cover'
        })
      ])
    )
    const richText = synced.slides[0].elements.find(
      (element) =>
        element.kind === 'richText' && element.id === '9fc0d6c7-f999-43bd-b275-ea65e98bdb55'
    )
    expect(richText?.kind).toBe('richText')
    if (richText?.kind === 'richText') {
      expect(richText.transform).toEqual({ x: 5, y: 5, w: 90, h: 35 })
      expect(richText.content.blocks[0].spans[0]).toMatchObject({
        text: 'Edited native',
        marks: [{ type: 'bold' }, { type: 'color', value: '#ffffff' }]
      })
    }
  })

  it('syncs editor layout, text color, and layout image fields into native markers', () => {
    const original = migrateNativeDeckDocument([
      { id: 'editable', text: 'Editable', layout: 'text-only', textColor: '#ffffff' }
    ])
    const projected = withEditorSlideDefaults(projectNativeDeckForPresentation(original))
    const changed = syncEditorSlidesIntoDocument(
      projected.map((slide) => ({
        ...slide,
        layout: 'split-horizontal',
        textColor: '#123456',
        imagePath: '/graphic.png'
      })),
      original
    )
    expect(projectNativeDeckForPresentation(changed)[0]).toMatchObject({
      layout: 'split-horizontal',
      textColor: '#123456',
      imagePath: '/graphic.png'
    })

    const cleared = syncEditorSlidesIntoDocument(
      withEditorSlideDefaults(projectNativeDeckForPresentation(changed)).map((slide) => ({
        ...slide,
        imagePath: undefined
      })),
      changed
    )
    expect(projectNativeDeckForPresentation(cleared)[0].imagePath).toBeUndefined()
  })

  it('returns typed failures without throwing', () => {
    expect(parseNativeDeckDocument({ schemaVersion: 999 })).toEqual({
      ok: false,
      code: 'unsupported_version',
      message: expect.stringContaining('999')
    })
    expect(parseNativeDeckDocument({ slides: [null] })).toEqual({
      ok: false,
      code: 'malformed',
      message: expect.any(String)
    })
  })

  it('uses structured blocks and spans and legacy reference defaults', () => {
    const document = migrateNativeDeckDocument([{ id: 'a', text: 'Structured' }])
    const richText = document.slides[0].elements[0]

    expect(document.referenceWidth).toBe(DEFAULT_REFERENCE_WIDTH)
    expect(document.referenceHeight).toBe(DEFAULT_REFERENCE_HEIGHT)
    expect(richText.kind).toBe('richText')
    if (richText.kind === 'richText') {
      expect(richText.content).toEqual({
        blocks: [{ type: 'paragraph', spans: [{ text: 'Structured' }] }]
      })
      expect(richText.content).not.toHaveProperty('html')
      expect(richText.content).not.toHaveProperty('markdown')
    }
  })

  it('createStarterNativeDeckContent seeds a native envelope with free richText elements', () => {
    const doc = createStarterNativeDeckDocument({ title: 'Sunday Service', seed: 'test-seed' })
    expect(doc.schemaVersion).toBe(NATIVE_DECK_SCHEMA_VERSION)
    expect(doc.slides).toHaveLength(3)
    expect(doc.slides[0]!.elements[0]!.kind).toBe('richText')
    const first = doc.slides[0]!.elements[0]!
    expect(first.kind).toBe('richText')
    if (first.kind === 'richText') {
      expect(first.groupId).toBeUndefined()
      expect(first.content.blocks[0]!.spans[0]!.text).toContain('Sunday Service')
      expect(first.transform.w).toBeLessThan(100)
    }

    const raw = JSON.parse(createStarterNativeDeckContent({ title: 'A' })) as {
      type?: string
      loop?: boolean
    }
    expect(raw.type).toBe('native')
    expect(raw.loop).toBe(true)

    const parsed = parseNativeDeckDocument(raw)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.value.schemaVersion).toBe(NATIVE_DECK_SCHEMA_VERSION)
      expect(parsed.value.slides.length).toBeGreaterThan(0)
      expect(parsed.value).not.toHaveProperty('type')
      expect(parsed.value).not.toHaveProperty('loop')
    }
  })
})
