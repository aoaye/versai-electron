import { isScriptureSlide } from '../../../src/shared/scriptureSlide'
import type { ProjectSlide } from '../../../src/shared/types'

describe('isScriptureSlide', () => {
  it('uses contentKind instead of slide id prefix', () => {
    const slide: ProjectSlide = {
      id: 'custom-id',
      text: 'John 3:16',
      contentKind: 'scripture'
    }
    expect(isScriptureSlide(slide)).toBe(true)
    expect(isScriptureSlide({ id: 'scripture-KJV-43-3-16', text: 'x' })).toBe(false)
  })
})
