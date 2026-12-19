/**
 * @jest-environment jsdom
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { render, screen } from '@testing-library/react'
import { SlideStageContent } from '../../../src/renderer/src/components/workspace/SlideStageContent'
import { regionFontSize } from '../../../src/renderer/src/utils/slideStageStyles'
import {
  BUILTIN_TEMPLATE_IDS,
  SCRIPTURE_LOWER_THIRD,
  PRESENTATION_FULLSCREEN,
  LOWER_THIRD,
  cloneBuiltinDisplayTemplate,
  regionContentBox,
  preferredSizeToCqw
} from '../../../src/shared/displayTemplates'
import type { DisplayTemplate } from '../../../src/shared/displayTemplates'

describe('SlideStageContent', () => {
  it('renders scripture reference and body from template regions without \\n\\n parsing', () => {
    render(
      <SlideStageContent
        slide={{
          id: 's1',
          text: 'unused',
          contentKind: 'scripture',
          scripture: {
            arrangement: 'stacked',
            primary: {
              label: 'KJV',
              reference: 'John 3:16',
              text: 'For God so loved the world'
            }
          }
        }}
        isScripture
        template={SCRIPTURE_LOWER_THIRD}
        fontClass="font-sans"
      />
    )
    expect(screen.getByText('John 3:16 (KJV)')).toBeTruthy()
    expect(screen.getByText('For God so loved the world')).toBeTruthy()
    expect(document.querySelector('[data-region-role="reference"]')).toBeTruthy()
    expect(document.querySelector('[data-region-role="body"]')).toBeTruthy()
  })

  it('splits legacy scripture text into reference and body when scripture payload is absent', () => {
    render(
      <SlideStageContent
        slide={{
          id: 's1',
          text: 'John 3:16 (KJV)\n\nFor God so loved the world',
          contentKind: 'scripture'
        }}
        isScripture
        template={SCRIPTURE_LOWER_THIRD}
        fontClass="font-sans"
      />
    )
    const reference = document.querySelector('[data-region-role="reference"]')
    const body = document.querySelector('[data-region-role="body"]')
    expect(reference?.textContent).toBe('John 3:16 (KJV)')
    expect(body?.textContent).toContain('For God so loved the world')
    expect(body?.textContent).not.toContain('John 3:16 (KJV)')
  })

  it('uses lower-third template geometry for non-scripture slides', () => {
    render(
      <SlideStageContent
        slide={{ id: 's1', text: 'Announcements' }}
        template={LOWER_THIRD}
        fontClass="font-sans"
      />
    )
    expect(screen.getByText('Announcements')).toBeTruthy()
    const body = document.querySelector('[data-region-role="body"]') as HTMLElement
    expect(body.style.top).toBe(`${regionContentBox(LOWER_THIRD.regions[0]!).top}%`)
  })

  it('renders compact text via template preferred size', () => {
    const { container } = render(
      <SlideStageContent
        text="Compact line"
        template={PRESENTATION_FULLSCREEN}
        fontClass="font-sans"
        compact
      />
    )
    expect(container.textContent).toContain('Compact line')
    const body = container.querySelector('[data-region-role="body"]') as HTMLElement
    expect(body).toBeTruthy()
    const bodyRegion = PRESENTATION_FULLSCREEN.regions.find((r) => r.role === 'body')!
    expect(regionFontSize(bodyRegion, PRESENTATION_FULLSCREEN, true)).toBe(
      regionFontSize(bodyRegion, PRESENTATION_FULLSCREEN, false)
    )
  })

  it('changing body padding moves text; same relative geometry at two frame sizes', () => {
    const base = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.presentationFullscreen)!
    const padded = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.presentationFullscreen)!
    const body = padded.regions.find((r) => r.role === 'body')!
    body.padding = { top: 20, right: 20, bottom: 20, left: 20 }

    const a = render(
      <div style={{ width: 1280, height: 720, position: 'relative' }}>
        <SlideStageContent text="Pad me" template={base} fontClass="font-sans" />
      </div>
    )
    const b = render(
      <div style={{ width: 1280, height: 720, position: 'relative' }}>
        <SlideStageContent text="Pad me" template={padded} fontClass="font-sans" />
      </div>
    )
    const baseBody = a.container.querySelector('[data-region-role="body"]') as HTMLElement
    const padBody = b.container.querySelector('[data-region-role="body"]') as HTMLElement
    expect(baseBody.style.left).not.toBe(padBody.style.left)
    expect(padBody.style.left).toBe(`${regionContentBox(body).left}%`)

    const wide = render(
      <div style={{ width: 3840, height: 2160, position: 'relative' }}>
        <SlideStageContent text="Pad me" template={padded} fontClass="font-sans" />
      </div>
    )
    const wideBody = wide.container.querySelector('[data-region-role="body"]') as HTMLElement
    expect(wideBody.style.left).toBe(padBody.style.left)
    expect(wideBody.style.top).toBe(padBody.style.top)
    expect(wideBody.style.width).toBe(padBody.style.width)
    expect(wideBody.style.height).toBe(padBody.style.height)
  })

  it('hidden regions emit no output', () => {
    const template: DisplayTemplate = JSON.parse(JSON.stringify(PRESENTATION_FULLSCREEN))
    const title = template.regions.find((r) => r.role === 'title')!
    title.visible = true
    title.visible = false
    const caption = template.regions.find((r) => r.role === 'caption')!
    caption.visible = false

    render(<SlideStageContent text="Only body" template={template} fontClass="font-sans" />)
    expect(document.querySelector('[data-region-role="title"]')).toBeNull()
    expect(document.querySelector('[data-region-role="caption"]')).toBeNull()
    expect(document.querySelector('[data-region-role="body"]')).toBeTruthy()
  })

  it('constructing a custom template changes rendered styles vs default', () => {
    const custom = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.presentationFullscreen)!
    custom.id = 'custom-ac'
    custom.formatVersion = 1
    custom.aspectPolicy = 'letterbox'
    custom.safeArea = { top: 2, right: 2, bottom: 2, left: 2 }
    custom.background = { mode: 'black' }
    custom.splitRules = { maxLines: 4 }
    const body = custom.regions.find((r) => r.role === 'body')!
    body.horizontalAlign = 'end'
    body.verticalAlign = 'start'
    body.preferredSizePt = 90
    body.minSizePt = 18
    body.fitPriority = 'preserve-font'
    body.sizeMode = 'auto-fit'
    body.textStyle = {
      color: '#ff00aa',
      bold: true,
      italic: true,
      underline: true,
      outline: { color: '#000', width: 1 },
      shadow: { color: '#000', blur: 2, offsetX: 1, offsetY: 1 },
      highlight: '#222'
    }
    body.boxStyle = {
      backgroundColor: '#111',
      borderColor: '#fff',
      borderWidth: 2,
      borderRadius: 8,
      opacity: 0.9
    }
    body.padding = { top: 10, right: 12, bottom: 10, left: 12 }

    const def = render(
      <SlideStageContent text="Styled" template={PRESENTATION_FULLSCREEN} fontClass="font-sans" />
    )
    const cust = render(<SlideStageContent text="Styled" template={custom} fontClass="font-sans" />)
    const d = def.container.querySelector('[data-region-role="body"]') as HTMLElement
    const c = cust.container.querySelector('[data-region-role="body"]') as HTMLElement
    expect(c.style.color).toBe('rgb(255, 0, 170)')
    expect(c.style.left).not.toBe(d.style.left)
    expect(c.style.justifyContent).toBe('flex-start')
    expect(c.style.alignItems).toBe('flex-end')
    expect(c.style.backgroundColor).toBe('rgb(17, 17, 17)')
    expect(c.style.fontStyle).toBe('italic')
    expect(c.style.textDecoration).toContain('underline')
    expect(c.style.webkitTextStroke).toBe('1px #000')
    expect(c.style.textShadow).toBe('1px 1px 2px #000')
    expect(c.style.backgroundColor).toBe('rgb(17, 17, 17)')
    const highlightEl = c.querySelector('div') as HTMLElement
    expect(highlightEl.style.backgroundColor).toBe('rgb(34, 34, 34)')
  })

  it('emits visible title, section, and caption from structured roleContent without \\n\\n', () => {
    const template = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.presentationFullscreen)!
    for (const role of ['title', 'section', 'caption'] as const) {
      const region = template.regions.find((r) => r.role === role)!
      region.visible = true
    }
    render(
      <SlideStageContent
        slide={{
          id: 'roles',
          text: 'Body copy only',
          roleContent: {
            title: 'Service Title',
            section: 'Verse 1',
            caption: 'Caption line',
            body: 'Body copy only'
          }
        }}
        template={template}
        fontClass="font-sans"
      />
    )
    expect(screen.getByText('Service Title')).toBeTruthy()
    expect(screen.getByText('Verse 1')).toBeTruthy()
    expect(screen.getByText('Caption line')).toBeTruthy()
    expect(document.querySelector('[data-region-role="title"]')).toBeTruthy()
    expect(document.querySelector('[data-region-role="section"]')).toBeTruthy()
    expect(document.querySelector('[data-region-role="caption"]')).toBeTruthy()
  })

  it('maps authored lower-third slides to lower-third geometry and keeps imagePath', () => {
    render(
      <SlideStageContent
        slide={{
          id: 'lt',
          text: 'Lower banner',
          layout: 'lower-third',
          imagePath: '/tmp/bg.png'
        }}
        template={LOWER_THIRD}
        fontClass="font-sans"
      />
    )
    expect(screen.getByText('Lower banner')).toBeTruthy()
    const body = document.querySelector('[data-region-role="body"]') as HTMLElement
    expect(body.style.top).toBe(`${regionContentBox(LOWER_THIRD.regions[0]!).top}%`)
    const img = document.querySelector('[data-lower-third-image]') as HTMLElement
    expect(img).toBeTruthy()
    expect(img.style.backgroundImage).toContain('bg.png')
  })

  it('applies resolvedFontScale to auto-fit region size and mixed rich-text spans', () => {
    const template = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.presentationFullscreen)!
    const body = template.regions.find((r) => r.role === 'body')!
    body.sizeMode = 'auto-fit'
    body.preferredSizePt = 48
    body.minSizePt = 12

    // Compact uses cqw parity (jsdom drops cqw), verify regionFontSize × resolvedFontScale directly.
    const compact = render(
      <SlideStageContent
        slide={{ id: 'fit-compact', text: 'Plain', resolvedFontScale: 0.75 }}
        template={template}
        fontClass="font-sans"
        compact
      />
    )
    const compactBody = compact.container.querySelector('[data-region-role="body"]') as HTMLElement
    expect(compactBody).toBeTruthy()
    expect(regionFontSize(body, template, true, 0.75)).toBe(
      regionFontSize(body, template, false, 0.75)
    )
    expect(regionFontSize(body, template, true, 0.75)).toMatch(/cqw$/)

    // JSDOM drops container units from CSSStyleDeclaration. Assert the emitted CSS.
    const scaled = renderToStaticMarkup(
      <SlideStageContent
        slide={{
          id: 'fit',
          text: 'Big small',
          resolvedFontScale: 0.75,
          richText: {
            blocks: [
              {
                type: 'paragraph',
                spans: [
                  { text: 'Big ', marks: [{ type: 'fontSize', value: 48 }] },
                  { text: 'small', marks: [{ type: 'fontSize', value: 24 }] }
                ]
              }
            ]
          }
        }}
        template={template}
        fontClass="font-sans"
      />
    )

    expect(scaled).toContain(`font-size:${preferredSizeToCqw(36, template.referenceWidth)}cqw`)
    expect(scaled).toContain(`font-size:${preferredSizeToCqw(18, template.referenceWidth)}cqw`)

    // Preferred-size cqw path: design pt × scale / referenceWidth (same formula as compositor).
    expect(preferredSizeToCqw(48 * 0.75, template.referenceWidth)).toBeCloseTo(
      preferredSizeToCqw(36, template.referenceWidth),
      5
    )
  })
})
