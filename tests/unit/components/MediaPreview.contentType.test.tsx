/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MediaPreview } from '../../../src/renderer/src/components/workspace/MediaPreview'
import {
  BUILTIN_TEMPLATE_IDS,
  defaultDisplayTemplateAssignments
} from '../../../src/shared/displayTemplates'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { useMediaStore } from '../../../src/renderer/src/stores/mediaStore'

jest.mock('../../../src/renderer/src/utils/releaseMediaElement', () => ({
  releaseMediaElement: jest.fn()
}))

describe('MediaPreview content type (VRS-123)', () => {
  beforeEach(() => {
    const assignments = defaultDisplayTemplateAssignments()
    assignments.defaults = {
      ...assignments.defaults,
      song: BUILTIN_TEMPLATE_IDS.lowerThird,
      presentation: BUILTIN_TEMPLATE_IDS.presentationFullscreen,
      media: BUILTIN_TEMPLATE_IDS.stageConfidence
    }
    useSettingsStore.setState({
      displayTemplateAssignments: assignments,
      displayTemplates: undefined,
      defaultPresentationFont: 'sans'
    })
    useMediaStore.setState({
      playback: {
        isPlaying: false,
        currentTime: 0,
        duration: 0,
        isMuted: true,
        isLooping: false,
        seekEpoch: 0
      },
      liveBackgroundMedia: ''
    })
  })

  it('resolves song content type to the song assignment template', () => {
    const { container } = render(
      <MediaPreview
        mediaPath="/media/bg.png"
        slideText="Amazing grace"
        activeSlide={{ id: 's1', text: 'Amazing grace' }}
        contentType="song"
        onGoLive={jest.fn()}
        onClose={jest.fn()}
        mediaTitle="Background"
      />
    )
    const stage = container.querySelector('[data-display-template]')
    expect(stage?.getAttribute('data-display-template')).toBe(BUILTIN_TEMPLATE_IDS.lowerThird)
  })

  it('resolves media content type to the media assignment template', () => {
    const { container } = render(
      <MediaPreview
        mediaPath="/media/bg.png"
        slideText="Overlay"
        activeSlide={{ id: 's1', text: 'Overlay' }}
        contentType="media"
        onGoLive={jest.fn()}
        onClose={jest.fn()}
        mediaTitle="Background"
      />
    )
    const stage = container.querySelector('[data-display-template]')
    expect(stage?.getAttribute('data-display-template')).toBe(BUILTIN_TEMPLATE_IDS.stageConfidence)
  })

  it('scripture flag still resolves scripture template', () => {
    const { container } = render(
      <MediaPreview
        mediaPath="/media/bg.png"
        slideText="John 3:16"
        activeSlide={{ id: 's1', text: 'John 3:16', contentKind: 'scripture' }}
        isScripture
        contentType="media"
        onGoLive={jest.fn()}
        onClose={jest.fn()}
        mediaTitle="Background"
      />
    )
    const stage = container.querySelector('[data-display-template]')
    expect(stage?.getAttribute('data-display-template')).toBe(
      BUILTIN_TEMPLATE_IDS.scriptureFullscreen
    )
  })

  it('keeps video object-contain and transport bar pinned with shrink-0 (UI-17)', () => {
    const { container } = render(
      <MediaPreview
        mediaPath="/media/sermon.mp4"
        slideText=""
        activeSlide={null}
        onGoLive={jest.fn()}
        onClose={jest.fn()}
        mediaTitle="Sermon Clip"
      />
    )

    const video = container.querySelector('video')
    expect(video).not.toBeNull()
    expect(video?.className).toContain('object-contain')

    const transport = screen.getByTestId('media-preview-transport')
    expect(transport.className).toContain('shrink-0')
    expect(screen.getByTitle('Play')).toBeInTheDocument()
    expect(screen.getByTitle('Enable Loop')).toBeInTheDocument()
    expect(screen.getByTitle('Unmute')).toBeInTheDocument()
    expect(screen.getByRole('slider')).toBeInTheDocument()
  })

  it('identifies live controls, silences duplicate video audio and seeks without taking another clip live', () => {
    const onGoLive = jest.fn()
    useMediaStore.setState({
      liveBackgroundMedia: '/media/live.mp4',
      playback: { ...useMediaStore.getState().playback, duration: 60, isMuted: false }
    })
    const { container } = render(
      <MediaPreview
        mediaPath="/media/live.mp4"
        slideText=""
        activeSlide={null}
        onGoLive={onGoLive}
        onClose={jest.fn()}
        mediaTitle="Recording"
      />
    )
    const video = container.querySelector('video')
    expect(video?.muted).toBe(true)
    fireEvent.click(screen.getByTitle('Skip forward 10s'))
    expect(video?.currentTime).toBe(10)
    expect(useMediaStore.getState().playback.currentTime).toBe(10)
    expect(screen.getByRole('slider', { name: 'Seek live media' })).toBeTruthy()
    expect(onGoLive).not.toHaveBeenCalled()
  })

  it('fits the preview frame proportionally inside default 420x240 and ResizeObserver-measured slot sizes (UI-23)', () => {
    const callbacks: Array<() => void> = []
    const origResizeObserver = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      private cb: () => void
      constructor(cb: ResizeObserverCallback) {
        this.cb = () => cb([], this as unknown as ResizeObserver)
        callbacks.push(this.cb)
      }
      observe = jest.fn()
      unobserve = jest.fn()
      disconnect = jest.fn()
    } as unknown as typeof ResizeObserver

    try {
      useSettingsStore.setState({ outputAspectRatio: '4:3' })
      const { rerender } = render(
        <MediaPreview
          mediaPath="/media/sermon.mp4"
          slideText=""
          activeSlide={null}
          onGoLive={jest.fn()}
          onClose={jest.fn()}
          mediaTitle="Sermon Clip"
        />
      )
      const frame = screen.getByTestId('media-preview-frame')
      expect(frame.style.aspectRatio).toBe('4 / 3')
      expect(frame.style.width).toBe('320px')
      expect(frame.style.height).toBe('240px')

      act(() => {
        useSettingsStore.setState({ outputAspectRatio: '9:16' })
      })
      rerender(
        <MediaPreview
          mediaPath="/media/sermon.mp4"
          slideText=""
          activeSlide={null}
          onGoLive={jest.fn()}
          onClose={jest.fn()}
          mediaTitle="Sermon Clip"
        />
      )
      expect(frame.style.aspectRatio).toBe('9 / 16')
      expect(frame.style.width).toBe('135px')
      expect(frame.style.height).toBe('240px')

      const slot = frame.parentElement!
      jest.spyOn(slot, 'getBoundingClientRect').mockReturnValue({
        width: 300,
        height: 160,
        top: 0,
        left: 0,
        right: 300,
        bottom: 160,
        x: 0,
        y: 0,
        toJSON: () => ({})
      })
      act(() => {
        callbacks.forEach((cb) => cb())
      })
      expect(frame.style.width).toBe('90px')
      expect(frame.style.height).toBe('160px')

      act(() => {
        useSettingsStore.setState({ outputAspectRatio: '4:3' })
      })
      rerender(
        <MediaPreview
          mediaPath="/media/sermon.mp4"
          slideText=""
          activeSlide={null}
          onGoLive={jest.fn()}
          onClose={jest.fn()}
          mediaTitle="Sermon Clip"
        />
      )
      expect(frame.style.width).toBe('213px')
      expect(frame.style.height).toBe('160px')
    } finally {
      globalThis.ResizeObserver = origResizeObserver
    }
  })
})
