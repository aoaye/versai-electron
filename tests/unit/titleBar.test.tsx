import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  TitleBar,
  TITLE_BAR_MENU_TRIGGER_CLASS
} from '../../src/renderer/src/components/workspace/TitleBar'
import { Button, ToastProvider, useToast } from '../../src/renderer/src/components/ui'
import { useAudioCaptureStore } from '../../src/renderer/src/stores'
import {
  LIVE_MIC_ACTIVE_MESSAGE,
  useAudioCaptureToast
} from '../../src/renderer/src/hooks/useAudioCaptureToast'

jest.mock('../../src/renderer/src/hooks/useTheme', () => ({
  useTheme: () => ({ isDark: true })
}))

describe('TitleBar (UI-12)', () => {
  const baseProps = {
    projectName: 'Sunday',
    onNewPlan: jest.fn(),
    onOpenPlan: jest.fn(),
    onSavePlan: jest.fn(),
    onUndo: jest.fn(),
    onRedo: jest.fn(),
    canUndo: true,
    canRedo: false,
    onOpenSettings: jest.fn()
  }

  let minimizeMock: jest.Mock
  let maximizeMock: jest.Mock
  let closeMock: jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()
    useAudioCaptureStore.setState({ isCapturing: false })
    minimizeMock = jest.fn().mockResolvedValue({ success: true })
    maximizeMock = jest.fn().mockResolvedValue({ success: true })
    closeMock = jest.fn().mockResolvedValue({ success: true })
    ;(window as unknown as { api: unknown }).api = {
      window: {
        isMaximized: jest.fn().mockResolvedValue({ success: true, data: false }),
        onStateChange: jest.fn().mockReturnValue(() => {}),
        minimize: minimizeMock,
        maximize: maximizeMock,
        close: closeMock
      }
    }
  })

  it('standardizes typography to text-xs across menu triggers and active plan title', async () => {
    render(
      <TitleBar
        {...baseProps}
        workspaceMenu={
          <Button type="button" variant="ghost" size="xs" className={TITLE_BAR_MENU_TRIGGER_CLASS}>
            Workspace
          </Button>
        }
      />
    )

    await waitFor(() => {
      expect(window.api.window.isMaximized).toHaveBeenCalledTimes(1)
    })

    for (const label of ['File', 'Edit', 'Workspace', 'Help']) {
      const btn = screen.getByRole('button', { name: label })
      expect(btn.className).toContain('text-xs')
      expect(btn.className).toContain('hover:bg-accent')
      expect(btn.className).not.toContain('hover:bg-background-secondary')
      expect(btn.className).not.toContain('text-[11px]')
    }

    const title = screen.getByText('Sunday')
    expect(title.className).toContain('text-xs')
    expect(title.parentElement).toHaveAttribute('title', 'Sunday')
    expect(title).toHaveClass('truncate')
    expect(title.className).not.toContain('text-[10px]')
  })

  it('gives quick actions uniform hit-targets and visible hover states on all window controls', async () => {
    const user = userEvent.setup()
    render(<TitleBar {...baseProps} />)

    await waitFor(() => {
      expect(window.api.window.isMaximized).toHaveBeenCalledTimes(1)
    })

    for (const label of ['New Plan', 'Open Plan', 'Save Plan', 'Undo', 'Redo']) {
      const btn = screen.getByRole('button', { name: label })
      expect(btn.className).toContain('h-6')
      expect(btn.className).toContain('w-6')
      expect(btn.className).toContain('hover:bg-accent')
    }

    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled()

    const minBtn = screen.getByRole('button', { name: 'Minimize' })
    const maxBtn = screen.getByRole('button', { name: 'Maximize' })
    const closeBtn = screen.getByRole('button', { name: 'Close' })

    expect(minBtn.className).toContain('hover:bg-accent')
    expect(maxBtn.className).toContain('hover:bg-accent')
    expect(closeBtn.className).toContain('hover:bg-[#e81123]')

    await user.click(screen.getByRole('button', { name: 'New Plan' }))
    expect(baseProps.onNewPlan).toHaveBeenCalledTimes(1)

    await user.click(minBtn)
    await user.click(maxBtn)
    await user.click(closeBtn)
    expect(minimizeMock).toHaveBeenCalledTimes(1)
    expect(maximizeMock).toHaveBeenCalledTimes(1)
    expect(closeMock).toHaveBeenCalledTimes(1)
  })

  it('shows persistent non-pulsing red mic-active icon only when capturing and toggles Live transcript without stopping capture (UI-24)', async () => {
    const user = userEvent.setup()
    const onToggleTranscript = jest.fn()
    render(<TitleBar {...baseProps} onToggleTranscript={onToggleTranscript} />)

    await waitFor(() => {
      expect(window.api.window.isMaximized).toHaveBeenCalledTimes(1)
    })

    expect(screen.queryByTestId('titlebar-mic-active-indicator')).toBeNull()

    act(() => {
      useAudioCaptureStore.setState({ isCapturing: true })
    })

    const micBtn = screen.getByTestId('titlebar-mic-active-indicator')
    expect(micBtn).toHaveAttribute('title', 'Show or hide Live transcript. Microphone stays on.')
    expect(micBtn).toHaveAttribute('aria-label', 'Microphone active — toggle Live transcript')
    expect(micBtn.className).toContain('text-status-recording')
    expect(micBtn.className).not.toContain('text-action-success')
    expect(micBtn.className).not.toContain('animate-pulse')

    await user.click(micBtn)
    expect(onToggleTranscript).toHaveBeenCalledTimes(1)
    expect(useAudioCaptureStore.getState().isCapturing).toBe(true)
    expect(baseProps.onOpenSettings).not.toHaveBeenCalled()

    act(() => {
      useAudioCaptureStore.setState({ isCapturing: false })
    })
    expect(screen.queryByTestId('titlebar-mic-active-indicator')).toBeNull()
  })

  it('shows consumer badge and stop popover when recording or LTC runs without transcription (VRS-365)', async () => {
    const user = userEvent.setup()
    const { useServiceRecordingStore, useSettingsStore } =
      await import('../../src/renderer/src/stores')
    const stopRecording = jest.fn().mockResolvedValue(null)
    const updateSettings = jest.fn().mockResolvedValue(undefined)
    useServiceRecordingStore.setState({ active: true, stopRecording })
    useSettingsStore.setState({
      audioCaptureEnabled: false,
      ltcEnabled: true,
      transcriptRetentionMode: 'OFF',
      updateSettings
    })

    render(<TitleBar {...baseProps} onToggleTranscript={jest.fn()} />)
    await waitFor(() => {
      expect(window.api.window.isMaximized).toHaveBeenCalledTimes(1)
    })

    expect(screen.getByTestId('titlebar-mic-active-indicator')).toBeInTheDocument()
    const consumerBtn = screen.getByTestId('titlebar-mic-consumers-button')
    expect(consumerBtn).toHaveTextContent('2')

    await user.click(consumerBtn)
    const popover = await screen.findByTestId('titlebar-mic-consumers-popover')
    expect(popover).toHaveTextContent('Saving audio locally.')
    expect(popover).toHaveTextContent('Service recording')
    expect(popover).toHaveTextContent('Audio timecode (LTC)')

    const recRow = screen.getByTestId('mic-consumer-recording')
    await user.click(recRow.querySelector('button')!)
    expect(stopRecording).toHaveBeenCalledTimes(1)

    const ltcRow = screen.getByTestId('mic-consumer-timecode')
    await user.click(ltcRow.querySelector('button')!)
    expect(updateSettings).toHaveBeenCalledWith({ ltcEnabled: false })
  })

  it('fires a toast with matching red mic icon on false -> true capture start (UI-24)', () => {
    const CaptureHarness: React.FC = () => {
      const { toast } = useToast()
      useAudioCaptureToast(toast)
      return null
    }

    render(
      <ToastProvider>
        <CaptureHarness />
      </ToastProvider>
    )

    expect(screen.queryByText(LIVE_MIC_ACTIVE_MESSAGE)).toBeNull()

    act(() => {
      useAudioCaptureStore.setState({ isCapturing: true })
    })

    expect(screen.getByText(LIVE_MIC_ACTIVE_MESSAGE)).toBeInTheDocument()
    const toastIcon = screen.getByTestId('toast-icon')
    expect(toastIcon.querySelector('svg')).toHaveClass('text-status-recording')
  })
})
