/**
 * @jest-environment jsdom
 */
import { render } from '@testing-library/react'
import { SlideStageContent } from '../../../src/renderer/src/components/workspace/SlideStageContent'
import type { ProjectSlide, ScriptureSlideContent } from '../../../src/shared/types'

const dualContent: ScriptureSlideContent = {
  arrangement: 'stacked',
  primary: { label: 'KJV', reference: 'John 3:16', text: 'For God so loved the world' },
  secondary: { label: 'NIV', reference: 'John 3:16', text: 'For God so loved the world (NIV)' }
}

function scriptureSlide(content: ScriptureSlideContent, text = 'legacy'): ProjectSlide {
  return {
    id: 'slide-1',
    text,
    contentKind: 'scripture',
    scripture: content
  }
}

describe('SlideStageContent dual-translation arrangements', () => {
  it('renders stacked primary and secondary blocks when translationDisplay is both', () => {
    const { getByTestId, getByText } = render(
      <SlideStageContent
        slide={scriptureSlide({ ...dualContent, arrangement: 'stacked' })}
        isScripture
        translationDisplay="both"
        fontClass="font-sans"
      />
    )
    expect(getByTestId('scripture-stacked')).toBeTruthy()
    expect(getByText('For God so loved the world')).toBeTruthy()
    expect(getByText('For God so loved the world (NIV)')).toBeTruthy()
  })

  it('renders side-by-side columns within one slide', () => {
    const { getByTestId } = render(
      <SlideStageContent
        slide={scriptureSlide({ ...dualContent, arrangement: 'side-by-side' })}
        isScripture
        translationDisplay="both"
        fontClass="font-sans"
      />
    )
    expect(getByTestId('scripture-side-by-side')).toBeTruthy()
  })

  it('renders reference view with a combined citation and primary text only', () => {
    const { container } = render(
      <SlideStageContent
        slide={scriptureSlide({ ...dualContent, arrangement: 'reference-view' })}
        isScripture
        translationDisplay="both"
        fontClass="font-sans"
      />
    )
    const text = container.textContent ?? ''
    expect(text).toContain('John 3:16 (KJV / NIV)')
    expect(text).toContain('For God so loved the world')
    expect(text).not.toContain('For God so loved the world (NIV)')
  })

  it('keeps legacy text rendering when no structured scripture payload exists', () => {
    const { getByText } = render(
      <SlideStageContent
        slide={{ id: 'slide-1', text: 'John 3:16 (KJV)\n\ntext 16', contentKind: 'scripture' }}
        isScripture
        fontClass="font-sans"
      />
    )
    expect(getByText(/text 16/)).toBeTruthy()
  })
})
