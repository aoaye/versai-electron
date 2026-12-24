import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  ServiceAudioPlayer,
  type ServiceAudioPlayerProps
} from '../../../src/renderer/src/components/archive/ServiceAudioPlayer'
import { createReviewClock } from '../../../src/shared/serviceReview/dualClock'

jest.mock('../../../src/renderer/src/hooks/useElementWidth', () => ({
  useElementWidth: () => 320
}))

function player(props: Partial<ServiceAudioPlayerProps> = {}): React.JSX.Element {
  return (
    <ServiceAudioPlayer
      playbackUri="recording.mp3"
      seekRequestId={1}
      seekSeconds={null}
      clock={createReviewClock({
        startedAt: '2026-04-04T10:00:00Z',
        recordingOriginUs: 5_000_000,
        trimStartMs: props.trimStartMs,
        trimEndMs: props.trimEndMs
      })}
      {...props}
    />
  )
}

function loadAudio(): HTMLAudioElement {
  const audio = screen.getByTestId('service-audio-player').querySelector('audio')!
  Object.defineProperty(audio, 'duration', { value: 120 })
  audio.pause = jest.fn()
  audio.play = jest.fn().mockResolvedValue(undefined)
  fireEvent.loadedMetadata(audio)
  return audio
}

function move(name: string, value: number): void {
  fireEvent.change(screen.getByRole('slider', { name }), { target: { value: String(value) } })
}

function click(name: string): void {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe('Service Review trim', () => {
  const trimmed = { trimStartMs: 15000, trimEndMs: 23000 }

  it('bounds queued jumps, skips, scrub, direct seeks and replay in original recording seconds', () => {
    const onTimeUpdate = jest.fn()
    const { rerender } = render(player({ ...trimmed, seekSeconds: 115, onTimeUpdate }))
    const audio = loadAudio()
    expect(audio.currentTime).toBe(18)
    expect(onTimeUpdate).toHaveBeenLastCalledWith(18)
    click('Play')
    expect(audio.play).toHaveBeenCalled()
    expect(audio.currentTime).toBe(10)
    expect(screen.getByTestId('service-audio-player')).toHaveTextContent('00:00/00:08')
    click('Skip forward 10 seconds')
    expect(audio.currentTime).toBe(18)
    click('Skip back 10 seconds')
    expect(audio.currentTime).toBe(10)
    move('Audio timeline', 60)
    expect(audio.currentTime).toBe(18)
    rerender(player({ ...trimmed, seekSeconds: 1, seekRequestId: 2, onTimeUpdate }))
    expect(audio.currentTime).toBe(10)
    audio.currentTime = 3
    fireEvent.seeking(audio)
    expect(audio.currentTime).toBe(10)
    Object.defineProperty(audio, 'paused', { value: false })
    audio.currentTime = 18.2
    fireEvent.timeUpdate(audio)
    expect(audio.pause).toHaveBeenCalled()
    expect(audio.currentTime).toBe(18)
    expect(onTimeUpdate).toHaveBeenLastCalledWith(18)
  })

  it('stops accelerated playback at the trim boundary between media events', () => {
    jest.useFakeTimers()
    try {
      render(player(trimmed))
      const audio = loadAudio()
      move('Audio timeline', 17)
      fireEvent.click(screen.getByTestId('service-audio-speed'))
      Object.defineProperty(audio, 'paused', { value: false })
      fireEvent.play(audio)
      audio.currentTime = 18.01
      act(() => {
        jest.advanceTimersByTime(800)
      })
      expect(audio.pause).toHaveBeenCalled()
      expect(audio.currentTime).toBe(18)
    } finally {
      jest.useRealTimers()
    }
  })

  it('previews locally, preserves absolute time and retries failed saves in service coordinates', async () => {
    const onTrim = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    render(player({ onTrim }))
    const audio = loadAudio()
    move('Audio timeline', 15)
    const container = screen.getByTestId('service-audio-player')
    expect(container).toHaveTextContent('Wall UTC 10:00:20:00')
    click('Trim')
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Trim start' }), {
      key: 'ArrowRight',
      shiftKey: true
    })
    move('Trim end', 18)
    expect(container).toHaveTextContent('00:05/00:08')
    expect(container).toHaveTextContent('Wall UTC 10:00:20:00')
    expect(onTrim).not.toHaveBeenCalled()
    click('Apply')
    await screen.findByRole('alert')
    expect(onTrim).toHaveBeenCalledWith({ startMs: 15000, endMs: 23000 })
    expect(audio.currentTime).toBe(15)
    click('Apply')
    await waitFor(() => expect(screen.queryByRole('slider', { name: 'Trim start' })).toBeNull())
    expect(onTrim).toHaveBeenCalledTimes(2)
  })

  it('blocks crossed handles, cancels without writing and clears both bounds on reset and apply', async () => {
    const onTrim = jest.fn().mockResolvedValue(true)
    render(player({ ...trimmed, onTrim }))
    const audio = loadAudio()
    expect(audio.currentTime).toBe(10)
    click('Edit trim')
    move('Trim end', 5)
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled()
    click('Cancel')
    move('Audio timeline', 1)
    expect(audio.currentTime).toBe(10)
    click('Edit trim')
    click('Reset')
    move('Audio timeline', 1)
    expect(audio.currentTime).toBe(1)
    expect(onTrim).not.toHaveBeenCalled()
    click('Apply')
    await screen.findByRole('button', { name: 'Edit trim' })
    expect(onTrim).toHaveBeenCalledWith({ startMs: null, endMs: null })
  })
})

it.each([null, 'missing.wav'])(
  'can reset a saved trim without playable audio (%s)',
  async (playbackUri) => {
    const onTrim = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    render(player({ playbackUri, trimStartMs: 5000, onTrim }))
    if (playbackUri)
      fireEvent.error(screen.getByTestId('service-audio-player').querySelector('audio')!)
    click('Reset trim')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reset')
    click('Reset trim')
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(onTrim).toHaveBeenLastCalledWith({ startMs: null, endMs: null })
  }
)

it('retains the first millisecond adjustment from the end of the recording', async () => {
  const onTrim = jest.fn().mockResolvedValue(true)
  render(player({ onTrim }))
  loadAudio()
  click('Trim')
  fireEvent.keyDown(screen.getByRole('slider', { name: 'Trim end' }), {
    key: 'ArrowLeft',
    altKey: true
  })
  click('Apply')
  await waitFor(() => expect(onTrim).toHaveBeenCalledWith({ startMs: null, endMs: 124999 }))
})
