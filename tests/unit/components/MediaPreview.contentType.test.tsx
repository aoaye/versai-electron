/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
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
})
