/**
 * @jest-environment jsdom
 */
import { renderHook } from '@testing-library/react'
import { useMediaPlaybackFollower } from '../../../src/renderer/src/hooks/useMediaPlaybackFollower'

describe('useMediaPlaybackFollower', () => {
  it('syncs play/pause, seek drift, mute, and loop on the media element', () => {
    const video = document.createElement('video')
    let paused = true
    Object.defineProperty(video, 'paused', {
      get: () => paused,
      configurable: true
    })
    video.currentTime = 0
    video.play = jest.fn().mockImplementation(() => {
      paused = false
      return Promise.resolve()
    })
    video.pause = jest.fn().mockImplementation(() => {
      paused = true
    })

    const ref = { current: video }

    const { rerender } = renderHook(({ playback }) => useMediaPlaybackFollower(ref, playback), {
      initialProps: {
        playback: {
          isPlaying: true,
          currentTime: 2,
          isMuted: true,
          isLooping: true
        }
      }
    })

    expect(video.muted).toBe(true)
    expect(video.loop).toBe(true)
    expect(video.currentTime).toBe(2)
    expect(video.play).toHaveBeenCalled()

    rerender({
      playback: {
        isPlaying: false,
        currentTime: 2.1,
        isMuted: false,
        isLooping: false
      }
    })

    expect(video.pause).toHaveBeenCalled()
    expect(video.muted).toBe(false)
    expect(video.loop).toBe(false)
  })

  it('does not rewind a playing clip on stale timer updates but honors small explicit seeks', () => {
    const video = document.createElement('video')
    Object.defineProperty(video, 'paused', { value: false })
    const ref = { current: video }
    const { rerender } = renderHook(
      ({ time, epoch }) =>
        useMediaPlaybackFollower(ref, { isPlaying: true, currentTime: time, seekEpoch: epoch }),
      { initialProps: { time: 2, epoch: 0 } }
    )
    video.currentTime = 4
    rerender({ time: 2, epoch: 0 })
    expect(video.currentTime).toBe(4)
    rerender({ time: 4.1, epoch: 1 })
    expect(video.currentTime).toBe(4.1)
  })

  it('does nothing when disabled or playback is missing', () => {
    const video = document.createElement('video')
    video.play = jest.fn().mockResolvedValue(undefined)
    const ref = { current: video }

    renderHook(() =>
      useMediaPlaybackFollower(ref, { isPlaying: true, currentTime: 0 }, { enabled: false })
    )
    expect(video.play).not.toHaveBeenCalled()

    renderHook(() => useMediaPlaybackFollower(ref, undefined))
    expect(video.play).not.toHaveBeenCalled()
  })
})
