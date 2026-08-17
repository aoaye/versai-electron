/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
import { SlideStageContent } from '../../../src/renderer/src/components/workspace/SlideStageContent'

describe('SlideStageContent', () => {
  it('renders scripture lower-third with reference and body split', () => {
    render(
      <SlideStageContent
        text={'John 3:16\n\nFor God so loved the world'}
        isScripture
        scriptureLayout="lower-third"
        fontClass="font-sans"
      />
    )
    expect(screen.getByText('John 3:16')).toBeTruthy()
    expect(screen.getByText('For God so loved the world')).toBeTruthy()
  })

  it('uses profile lower-third layout for non-scripture slides', () => {
    render(
      <SlideStageContent
        slide={{ id: 's1', text: 'Announcements', layout: 'text-only' }}
        fontClass="font-sans"
        profileLayout="lower-third"
      />
    )
    expect(screen.getByText('Announcements')).toBeTruthy()
  })

  it('renders compact text-only fallback when only text is provided', () => {
    const { container } = render(
      <SlideStageContent text="Compact line" fontClass="font-sans" compact />
    )
    expect(container.textContent).toContain('Compact line')
    expect(container.querySelector('.text-\\[10px\\]')).toBeTruthy()
  })
})
