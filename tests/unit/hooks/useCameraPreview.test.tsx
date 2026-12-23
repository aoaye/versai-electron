import { act, renderHook, waitFor } from '@testing-library/react'
import { useCameraPreview } from '../../../src/renderer/src/hooks/useCameraPreview'

function source(id: string): {
  stream: MediaStream
  track: { stop: jest.Mock; onended: (() => void) | null }
} {
  const track = {
    stop: jest.fn(),
    readyState: 'live',
    onended: null,
    getSettings: () => ({ deviceId: id })
  }
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
    getAudioTracks: () => []
  } as unknown as MediaStream
  return { stream, track }
}
describe('private camera preview', () => {
  const original = navigator.mediaDevices
  const getUserMedia = jest.fn()
  const enumerateDevices = jest.fn()
  const clear = jest.fn()
  const video = { current: document.createElement('video') }
  const useTestPreview = (): ReturnType<typeof useCameraPreview> =>
    useCameraPreview(video, clear, true)
  beforeEach(() => {
    jest.clearAllMocks()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia, enumerateDevices }
    })
    enumerateDevices.mockResolvedValue([
      { kind: 'audioinput', deviceId: 'mic' },
      { kind: 'videoinput', deviceId: 'one', label: 'Laptop' },
      { kind: 'videoinput', deviceId: 'two', label: '' }
    ])
  })
  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: original })
  })
  it('lists only cameras and captures the selected second input with no audio until disconnected', async () => {
    const { result } = renderHook(useTestPreview)
    await waitFor(() =>
      expect(result.current.sources).toEqual([
        { id: 'one', label: 'Laptop' },
        { id: 'two', label: 'Camera 2' }
      ])
    )
    expect(getUserMedia).not.toHaveBeenCalled()
    const second = source('two')
    getUserMedia.mockResolvedValueOnce(second.stream)
    act(() => result.current.select('two'))
    await act(async () => result.current.start())
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: expect.objectContaining({ deviceId: { exact: 'two' } })
    })
    expect(result.current.status).toBe('starting')
    Object.defineProperties(video.current, {
      readyState: { value: 2, configurable: true },
      videoWidth: { value: 640, configurable: true }
    })
    act(() => {
      video.current.dispatchEvent(new Event('playing'))
    })
    expect(result.current.status).toBe('ready')
    clear.mockClear()
    act(() => second.track.onended?.())
    expect(result.current.status).toBe('idle')
    expect(result.current.error).toMatch(/disconnected/)
    expect(clear).toHaveBeenCalled()
    expect(video.current.srcObject).toBeNull()
    expect(second.track.stop).toHaveBeenCalledTimes(1)
    expect(getUserMedia).toHaveBeenCalledTimes(1)
  })
  it.each(['switch', 'close'])('releases a late grant after %s', async (action) => {
    const { result, unmount } = renderHook(useTestPreview)
    let resolve!: (stream: MediaStream) => void
    const late = source('one')
    getUserMedia.mockReturnValueOnce(
      new Promise<MediaStream>((done) => {
        resolve = done
      })
    )
    act(() => {
      void result.current.start()
    })
    if (action === 'close') unmount()
    else act(() => result.current.select('two'))
    await act(async () => resolve(late.stream))
    expect(late.track.stop).toHaveBeenCalledTimes(1)
    expect(video.current.srcObject).not.toBe(late.stream)
  })
  it('handles denial, rejects a substituted input and stops capture on switch', async () => {
    const { result } = renderHook(useTestPreview)
    getUserMedia.mockRejectedValueOnce(Object.assign(Error('no'), { name: 'NotAllowedError' }))
    await act(async () => result.current.start())
    expect(result.current.error).toMatch(/denied/)
    act(() => result.current.select('two'))
    const wrong = source('one')
    getUserMedia.mockResolvedValueOnce(wrong.stream)
    await act(async () => result.current.start())
    expect(wrong.track.stop).toHaveBeenCalled()
    expect(result.current.status).toBe('idle')
    const right = source('two')
    getUserMedia.mockResolvedValueOnce(right.stream)
    await act(async () => result.current.start())
    act(() => result.current.select('one'))
    expect(right.track.stop).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('idle')
  })
})
