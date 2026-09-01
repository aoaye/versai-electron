import {
  DEFAULT_STAGE_COUNTDOWN,
  applyStageCountdownCommand,
  computeCountdownDisplay
} from '../../src/shared/stageTimers'

describe('stage countdown', () => {
  it('counts down from service start', () => {
    const started = applyStageCountdownCommand(
      DEFAULT_STAGE_COUNTDOWN,
      { type: 'start', durationSec: 60 },
      0
    )
    const at30 = computeCountdownDisplay(started, 30_000)
    expect(at30.isActive).toBe(true)
    expect(at30.secondsLeft).toBe(30)
  })

  it('overruns upward when policy is count_up', () => {
    const started = applyStageCountdownCommand(
      { ...DEFAULT_STAGE_COUNTDOWN, overrunPolicy: 'count_up' },
      { type: 'start', durationSec: 10 },
      0
    )
    const overrun = computeCountdownDisplay(started, 15_000)
    expect(overrun.isActive).toBe(true)
    expect(overrun.secondsLeft).toBe(-5)
  })

  it('pause captures remaining seconds', () => {
    const running = applyStageCountdownCommand(
      DEFAULT_STAGE_COUNTDOWN,
      { type: 'start', durationSec: 120 },
      0
    )
    const paused = applyStageCountdownCommand(running, { type: 'pause' }, 30_000)
    expect(paused.state).toBe('paused')
    expect(paused.pausedRemainingSec).toBe(90)
  })
})
