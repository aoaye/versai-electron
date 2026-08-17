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
