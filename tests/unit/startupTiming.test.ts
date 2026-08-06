import {
  createStartupTiming,
  isSignalReadyBeforeLastProject,
  type StartupMark
} from '../../src/renderer/src/boot/startupTiming'

describe('VRS-067 startup timing', () => {
  it('records marks relative to a shared boot origin', () => {
    let now = 1000
    const timing = createStartupTiming(() => now)

    now = 1500
    expect(timing.mark('signal_ready_ms')).toBe(500)

    now = 1800
    expect(timing.mark('operator_ready_ms')).toBe(800)

    now = 3200
    expect(timing.mark('last_project_ms')).toBe(2200)

    expect(timing.get('signal_ready_ms')).toBe(500)
    expect(timing.get('operator_ready_ms')).toBe(800)
    expect(timing.marks.last_project_ms).toBe(2200)
  })

  it('requires signalReady before last-project in the mark order', () => {
    const ok: StartupMark[] = ['signal_ready_ms', 'operator_ready_ms', 'last_project_ms']
    expect(isSignalReadyBeforeLastProject(ok)).toBe(true)

    const blocked: StartupMark[] = ['last_project_ms', 'signal_ready_ms']
    expect(isSignalReadyBeforeLastProject(blocked)).toBe(false)

    expect(isSignalReadyBeforeLastProject(['signal_ready_ms'])).toBe(true)
    expect(isSignalReadyBeforeLastProject(['operator_ready_ms'])).toBe(false)
  })

  it('models App boot: early signalReady is independent of project open', async () => {
    let now = 0
    const timing = createStartupTiming(() => now)
    const order: StartupMark[] = []

    // ~500ms post-mount signalReady (splash dismiss) — does not await project.open
    now = 500
    order.push('signal_ready_ms')
    timing.mark('signal_ready_ms')

    // settings load → operator-ready (shell interactive)
    now = 700
    order.push('operator_ready_ms')
    timing.mark('operator_ready_ms')

    // last-project open may still be in flight / finish later
    await Promise.resolve()
    now = 2500
    order.push('last_project_ms')
    timing.mark('last_project_ms')

    expect(isSignalReadyBeforeLastProject(order)).toBe(true)
    expect(timing.get('signal_ready_ms')).toBeLessThan(timing.get('last_project_ms')!)
    expect(timing.get('operator_ready_ms')).toBeLessThan(timing.get('last_project_ms')!)
  })
})
