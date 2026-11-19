import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { OutputPreview } from '../../../src/renderer/src/components/workspace/OutputPreview'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { useMediaStore, createDefaultPlayback } from '../../../src/renderer/src/stores/mediaStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'

jest.mock('../../../src/renderer/src/components/workspace/LiveRenderer', () => ({
  LiveRenderer: (props: { muteProgramAudio?: boolean }) => (
    <div
      data-testid="mock-live-renderer"
      data-mute-program-audio={String(Boolean(props.muteProgramAudio))}
    />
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

  it('uses CSS aspect-video fallback when container size is 0x0', () => {
    render(
      <ToastProvider>
        <OutputPreview />
      </ToastProvider>
    )
    const previewBox = screen.getByTestId('preview-monitor-box')
    const liveBox = screen.getByTestId('live-monitor-box')
    expect(previewBox.className).toContain('aspect-video')
    expect(liveBox.className).toContain('aspect-video')
    expect(screen.getByTestId('output-monitors-stage')).toHaveAttribute(
      'data-layout-mode',
      'stacked'
    )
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
})
