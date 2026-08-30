import {
  getPresentationFontClass,
  presentationFontFacesToLoad,
  resolvePresentationFontFamilyCss
} from '../../../src/renderer/src/utils/outputBranding'

describe('presentation font CSS resolution (VRS-120)', () => {
  it('maps outfit/playfair to the same families as theme.css classes', () => {
    expect(resolvePresentationFontFamilyCss('outfit')).toContain('Outfit')
    expect(resolvePresentationFontFamilyCss('playfair')).toContain('Playfair Display')
    expect(getPresentationFontClass('outfit')).toBe('font-outfit')
    expect(getPresentationFontClass('playfair')).toBe('font-playfair')
  })

  it('uses the compositor default sans stack when font is omitted', () => {
    expect(resolvePresentationFontFamilyCss(undefined)).toContain('ui-sans-serif')
    expect(resolvePresentationFontFamilyCss(null)).toContain('ui-sans-serif')
    expect(resolvePresentationFontFamilyCss('sans')).toContain('ui-sans-serif')
  })

  it('requires web-font face loads for outfit/playfair only', () => {
    expect(presentationFontFacesToLoad('outfit')).toEqual(['Outfit'])
    expect(presentationFontFacesToLoad('playfair')).toEqual(['Playfair Display'])
    expect(presentationFontFacesToLoad('sans')).toEqual([])
    expect(presentationFontFacesToLoad(undefined)).toEqual([])
  })

  it('passes through raw CSS family strings', () => {
    expect(resolvePresentationFontFamilyCss('Custom Display')).toBe('Custom Display')
  })
})
