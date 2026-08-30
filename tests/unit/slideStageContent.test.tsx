/**
 * @jest-environment jsdom
 */
import { render } from '@testing-library/react'
import { renderStyledText } from '../../src/renderer/src/utils/slideText'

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
