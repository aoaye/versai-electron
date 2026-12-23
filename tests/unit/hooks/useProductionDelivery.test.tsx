import { defaultNotice } from '../../../src/shared/production'
const draft = { ...defaultNotice, text: 'Hello' }
import { act, renderHook } from '@testing-library/react'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { useProductionDelivery } from '../../../src/renderer/src/hooks/useProductionDelivery'

describe('public layer interruption', () => {
  const original = window.api
  const begin = jest.fn(),
    end = jest.fn(),
    send = jest.fn(),
    warn = jest.fn()
  const video = { current: null }
  const useTestDelivery = (): ReturnType<typeof useProductionDelivery> =>
    useProductionDelivery('Audience', video, true, warn)
  beforeEach(() => {
    jest.clearAllMocks()
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: { production: { begin, end, send } }
    })
    begin.mockResolvedValue('id')
    send.mockResolvedValue(true)
    end.mockResolvedValue(true)
    useOutputStore.setState({ outputMode: 'live', isFrozen: false })
  })
  afterEach(() => {
    Object.defineProperty(window, 'api', { configurable: true, value: original })
  })
  it.each(['blackout', 'clear', 'logo', 'freeze'] as const)(
    'never resumes after rapid %s during acquisition',
    async (mode) => {
      let resolve!: (id: string) => void
      begin.mockReturnValueOnce(
        new Promise<string>((done) => {
          resolve = done
        })
      )
      const { result } = renderHook(useTestDelivery)
      act(() => result.current.startLayer('notice', draft))
      expect(result.current.accepted).toBe(false)
      await act(async () => {
        useOutputStore.setState(mode === 'freeze' ? { isFrozen: true } : { outputMode: mode })
        useOutputStore.setState({ outputMode: 'live', isFrozen: false })
        resolve('old')
      })
      expect(end).toHaveBeenCalledWith('old')
      expect(send).not.toHaveBeenCalled()
      expect(result.current.active).toBe(false)
      expect(begin).toHaveBeenCalledTimes(1)
    }
  )
  it('ignores a late acknowledgement after clear and releases the session', async () => {
    let resolve!: (ok: boolean) => void
    send.mockReturnValueOnce(
      new Promise<boolean>((done) => {
        resolve = done
      })
    )
    const { result } = renderHook(useTestDelivery)
    await act(async () => result.current.startLayer('notice', draft))
    expect(send).toHaveBeenCalledWith('id', { notice: expect.objectContaining(draft) })
    act(() => result.current.clearNotice())
    await act(async () => resolve(true))
    expect(end).toHaveBeenCalledWith('id')
    expect(result.current.accepted).toBe(false)
    expect(result.current.active).toBe(false)
  })
  it('clears a notice immediately while the camera is waiting for its first frame', async () => {
    const { result } = renderHook(useTestDelivery)
    await act(async () => result.current.startLayer('notice', draft))
    await act(async () => result.current.startLayer('camera'))
    expect(result.current.accepted).toBe(true)
    expect(result.current.cameraPending).toBe(true)
    await act(async () => result.current.clearNotice())
    expect(send).toHaveBeenLastCalledWith('id', {})
    expect(end).not.toHaveBeenCalled()
    expect(result.current.accepted).toBe(false)
    expect(result.current.cameraPending).toBe(true)
  })
  it('restarts identical text only on replacement and ignores the earlier deadline', async () => {
    jest.useFakeTimers()
    try {
      const { result } = renderHook(useTestDelivery)
      await act(async () => result.current.startLayer('notice', { ...draft, seconds: 2 }))
      await act(async () => jest.advanceTimersByTimeAsync(1000))
      await act(async () =>
        result.current.startLayer('notice', { ...draft, seconds: 2, contrast: 'light' })
      )
      await act(async () => jest.advanceTimersByTimeAsync(1100))
      expect(result.current.notice?.contrast).toBe('light')
      await act(async () => jest.advanceTimersByTimeAsync(1000))
      expect(result.current.notice).toBeNull()
      expect(end).toHaveBeenCalledTimes(1)
    } finally {
      jest.useRealTimers()
    }
  })
  it('refuses a missing destination and requires a deliberate retry', async () => {
    begin.mockResolvedValueOnce(null)
    const { result, unmount } = renderHook(useTestDelivery)
    await act(async () => result.current.startLayer('notice', draft))
    expect(result.current.active).toBe(false)
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/Send stopped/))
    await act(async () => result.current.startLayer('notice', draft))
    expect(result.current.accepted).toBe(true)
    await act(async () => unmount())
    expect(end).toHaveBeenCalledWith('id')
  })
})
