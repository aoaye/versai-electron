import {
  DEFAULT_OUTPUT_ASPECT_RATIO,
  fitAspectBox,
  isOutputAspectRatioPreset,
  normalizeOutputAspectRatio,
  parseOutputAspectRatio,
  resolveOutputAspectRatio
} from '../../src/shared/outputAspectRatio'

describe('outputAspectRatio (UI-23)', () => {
  it('parses standard presets cleanly', () => {
    expect(isOutputAspectRatioPreset('16:9')).toBe(true)
    expect(isOutputAspectRatioPreset('16:10')).toBe(true)
    expect(isOutputAspectRatioPreset('4:3')).toBe(true)
    expect(isOutputAspectRatioPreset('21:9')).toBe(false)

    expect(parseOutputAspectRatio('16:9')).toEqual({
      width: 16,
      height: 9,
      ratio: 16 / 9,
      canonical: '16:9',
      cssAspectRatio: '16 / 9'
    })
    expect(parseOutputAspectRatio('4:3')?.cssAspectRatio).toBe('4 / 3')
  })

  it('parses custom landscape, ultrawide, portrait, and decimal ratios', () => {
    expect(parseOutputAspectRatio(' 32 : 9 ')?.canonical).toBe('32:9')
    expect(parseOutputAspectRatio('9:16')?.ratio).toBeCloseTo(9 / 16)
    expect(parseOutputAspectRatio('2.35:1')?.cssAspectRatio).toBe('2.35 / 1')
    expect(parseOutputAspectRatio('3840:1080')?.canonical).toBe('3840:1080')
  })

  it('rejects zero, negative, non-numeric, empty, and extreme ratios', () => {
    expect(parseOutputAspectRatio('0:0')).toBeNull()
    expect(parseOutputAspectRatio('16:0')).toBeNull()
    expect(parseOutputAspectRatio('-16:9')).toBeNull()
    expect(parseOutputAspectRatio('999:1')).toBeNull()
    expect(parseOutputAspectRatio('1:100')).toBeNull()
    expect(parseOutputAspectRatio('16:')).toBeNull()
    expect(parseOutputAspectRatio(':9')).toBeNull()
    expect(parseOutputAspectRatio('wide')).toBeNull()
    expect(parseOutputAspectRatio('')).toBeNull()
    expect(parseOutputAspectRatio(null)).toBeNull()
    expect(parseOutputAspectRatio(undefined)).toBeNull()
  })

  it('normalizes invalid or missing values back to 16:9', () => {
    expect(normalizeOutputAspectRatio('999:1')).toBe(DEFAULT_OUTPUT_ASPECT_RATIO)
    expect(normalizeOutputAspectRatio(undefined)).toBe('16:9')
    expect(normalizeOutputAspectRatio(' 16 : 10 ')).toBe('16:10')
    expect(resolveOutputAspectRatio('bad').cssAspectRatio).toBe('16 / 9')
  })

  it('rounds to two decimal places before checking bounds so canonical values are idempotent', () => {
    const roundedMax = parseOutputAspectRatio('6.004:1')
    expect(roundedMax).not.toBeNull()
    expect(roundedMax?.canonical).toBe('6:1')
    expect(parseOutputAspectRatio(roundedMax!.canonical)).toEqual(roundedMax)

    const dec = parseOutputAspectRatio('1.004:1.004')
    expect(dec?.canonical).toBe('1:1')
    expect(parseOutputAspectRatio(dec!.canonical)).toEqual(dec)

    expect(parseOutputAspectRatio('1.004:4.02')).toBeNull()
    expect(parseOutputAspectRatio('1:4.004')?.canonical).toBe('1:4')
    expect(parseOutputAspectRatio('1:4.006')).toBeNull()
    expect(parseOutputAspectRatio('0.994:1')).toBeNull()
  })

  it('fits box dimensions proportionally inside maxWidth x maxHeight via fitAspectBox', () => {
    expect(fitAspectBox({ maxWidth: 448, maxHeight: 200, ratio: 16 / 9 })).toEqual({
      width: 356,
      height: 200
    })
    expect(fitAspectBox({ maxWidth: 448, maxHeight: 200, ratio: 16 / 10 })).toEqual({
      width: 320,
      height: 200
    })
    expect(fitAspectBox({ maxWidth: 448, maxHeight: 200, ratio: 4 / 3 })).toEqual({
      width: 267,
      height: 200
    })
    expect(fitAspectBox({ maxWidth: 448, maxHeight: 200, ratio: 1 })).toEqual({
      width: 200,
      height: 200
    })
    expect(fitAspectBox({ maxWidth: 448, maxHeight: 200, ratio: 9 / 16 })).toEqual({
      width: 113,
      height: 200
    })
    expect(fitAspectBox({ maxWidth: 448, maxHeight: 200, ratio: 32 / 9 })).toEqual({
      width: 448,
      height: 126
    })
    expect(fitAspectBox({ maxWidth: 0, maxHeight: -10, ratio: Number.NaN })).toEqual({
      width: 1,
      height: 1
    })
  })
})
