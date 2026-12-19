/** @jest-environment jsdom */
import { DEFAULT_APPEARANCE, normalizeAppearance } from '../../src/shared/operatorAppearance'
import { applyOperatorTheme } from '../../src/renderer/src/operatorTheme'

it('recovers individual settings after loading an old or malformed profile', () => {
  expect(normalizeAppearance()).toEqual(DEFAULT_APPEARANCE)
  expect(
    normalizeAppearance(
      JSON.parse('{"dark":"unknown","light":"ivory","reduceMotion":"false","density":0}')
    )
  ).toEqual({ ...DEFAULT_APPEARANCE, light: 'ivory' })
})
it('uses distinct system palettes without dropping the operator choices', () => {
  const appearance = {
    ...DEFAULT_APPEARANCE,
    light: 'ivory',
    dark: 'midnight',
    labels: 'icons',
    reduceMotion: true
  } as const
  for (const dark of [true, false, true]) {
    applyOperatorTheme({ appearance, mode: 'system' }, dark)
    const root = document.documentElement
    expect(root.classList.contains('dark')).toBe(dark)
    expect(root.dataset).toMatchObject({
      palette: dark ? 'midnight' : 'ivory',
      labels: 'icons',
      motion: 'reduced'
    })
  }
})
