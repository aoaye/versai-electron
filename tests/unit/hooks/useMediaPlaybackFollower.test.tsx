import type { ReactElement } from 'react'
import { useRef } from 'react'
import { render } from '@testing-library/react'
import {
  useMediaPlaybackFollower,
  type MediaPlaybackState
} from '../../../src/renderer/src/hooks/useMediaPlaybackFollower'

function FollowerHarness({
  playback,
  muteProgramAudio
}: {
  playback: MediaPlaybackState
  muteProgramAudio?: boolean
}): ReactElement {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  useMediaPlaybackFollower(videoRef, playback, { muteProgramAudio })
  return <video ref={videoRef} data-testid="follower-video" />
}

describe('useMediaPlaybackFollower (CLN-16)', () => {
  it('keeps element muted when muteProgramAudio is true even if playback.isMuted is false', () => {
    const { getByTestId, rerender } = render(
      <FollowerHarness
        playback={{ isPlaying: false, currentTime: 0, isMuted: false, isLooping: true }}
        muteProgramAudio
      />
    )
    const video = getByTestId('follower-video') as HTMLVideoElement
    expect(video.muted).toBe(true)

    rerender(
      <FollowerHarness
        playback={{ isPlaying: false, currentTime: 0, isMuted: false, isLooping: true }}
        muteProgramAudio={false}
      />
    )
    expect(video.muted).toBe(false)

    rerender(
      <FollowerHarness
        playback={{ isPlaying: false, currentTime: 0, isMuted: true, isLooping: true }}
        muteProgramAudio={false}
      />
    )
    expect(video.muted).toBe(true)
  })
})
