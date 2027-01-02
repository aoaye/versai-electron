/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
import { createLegacyStageConfidenceProfile } from '../../src/shared/stageProfiles/presets'
import { SlideStageContent } from '../../src/renderer/src/components/workspace/SlideStageContent'

describe('Wave 3A live output safety (refinements 40 & 59)', () => {
  it('Stage Confidence preset includes a visible operator_message widget with hide-when-empty policy', () => {
    const profile = createLegacyStageConfidenceProfile()
    const messageWidget = profile.widgets.find((w) => w.type === 'operator_message')
    expect(messageWidget).toBeDefined()
    expect(messageWidget?.visible).not.toBe(false)
    expect(messageWidget?.emptyPolicy).toBe('hide')
    expect(messageWidget?.y).toBeGreaterThanOrEqual(86)
  })

  it('SlideStageContent wraps element-based slides in a uniform-aspect centered stage', () => {
    render(
      <SlideStageContent
        fontClass="font-sans"
        slide={{
          id: 'slide-1',
          text: '',
          layout: 'text-only',
          elements: [{ type: 'text', x: 10, y: 10, w: 80, h: 20, text: 'Centered Slide' }]
        }}
      />
    )
    const stage = screen.getByTestId('uniform-slide-stage')
    expect(stage.style.width).toContain('min(100cqw')
    expect(stage.style.height).toContain('min(100cqh')
    expect(stage.textContent).toContain('Centered Slide')
  })

  it('SlideStageContent falls back safely to 1920x1080 when template dimensions are invalid', () => {
    render(
      <SlideStageContent
        fontClass="font-sans"
        template={{
          id: 'bad-dims',
          name: 'Bad Dims',
          contentType: 'slides',
          referenceWidth: 0,
          referenceHeight: Number.NaN,
          background: { mode: 'black' },
          regions: []
        }}
        slide={{
          id: 'slide-2',
          text: '',
          layout: 'text-only',
          elements: [{ type: 'text', x: 10, y: 10, w: 80, h: 20, text: 'Safe Fallback' }]
        }}
      />
    )
    const stage = screen.getByTestId('uniform-slide-stage')
    expect(stage.style.width).not.toContain('Infinity')
    expect(stage.style.width).not.toContain('NaN')
    expect(stage.style.height).not.toContain('Infinity')
    expect(stage.style.height).not.toContain('NaN')
  })
})
