import {
  appendHotwordCorrection,
  replaceWordInText
} from '../../../src/shared/serviceReview/wordCorrection'

describe('VRS-423 wordCorrection helpers', () => {
  it('replaces whole words while preserving case and ignoring substrings', () => {
    const res = replaceWordInText(
      'Hezron met hezron and HEZRON in hezronville.',
      'hezron',
      'esther'
    )
    expect(res.replacements).toBe(3)
    expect(res.nextText).toBe('Esther met esther and ESTHER in hezronville.')
  })

  it('merges spelling corrections into customHotwords without duplicating canonicals or aliases', () => {
    const first = appendHotwordCorrection('', 'oyakilome', 'Oyakhilome')
    expect(first).toContain('Oyakhilome = oyakilome')
    const second = appendHotwordCorrection(first, 'oyakhilom', 'Oyakhilome')
    expect(second).toContain('oyakilome')
    expect(second).toContain('oyakhilom')
    const third = appendHotwordCorrection(second, 'oyakilome', 'Oyakhilome')
    expect(third.match(/oyakilome/gi)).toHaveLength(1)
  })
})
