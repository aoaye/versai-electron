import { resolveTransitionDurationSec } from '../../../src/renderer/src/utils/transitionDuration'

describe('resolveTransitionDurationSec', () => {
  it('converts millisecond fade durations to seconds', () => {
    expect(
      resolveTransitionDurationSec({ transition: 'fade', transitionDuration: 300 }, 'fade', 300)
    ).toBe(0.3)
    expect(
      resolveTransitionDurationSec({ transition: 'fade', transitionDuration: 3000 }, 'fade', 300)
    ).toBe(3)
    expect(
      resolveTransitionDurationSec({ transition: 'fade', transitionDuration: 100 }, 'fade', 300)
    ).toBe(0.1)
  })

  it('falls back to defaultTransitionDuration when the slide omits it', () => {
    expect(resolveTransitionDurationSec({ transition: 'fade' }, 'fade', 500)).toBe(0.5)
  })

  it('returns 0 for cut regardless of duration', () => {
    expect(
      resolveTransitionDurationSec({ transition: 'cut', transitionDuration: 2000 }, 'fade', 300)
    ).toBe(0)
  })

  it('treats values <= 10 as already-seconds', () => {
    expect(
      resolveTransitionDurationSec({ transition: 'fade', transitionDuration: 1.5 }, 'fade', 300)
    ).toBe(1.5)
  })

  it('does not clamp negatives (values <= 10 are used as seconds as-is)', () => {
    expect(
      resolveTransitionDurationSec({ transition: 'fade', transitionDuration: -100 }, 'fade', 300)
    ).toBe(-100)
  })

  it('uses defaultTransition when the slide has no transition, including dissolve', () => {
    expect(resolveTransitionDurationSec({ transitionDuration: 400 }, 'dissolve', 300)).toBe(0.4)
    expect(resolveTransitionDurationSec({ transitionDuration: 400 }, 'cut', 300)).toBe(0)
  })
})
