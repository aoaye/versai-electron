import {
  getPresentationFontClass,
  resolveOutputLogoSrc
} from '../../src/renderer/src/utils/outputBranding'
import { toLocalFileUrl } from '../../src/shared/utils'

describe('getPresentationFontClass', () => {
  it('maps known fonts to Tailwind classes', () => {
    expect(getPresentationFontClass('serif')).toBe('font-serif')
    expect(getPresentationFontClass('mono')).toBe('font-mono')
    expect(getPresentationFontClass('outfit')).toBe('font-outfit')
    expect(getPresentationFontClass('playfair')).toBe('font-playfair')
    expect(getPresentationFontClass('sans')).toBe('font-sans')
  })

  it('falls back to sans for empty or unknown values', () => {
    expect(getPresentationFontClass(undefined)).toBe('font-sans')
    expect(getPresentationFontClass(null)).toBe('font-sans')
    expect(getPresentationFontClass('')).toBe('font-sans')
    expect(getPresentationFontClass('comic-sans')).toBe('font-sans')
  })
})

describe('resolveOutputLogoSrc', () => {
  it('uses the VersAI bundled asset when no church logo is set', () => {
    expect(resolveOutputLogoSrc(undefined)).toBeTruthy()
    expect(resolveOutputLogoSrc('')).toBe(resolveOutputLogoSrc(undefined))
    expect(resolveOutputLogoSrc('   ')).toBe(resolveOutputLogoSrc(undefined))
  })

  it('uses local-file URL for a church logo path', () => {
    const path = 'C:\\Church\\branding\\logo.png'
    expect(resolveOutputLogoSrc(path)).toBe(toLocalFileUrl(path))
  })
})
