import { act, render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useScriptureHistoryStore } from '../../../src/renderer/src/stores/scriptureHistoryStore'
import { extractScripturePassageKey } from '../../../src/shared/liveSuggestions/passageHistory'
import { OutputPreview } from '../../../src/renderer/src/components/workspace/OutputPreview'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { useMediaStore, createDefaultPlayback } from '../../../src/renderer/src/stores/mediaStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

jest.mock('../../../src/renderer/src/components/workspace/LiveRenderer', () => ({
  LiveRenderer: (props: {
    onMediaTimeUpdate?: React.ReactEventHandler<HTMLVideoElement>
    onMediaLoadedMetadata?: React.ReactEventHandler<HTMLVideoElement>
    muteProgramAudio?: boolean
    payload?: { liveOutputText?: string }
  }) => (
    <div
      data-testid="mock-live-renderer"
      data-mute-program-audio={String(Boolean(props.muteProgramAudio))}
      data-live-text={props.payload?.liveOutputText ?? ''}
    >
      <video
        data-testid="mock-media"
        onTimeUpdate={props.onMediaTimeUpdate}
        onLoadedMetadata={props.onMediaLoadedMetadata}
      />
    </div>
  )
}))

jest.mock('../../../src/renderer/src/components/workspace/OutputManager', () => ({
  OutputManager: () => <div data-testid="mock-output-manager" />
}))

