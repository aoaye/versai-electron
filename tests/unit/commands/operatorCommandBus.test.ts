import { createOperatorCommandBus } from '../../../src/renderer/src/commands/operatorCommandBus'
import { successFromDomainAction } from '../../../src/shared/productionControl/results'

describe('OperatorCommandBus', () => {
  it('registers, dispatches, and unsubscribes handlers', async () => {
    const bus = createOperatorCommandBus()
    const fn = jest.fn()
    const unsub = bus.registerHandler('live.next', fn)
    expect(bus.hasHandler('live.next')).toBe(true)

    const res = await bus.dispatch({ commandId: 'live.next', source: 'keyboard' })
    expect(res.ok).toBe(true)
    expect(fn).toHaveBeenCalledTimes(1)

    unsub()
    expect(bus.hasHandler('live.next')).toBe(false)
    const afterUnsub = await bus.dispatch({ commandId: 'live.next', source: 'keyboard' })
    expect(afterUnsub.ok).toBe(false)
    if (!afterUnsub.ok) {
      expect(afterUnsub.code).toBe('command_not_wired')
    }
  })

  it('supports registerHandlers, clear, and ProductionCommandResult pass-through', async () => {
    const bus = createOperatorCommandBus()
    const customResult = successFromDomainAction({
      commandId: 'live.clear',
      correlationId: 'custom-corr',
      idempotencyKey: null,
      domainAction: 'clear',
      detail: 'custom_passthrough',
      completedAtMs: 1234
    })
    bus.registerHandlers({
      'live.clear': () => customResult,
      'app.undo': jest.fn()
    })
    expect(bus.hasHandler('live.clear')).toBe(true)
    expect(bus.hasHandler('app.undo')).toBe(true)

    const res = await bus.dispatch({ commandId: 'live.clear', source: 'ui' })
    expect(res).toEqual(customResult)

    bus.clear()
    expect(bus.hasHandler('live.clear')).toBe(false)
    expect(bus.hasHandler('app.undo')).toBe(false)
  })

  it('isolates handler exceptions as internal_error failures', async () => {
    const bus = createOperatorCommandBus()
    bus.registerHandler('live.take', () => {
      throw new Error('boom')
    })
    const res = await bus.dispatch({ commandId: 'live.take', source: 'menu' })
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('internal_error')
      expect(res.message).toContain('boom')
    }
  })
})
