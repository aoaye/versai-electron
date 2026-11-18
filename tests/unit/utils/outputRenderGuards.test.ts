import {
  getSlideStageContentProps,
  hasSlideVisualContent,
  shouldRenderSlideContent
} from '../../../src/renderer/src/utils/outputRenderGuards'

describe('outputRenderGuards', () => {
  it('detects slide visual content from text or slide fields', () => {
    expect(hasSlideVisualContent('Hello')).toBe(true)
    expect(hasSlideVisualContent('', { id: 's1', text: 'Slide', layout: 'text-only' })).toBe(true)
    expect(hasSlideVisualContent('', { id: 's1', text: '', layout: 'text-only' })).toBe(false)
  })

  it('suppresses slide content for clear, blackout, and logo-only modes', () => {
    expect(
      shouldRenderSlideContent({
        isBlackout: false,
        isLogoOnly: false,
        isClear: true,
        liveOutputText: 'Hello'
      })
    ).toBe(false)
    expect(
      shouldRenderSlideContent({
        isBlackout: true,
        isLogoOnly: false,
        isClear: false,
        liveOutputText: 'Hello'
      })
    ).toBe(false)
    expect(
      shouldRenderSlideContent({
        isBlackout: false,
        isLogoOnly: true,
        isClear: false,
        liveOutputText: 'Hello'
      })
    ).toBe(false)
  })

  it('builds consistent SlideStageContent props from payloads', () => {
    const props = getSlideStageContentProps({
      activeLiveSlide: { id: 's1', text: 'Welcome', layout: 'text-only' },
      defaultPresentationFont: 'sans',
      translationDisplay: 'both'
    })
    expect(props.text).toBeUndefined()
    expect(props.slide?.text).toBe('Welcome')
    expect(props.fontClass).toContain('font-')
    expect(props.translationDisplay).toBe('both')
  })
})