describe('OutputPreview responsive monitor layout', () => {
  let observerCallback: ResizeObserverCallback | null = null
  let mockRect = { width: 0, height: 0 }

  beforeEach(() => {
    observerCallback = null
    mockRect = { width: 0, height: 0 }
    ;(window as unknown as { api: unknown }).api = {
      output: { updateState: jest.fn() }
    }
    global.ResizeObserver = class {
      constructor(cb: ResizeObserverCallback) {
        observerCallback = cb
      }
      observe(): void {
        // Triggered manually via triggerResize
      }
      disconnect(): void {
        // noop
      }
      unobserve(): void {
        // noop
      }
    } as unknown as typeof ResizeObserver
  })

  function triggerResize(el: HTMLElement, width: number, height: number): void {
    mockRect = { width, height }
    el.getBoundingClientRect = () =>
      ({
        width: mockRect.width,
        height: mockRect.height,
        top: 0,
        left: 0,
        right: mockRect.width,
        bottom: mockRect.height,
        x: 0,
        y: 0,
        toJSON: () => ({})
      }) as DOMRect
    act(() => {
      observerCallback?.([] as ResizeObserverEntry[], {} as ResizeObserver)
    })
  }

  it('uses CSS aspectRatio style fallback when container size is 0x0 and updates for configured outputAspectRatio (UI-23)', () => {
    useSettingsStore.setState({ outputAspectRatio: '16:9' })
    const { rerender } = render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )
    const previewBox = screen.getByTestId('preview-monitor-box')
    const liveBox = screen.getByTestId('live-monitor-box')
    expect(previewBox.style.aspectRatio).toBe('16 / 9')
    expect(liveBox.style.aspectRatio).toBe('16 / 9')
    expect(screen.getByTestId('output-monitors-stage')).toHaveAttribute(
      'data-layout-mode',
      'stacked'
    )

    try {
      act(() => {
        useSettingsStore.setState({ outputAspectRatio: '4:3' })
      })
      rerender(
        <ToastProvider>
          <OutputPreview />
        </ToastProvider>
      )
      expect(screen.getByTestId('preview-monitor-box').style.aspectRatio).toBe('4 / 3')
      expect(screen.getByTestId('live-monitor-box').style.aspectRatio).toBe('4 / 3')

      const stage = screen.getByTestId('output-monitors-stage')
      triggerResize(stage, 320, 480)
      const w = parseInt(screen.getByTestId('preview-monitor-box').style.width, 10)
      const h = parseInt(screen.getByTestId('preview-monitor-box').style.height, 10)
      expect(Math.round(w * (3 / 4))).toBe(h)
    } finally {
      act(() => {
        useSettingsStore.setState({ outputAspectRatio: '16:9' })
      })
    }
  })

  it('shrinks both monitors proportionally when vertical space shrinks and switches to side-by-side when wide', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )

    const stage = screen.getByTestId('output-monitors-stage')
    const previewBox = screen.getByTestId('preview-monitor-box')
    const liveBox = screen.getByTestId('live-monitor-box')

    triggerResize(stage, 300, 600)
    const tallWidth = parseInt(previewBox.style.width, 10)
    expect(stage).toHaveAttribute('data-layout-mode', 'stacked')
    expect(tallWidth).toBeGreaterThan(200)

    // Simulate Outputs drawer expanding and reducing stage height
    triggerResize(stage, 300, 320)
    const shortWidth = parseInt(previewBox.style.width, 10)
    expect(shortWidth).toBeLessThan(tallWidth)
    expect(liveBox.style.width).toBe(previewBox.style.width)

    // Simulate widening the Output Preview column
    triggerResize(stage, 520, 320)
    expect(stage).toHaveAttribute('data-layout-mode', 'side-by-side')
    expect(stage.className).toContain('flex-row')

    // Go Live button remains interactive
    await user.click(screen.getByRole('button', { name: 'Go Live' }))
    expect(screen.getAllByTestId('mock-live-renderer')).toHaveLength(2)
  })

  it('tracks live time and completion after preview switches to a different file', () => {
    useMediaStore.setState({
      previewBackgroundMedia: '/media/other.mp4',
      liveBackgroundMedia: '/media/live.mp4',
      playback: createDefaultPlayback(),
      livePlayback: { ...createDefaultPlayback(), isLooping: false }
    })
    useSettingsStore.setState({ presentationMode: 'preview-live' })
    useOutputStore.setState({ isFrozen: false })
    render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )
    const live = screen.getAllByTestId('mock-media')[1] as HTMLVideoElement
    Object.defineProperty(live, 'paused', { value: false })
    live.currentTime = 41
    fireEvent.timeUpdate(live)
    expect(useMediaStore.getState().livePlayback.currentTime).toBe(41)
    expect(useMediaStore.getState().playback.currentTime).toBe(0)
    Object.defineProperty(live, 'ended', { value: true })
    fireEvent.timeUpdate(live)
    expect(useMediaStore.getState().livePlayback.isPlaying).toBe(false)
  })

  it('mutes Live Monitor when Audience window is open, unmutes when closed, and toggles livePlayback mute', async () => {
    const user = userEvent.setup()
    useMediaStore.setState({
      previewBackgroundMedia: 'C:/Media/preview.mp4',
      liveBackgroundMedia: 'C:/Media/live.mp4',
      playback: createDefaultPlayback(),
      livePlayback: { ...createDefaultPlayback(), isMuted: true }
    })
    useOutputStore.setState({
      openOutputWindows: { audience: false, stage: false, stream: false }
    })

    render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )

    const renderers = screen.getAllByTestId('mock-live-renderer')
    expect(renderers[1]).toHaveAttribute('data-mute-program-audio', 'false')

    act(() => {
      useOutputStore.setState({
        openOutputWindows: { audience: true, stage: false, stream: false }
      })
    })
    expect(screen.getAllByTestId('mock-live-renderer')[1]).toHaveAttribute(
      'data-mute-program-audio',
      'true'
    )

    await user.click(screen.getByRole('button', { name: 'Unmute' }))
    expect(useMediaStore.getState().livePlayback.isMuted).toBe(false)
    expect(useMediaStore.getState().playback.isMuted).toBe(true)
  })

  it('renders blue ring/dot and Unfreeze & Go Live / Return to On-Air actions without FROZEN badge when navigated away (UI-27)', async () => {
    const user = userEvent.setup()
    useServiceFlowStore.setState({
      items: [
        { id: 'i1', title: 'Song 1', type: 'song' },
        { id: 'i2', title: 'Song 2', type: 'song' }
      ],
      slidesByItemId: {
        i1: [{ id: 's1', text: 'Song 1 Slide' }],
        i2: [{ id: 's2', text: 'Song 2 Slide' }]
      },
      activeId: 'i2',
      liveId: 'i1'
    })
    usePresentationStore.setState({
      activeSlideId: 's2',
      liveSlides: [{ id: 's1', text: 'Song 1 Slide' }],
      liveSlideId: 's1'
    })
    useOutputStore.setState({
      isBlackout: false,
      isLogoOnly: false,
      isClear: false,
      isFrozen: true,
      frozenSnapshot: {
        liveSlides: [{ id: 's1', text: 'Song 1 Slide' }],
        liveSlideId: 's1',
        liveOutputText: 'Song 1 Slide',
        liveBackgroundMedia: '',
        liveId: 'i1',
        itemNotes: null,
        slideNotes: null,
        lyricTracking: null,
        songStructure: null,
        suggestedSlideId: null,
        itemDisplayKey: null
      },
      liveOutputText: 'Song 1 Slide'
    })

    render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )

    expect(screen.queryByTestId('live-frozen-badge')).toBeNull()
    expect(screen.queryByText('Frozen')).toBeNull()
    expect(screen.getByTestId('live-monitor-box').className).toContain('border-sky-400/60')
    expect(
      screen.getByTestId('live-monitor-box').parentElement?.querySelector('.bg-sky-400')
    ).not.toBeNull()
    expect(screen.getByTestId('frozen-unfreeze-actions')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Return to On-Air/i }))
    expect(useOutputStore.getState().isFrozen).toBe(false)
    expect(useServiceFlowStore.getState().activeId).toBe('i1')
    expect(usePresentationStore.getState().activeSlideId).toBe('s1')
  })

  it('hides frozen-unfreeze-actions when frozen on the same slide (UI-27)', () => {
    useServiceFlowStore.setState({
      items: [{ id: 'i1', title: 'Song 1', type: 'song' }],
      slidesByItemId: { i1: [{ id: 's1', text: 'Song 1 Slide' }] },
      activeId: 'i1',
      liveId: 'i1'
    })
    usePresentationStore.setState({
      activeSlideId: 's1',
      liveSlides: [{ id: 's1', text: 'Song 1 Slide' }],
      liveSlideId: 's1'
    })
    useOutputStore.setState({
      isBlackout: false,
      isLogoOnly: false,
      isClear: false,
      isFrozen: true,
      frozenSnapshot: {
        liveSlides: [{ id: 's1', text: 'Song 1 Slide' }],
        liveSlideId: 's1',
        liveOutputText: 'Song 1 Slide',
        liveBackgroundMedia: '',
        liveId: 'i1',
        itemNotes: null,
        slideNotes: null,
        lyricTracking: null,
        songStructure: null,
        suggestedSlideId: null,
        itemDisplayKey: null
      },
      liveOutputText: 'Song 1 Slide'
    })

    render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )

    expect(screen.getByTestId('live-monitor-box').className).toContain('border-sky-400/60')
    expect(screen.queryByTestId('live-frozen-badge')).toBeNull()
    expect(screen.queryByTestId('frozen-unfreeze-actions')).toBeNull()
  })

  it('collapses to a single monitor in direct-live mode, switches without blanking Live, and stages Preview when frozen (CLN-23)', async () => {
    const user = userEvent.setup()
    ;(window as unknown as { api: unknown }).api = {
      output: { updateState: jest.fn() },
      settings: { update: jest.fn().mockResolvedValue({ success: true }) }
    }
    useSettingsStore.setState({ presentationMode: 'preview-live' })
    useServiceFlowStore.setState({
      items: [
        { id: 'i1', title: 'Song 1', type: 'song' },
        { id: 'i2', title: 'Song 2', type: 'song' }
      ],
      slidesByItemId: {
        i1: [{ id: 's1', text: 'On-Air Line' }],
        i2: [{ id: 's2', text: 'Staged Draft Line' }]
      },
      activeId: 'i2',
      liveId: 'i1'
    })
    usePresentationStore.setState({
      activeSlideId: 's2',
      liveSlides: [{ id: 's1', text: 'On-Air Line' }],
      liveSlideId: 's1'
    })
    useOutputStore.setState({
      isBlackout: false,
      isLogoOnly: false,
      isClear: false,
      isFrozen: false,
      frozenSnapshot: null,
      liveOutputText: 'On-Air Line'
    })

    render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )

    // Dual-monitor mode initially
    expect(screen.getByTestId('preview-monitor-box')).toBeInTheDocument()
    expect(screen.getByTestId('live-monitor-box')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Go Live/i })).toBeInTheDocument()

    // Quick-toggle to Direct Live without interrupting Live
    await user.click(screen.getByRole('radio', { name: 'Direct Live' }))
    expect(useSettingsStore.getState().presentationMode).toBe('direct-live')
    expect(useOutputStore.getState().liveOutputText).toBe('On-Air Line')
    expect(screen.queryByTestId('preview-monitor-box')).toBeNull()
    expect(screen.queryByRole('button', { name: /Go Live/i })).toBeNull()
    expect(screen.getByTestId('mock-live-renderer')).toHaveAttribute(
      'data-live-text',
      'On-Air Line'
    )

    // Activate Freeze in Direct Live: single monitor switches to Staging previewing Staged Draft Line
    act(() => {
      useOutputStore.setState({
        isFrozen: true,
        frozenSnapshot: {
          liveSlides: [{ id: 's1', text: 'On-Air Line' }],
          liveSlideId: 's1',
          liveOutputText: 'On-Air Line',
          liveBackgroundMedia: '',
          liveId: 'i1',
          itemNotes: null,
          slideNotes: null,
          lyricTracking: null,
          songStructure: null,
          suggestedSlideId: null,
          itemDisplayKey: null
        }
      })
    })

    expect(screen.queryByTestId('live-frozen-badge')).toBeNull()
    expect(screen.queryByText('Frozen')).toBeNull()
    expect(screen.getByTestId('live-monitor-box').className).toContain('border-sky-400/60')
    act(() => {
      useMediaStore.setState({
        playback: { ...createDefaultPlayback(), currentTime: 7, isPlaying: false },
        livePlayback: {
          ...createDefaultPlayback(),
          currentTime: 51,
          isPlaying: false,
          isMuted: false
        },
        previewBackgroundMedia: '/media/preview.mp4',
        liveBackgroundMedia: '/media/live.mp4'
      })
    })
    const staging = screen.getByTestId('mock-media') as HTMLVideoElement
    Object.defineProperty(staging, 'duration', { value: 92 })
    fireEvent.loadedMetadata(staging)
    expect(staging.muted).toBe(true)
    expect(staging.currentTime).toBe(7)
    expect(useMediaStore.getState().playback.duration).toBe(92)
    expect(useMediaStore.getState().livePlayback.duration).toBe(0)
    expect(screen.getByTestId('live-staging-badge')).toHaveTextContent('Audience Frozen')
    expect(screen.getByTestId('mock-live-renderer')).toHaveAttribute(
      'data-live-text',
      'Staged Draft Line'
    )
    expect(screen.getByTestId('frozen-unfreeze-actions')).toBeInTheDocument()
  })

  it('uses fitted non-zero fallback dimensions for 0x0 containers across 16:9, 4:3, and 9:16 ratios (UI-23)', () => {
    useSettingsStore.setState({ presentationMode: 'preview-live', outputAspectRatio: '16:9' })
    const { rerender } = render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )

    const preview = screen.getByTestId('preview-monitor-box')
    const live = screen.getByTestId('live-monitor-box')
    expect(preview.style.width).toBe('260px')
    expect(preview.style.height).toBe('146px')
    expect(live.style.width).toBe('260px')
    expect(live.style.height).toBe('146px')

    act(() => {
      useSettingsStore.setState({ outputAspectRatio: '4:3' })
    })
    rerender(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )
    expect(preview.style.width).toBe('260px')
    expect(preview.style.height).toBe('195px')

    act(() => {
      useSettingsStore.setState({ outputAspectRatio: '9:16' })
    })
    rerender(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )
    expect(preview.style.width).toBe('124px')
    expect(preview.style.height).toBe('220px')
    expect(live.style.width).toBe('124px')
    expect(live.style.height).toBe('220px')
  })

  it('shows 1-click Back to <ref> chip and pre-staged next-verse badge in OutputPreview', async () => {
    const user = userEvent.setup()
    useScriptureHistoryStore.getState().reset()
    const kings = {
      id: 'scripture-KJV-11-18-22',
      text: 'Then said Elijah unto the people',
      contentKind: 'scripture' as const,
      scripture: {
        arrangement: 'stacked' as const,
        primary: {
          reference: '1 Kings 18:22',
          text: 'Then said Elijah unto the people',
          label: 'KJV'
        }
      }
    }
    const matt = {
      id: 'scripture-KJV-40-5-3',
      text: 'Blessed are the poor in spirit',
      contentKind: 'scripture' as const,
      scripture: {
        arrangement: 'stacked' as const,
        primary: {
          reference: 'Matthew 5:3',
          text: 'Blessed are the poor in spirit',
          label: 'KJV'
        }
      }
    }

    useSettingsStore.setState({
      presentationMode: 'direct-live',
      scriptureFollowAlongMode: 'pre-stage'
    })
    useOutputStore.setState({ isFrozen: false, outputMode: 'live' })
    usePresentationStore.getState().setLiveSlides([kings])
    usePresentationStore.getState().setLiveSlideId(kings.id)
    usePresentationStore.getState().setLiveSlides([matt])
    usePresentationStore.getState().setLiveSlideId(matt.id)
    useScriptureHistoryStore.getState().setPreStagedNextRef('Matthew 5:4')

    render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )

    const backChip = screen.getByTestId('passage-history-back-chip')
    expect(backChip).toHaveTextContent('Back to 1 Kings 18:22')
    expect(screen.getByTestId('follow-along-prestaged-badge')).toHaveTextContent(
      'Next ready: Matthew 5:4'
    )

    await user.click(backChip)
    expect(usePresentationStore.getState().liveSlideId).toBe(kings.id)
    expect(screen.getByTestId('passage-history-back-chip')).toHaveTextContent('Back to Matthew 5:3')
  })

  it('shows a Restore chip after Clear and restores live without altering Preview (VRS-467)', async () => {
    const { clearLiveText } = await import('../../../src/renderer/src/live/clearLiveText')
    const user = userEvent.setup()
    const liveSlide: ProjectSlide = {
      id: 'scr-john-3-16',
      text: 'For God so loved the world',
      order: 0,
      generatedContentType: 'scripture',
      scripture: {
        primary: {
          translationId: 'KJV',
          translationLabel: 'KJV',
          reference: 'John 3:16',
          text: 'For God so loved the world',
          bookName: 'John',
          chapter: 3,
          verseStart: 16,
          verseEnd: 16
        }
      }
    }
    const previewSlide: ProjectSlide = {
      id: 'preview-song-1',
      text: 'Next song lyric',
      order: 0,
      generatedContentType: 'song'
    }

    usePresentationStore.setState({
      liveSlides: [liveSlide],
      liveSlideId: liveSlide.id,
      transientPreviewSlides: [previewSlide],
      activeSlideId: previewSlide.id
    })
    useOutputStore.setState({
      outputMode: 'live',
      isClear: false,
      isFrozen: false,
      lastClearedLive: null,
      liveOutputText: liveSlide.text
    })

    render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )

    expect(screen.queryByTestId('restore-cleared-live-chip')).not.toBeInTheDocument()

    act(() => {
      clearLiveText()
    })

    const restoreChip = await screen.findByTestId('restore-cleared-live-chip')
    expect(restoreChip).toHaveTextContent('Restore John 3:16')

    await user.click(restoreChip)
    expect(usePresentationStore.getState().liveSlideId).toBe(liveSlide.id)
    expect(useOutputStore.getState().liveOutputText).toBe(liveSlide.text)
    expect(usePresentationStore.getState().activeSlideId).toBe(previewSlide.id)
    expect(screen.queryByTestId('restore-cleared-live-chip')).not.toBeInTheDocument()
  })

  it('hides duplicate Back chip in direct-live when Restore targets the same scripture, but keeps it in preview-live (refinement 42)', () => {
    const verseSlide = {
      id: 'scripture-kjv-43-3-16',
      text: 'For God so loved the world...',
      contentKind: 'scripture' as const,
      isScripture: true,
      title: 'John 3:16',
      scripture: {
        primary: {
          reference: 'John 3:16',
          translationId: 'kjv',
          text: 'For God so loved the world...'
        }
      }
    }
    const extracted = extractScripturePassageKey(verseSlide)!
    expect(extracted).not.toBeNull()
    const passageEntry = {
      id: `${extracted.key.bookKey}:${extracted.key.chapter}`,
      referenceLabel: extracted.referenceLabel,
      passageKey: extracted.key,
      slides: [verseSlide],
      activeSlideId: verseSlide.id,
      updatedAtMs: 1000
    }
    useOutputStore.setState({
      isClear: true,
      isFrozen: false,
      lastClearedLive: {
        liveSlides: [verseSlide],
        liveSlideId: verseSlide.id,
        lyricStep: 0,
        liveOutputText: verseSlide.text,
        liveTakenFrom: null,
        liveId: '',
        label: 'John 3:16',
        clearedAtMs: 1000
      }
    })
    useScriptureHistoryStore.setState({ previousPassage: passageEntry })
    useSettingsStore.setState({ presentationMode: 'direct-live' })

    const { rerender } = render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )
    expect(screen.getByTestId('restore-cleared-live-chip')).toBeInTheDocument()
    expect(screen.queryByTestId('passage-history-back-chip')).not.toBeInTheDocument()

    // In preview-live, Back targets Preview while Restore targets Live — keep both chips.
    act(() => {
      useSettingsStore.setState({ presentationMode: 'preview-live' })
    })
    rerender(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )
    expect(screen.getByTestId('restore-cleared-live-chip')).toBeInTheDocument()
    expect(screen.getByTestId('passage-history-back-chip')).toBeInTheDocument()
  })
})
