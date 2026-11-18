/**
 * @jest-environment jsdom
 */
import { render } from '@testing-library/react'
import { renderStyledText } from '../../src/renderer/src/utils/slideText'
import { SlideStageContent } from '../../src/renderer/src/components/workspace/SlideStageContent'
import { regionBoxStyle, regionFontSize } from '../../src/renderer/src/utils/slideStageStyles'
import { PRESENTATION_FULLSCREEN } from '../../src/shared/displayTemplates'

describe('renderStyledText', () => {
  it('strips bold markers into mark styling', () => {
    const nodes = renderStyledText('**FROM FAITH TO FAITH**')
    const { container } = render(<>{nodes}</>)
    expect(container.textContent).toContain('FROM FAITH TO FAITH')
    expect(container.querySelector('span')?.style.fontWeight).toBe('700')
  })

  it('parses markdown links as inert label text (never interactive anchors)', () => {
    const nodes = renderStyledText(
      '[Romans 1:17](https://bibleapi.example.org/Romans%201:17%20kjv)'
    )
    const { container } = render(<>{nodes}</>)
    expect(container.querySelector('a')).toBeNull()
    expect(container.textContent).toContain('Romans 1:17')
    expect(container.innerHTML).not.toContain('href')
  })
})

describe('SlideStageContent (CLN-08)', () => {
  it('uses identical cqw font sizing whether compact is true or false', () => {
    const bodyRegion = PRESENTATION_FULLSCREEN.regions.find((r) => r.role === 'body')!
    const fullSize = regionFontSize(bodyRegion, PRESENTATION_FULLSCREEN, false)
    const miniSize = regionFontSize(bodyRegion, PRESENTATION_FULLSCREEN, true)
    expect(fullSize).toContain('cqw')
    expect(miniSize).toBe(fullSize)

    const slide = { id: 's1', text: 'Amazing Grace', layout: 'text-only' as const }
    const { container: full } = render(<SlideStageContent slide={slide} compact={false} />)
    const { container: mini } = render(<SlideStageContent slide={slide} compact={true} />)
    expect(full.querySelector('[data-region-role="body"]')).not.toBeNull()
    expect(mini.querySelector('[data-region-role="body"]')).not.toBeNull()
  })

  it('clamps region boxes to template.safeArea insets', () => {
    const baseRegion = PRESENTATION_FULLSCREEN.regions.find((r) => r.role === 'body')!
    const fullBoxRegion = {
      ...baseRegion,
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      boxStyle: { ...baseRegion.boxStyle, padding: 0 }
    }
    const style = regionBoxStyle(fullBoxRegion, { top: 10, right: 10, bottom: 10, left: 10 })
    expect(style.left).toBe('10%')
    expect(style.top).toBe('10%')
    expect(style.width).toBe('80%')
    expect(style.height).toBe('80%')
  })
})
