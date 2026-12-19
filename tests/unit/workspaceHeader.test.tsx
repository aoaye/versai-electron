import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WorkspaceHeader } from '../../src/renderer/src/components/workspace/WorkspaceHeader'
import { useElementWidth } from '../../src/renderer/src/hooks/useElementWidth'

jest.mock('../../src/renderer/src/hooks/useElementWidth', () => ({
  useElementWidth: jest.fn()
}))

const mockedWidth = useElementWidth as jest.MockedFunction<typeof useElementWidth>

const baseProps = {
  hasActiveProject: true,
  autosaveStatus: 'saved' as const,
  hasUnsavedChanges: false,
  searchQuery: '',
  onSearchQueryChange: jest.fn(),
  onSearchFocusChange: jest.fn(),
  onSearch: jest.fn().mockResolvedValue([]),
  onSelectResult: jest.fn(),
  onResultAction: jest.fn(),
  activeLibraryTab: 'songs' as const,
  onOpenScriptureStyle: jest.fn(),
  defaultTransition: 'fade' as const,
  defaultTransitionDuration: 500,
  onTransitionChange: jest.fn(),
  onDurationChange: jest.fn(),
  isOutputVisible: false,
  onToggleOutput: jest.fn(),
  isEditorFocused: false,
  onToggleEditorFocus: jest.fn(),
  isTimerActive: false,
  countdownTimeLeft: 0,
  timerPresets: [300, 600],
  onStartTimer: jest.fn(),
  onStopTimer: jest.fn(),
  onResumeTimer: jest.fn(),
  onAddTimerSeconds: jest.fn(),
  onSubtractTimerSeconds: jest.fn(),
  onResetTimer: jest.fn(),
  onClearTimer: jest.fn(),
  onRemoveTimerPreset: jest.fn(),
  onAddTimerPreset: jest.fn(),
  onNotify: jest.fn(),
  onOpenSettings: jest.fn(),
  theme: 'dark' as const,
  onThemeChange: jest.fn()
}

describe('WorkspaceHeader', () => {
  beforeEach(() => {
    mockedWidth.mockReturnValue(1920)
  })

  it.each([1024, 1920])(
    'keeps stage tools reachable and reveals transitions on demand at %i',
    async (width) => {
      mockedWidth.mockReturnValue(width)
      const user = userEvent.setup()
      render(<WorkspaceHeader {...baseProps} />)
      expect(screen.getByTestId('workspace-tools')).toBeVisible()
      expect(screen.getByTestId('stage-message-popover-trigger')).toBeVisible()
      expect(screen.getByLabelText('Settings')).toBeVisible()
      expect(screen.queryByLabelText('Transition duration')).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Slide transitions' }))
      expect(screen.getByLabelText('Transition duration')).toBeVisible()
      await user.keyboard('{Escape}')
      expect(screen.queryByLabelText('Transition duration')).toBeNull()
    }
  )

  it('keeps scripture styling contextual without duplicating song library actions', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<WorkspaceHeader {...baseProps} />)
    expect(screen.queryByLabelText('New Song')).toBeNull()
    expect(screen.queryByLabelText('Scripture style')).toBeNull()
    expect(screen.getByTestId('start-service')).toBeVisible()
    rerender(<WorkspaceHeader {...baseProps} activeLibraryTab="scriptures" />)
    await user.click(screen.getByLabelText('Scripture style'))
    expect(baseProps.onOpenScriptureStyle).toHaveBeenCalledTimes(1)
  })

  it('keeps theme as an icon-only segmented control with accessible labels and tooltips', async () => {
    const user = userEvent.setup()
    const onThemeChange = jest.fn()
    mockedWidth.mockReturnValue(1024)
    render(<WorkspaceHeader {...baseProps} onThemeChange={onThemeChange} />)
    expect(screen.getByLabelText('Theme')).toBeInTheDocument()
    const lightRadio = screen.getByRole('radio', { name: 'Light' })
    expect(lightRadio).toHaveAttribute('title', 'Light theme')
    expect(lightRadio).not.toHaveTextContent('Light')
    await user.click(lightRadio)
    expect(onThemeChange).toHaveBeenCalledWith('light')
    await user.click(screen.getByLabelText('More header actions'))
    expect(screen.queryByText('Theme: Dark')).not.toBeInTheDocument()
  })

  it('shows only a circular save dot when the header is icon-only', () => {
    mockedWidth.mockReturnValue(1280)
    render(<WorkspaceHeader {...baseProps} />)
    const chip = screen.getByTestId('workspace-save-indicator')
    expect(chip).toHaveAttribute('aria-label', 'Saved')
    expect(chip.className).toContain('rounded-full')
    expect(chip).not.toHaveTextContent('S')
    expect(chip).not.toHaveTextContent('Saved')
  })

  it('renders styled interrupted-service actions inside fallback banner and omits them for non-interrupted notices', async () => {
    const user = userEvent.setup()
    const onEndService = jest.fn()
    const onDiscardService = jest.fn()
    const onOpenServiceReview = jest.fn()
    const { rerender } = render(
      <WorkspaceHeader
        {...baseProps}
        serviceRunStatus="INTERRUPTED"
        serviceFallbackNotice="A previous service was interrupted."
        serviceReviewAvailable
        onEndService={onEndService}
        onDiscardService={onDiscardService}
        onOpenServiceReview={onOpenServiceReview}
      />
    )

    await user.click(screen.getByTestId('banner-end-service'))
    await user.click(screen.getByTestId('banner-discard-service'))
    await user.click(screen.getByTestId('banner-open-service-review'))

    expect(onEndService).toHaveBeenCalledTimes(1)
    expect(onDiscardService).toHaveBeenCalledTimes(1)
    expect(onOpenServiceReview).toHaveBeenCalledTimes(1)

    rerender(
      <WorkspaceHeader
        {...baseProps}
        serviceRunStatus="IDLE"
        serviceFallbackNotice="Service started automatically."
      />
    )
    expect(screen.queryByTestId('banner-discard-service')).not.toBeInTheDocument()
  })

  it('unifies Start Service split button, Recording sub-control, and Service menu without stacked banners', async () => {
    const user = userEvent.setup()
    const onOpenProductionPreflight = jest.fn()
    const onOpenServiceReview = jest.fn()
    const onOpenArchive = jest.fn()
    const onOpenRecordingPreflight = jest.fn()
    const onStopRecording = jest.fn()
    const { rerender } = render(
      <WorkspaceHeader
        {...baseProps}
        serviceReviewAvailable
        onOpenProductionPreflight={onOpenProductionPreflight}
        onOpenServiceReview={onOpenServiceReview}
        onOpenArchive={onOpenArchive}
        onOpenRecordingPreflight={onOpenRecordingPreflight}
        onStopRecording={onStopRecording}
      />
    )

    expect(screen.getByTestId('service-lifecycle-group')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Service' })).not.toBeInTheDocument()

    await user.click(screen.getByTestId('service-menu-trigger'))
    await user.click(screen.getByText('Record Audio'))
    expect(onOpenRecordingPreflight).toHaveBeenCalledTimes(1)

    await user.click(screen.getByTestId('service-menu-trigger'))
    await user.click(screen.getByText('Production Preflight'))
    expect(onOpenProductionPreflight).toHaveBeenCalledTimes(1)

    await user.click(screen.getByTestId('service-menu-trigger'))
    await user.click(screen.getByText('Open Service Review'))
    expect(onOpenServiceReview).toHaveBeenCalledTimes(1)

    await user.click(screen.getByTestId('service-menu-trigger'))
    await user.click(screen.getByText('Open Archive'))
    expect(onOpenArchive).toHaveBeenCalledTimes(1)

    rerender(
      <WorkspaceHeader
        {...baseProps}
        serviceRunStatus="ACTIVE"
        serviceElapsedLabel="00:12:34"
        recordingActive
        onOpenProductionPreflight={onOpenProductionPreflight}
        onStopRecording={onStopRecording}
      />
    )
    expect(screen.getByTestId('service-elapsed')).toHaveTextContent('00:12:34')
    expect(screen.getAllByTestId('service-recording-indicator')).toHaveLength(1)
    expect(screen.queryByTestId('recording-active-banner')).not.toBeInTheDocument()
    expect(screen.getByTestId('end-service')).toBeInTheDocument()

    await user.click(screen.getByTestId('service-menu-trigger'))
    await user.click(screen.getByText('Stop Recording'))
    expect(onStopRecording).toHaveBeenCalledTimes(1)
  })

  it('keeps Record Audio accessible in overflow menu at narrow widths', async () => {
    const user = userEvent.setup()
    const onOpenRecordingPreflight = jest.fn()
    mockedWidth.mockReturnValue(1024)
    render(<WorkspaceHeader {...baseProps} onOpenRecordingPreflight={onOpenRecordingPreflight} />)

    await user.click(screen.getByLabelText('More header actions'))
    await user.click(screen.getByText('Record Audio'))
    expect(onOpenRecordingPreflight).toHaveBeenCalledTimes(1)
  })

  it('opens and dismisses the countdown timer popover via Escape', async () => {
    const user = userEvent.setup()
    render(<WorkspaceHeader {...baseProps} />)

    await user.click(screen.getByRole('button', { name: 'Worship Service Countdown Timer' }))

    expect(screen.getByRole('dialog', { name: 'Countdown Timer' })).toBeInTheDocument()
    expect(screen.getByLabelText('Custom timer minutes')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Countdown Timer' })).not.toBeInTheDocument()
  })

  it('applies concentric rounded-pill geometry to View toolbar controls (UI-16)', async () => {
    render(
      <WorkspaceHeader
        {...baseProps}
        workspacePresentPanelIds={['library', 'service']}
        onSelectWorkspacePanel={jest.fn()}
        onApplyBuiltinWorkflowPreset={jest.fn()}
        onSaveWorkflowPreset={jest.fn()}
      />
    )

    expect(screen.getByTestId('workspace-layouts-menu').className).toContain('rounded-pill')
    expect(screen.getByTestId('workspace-panels-menu').className).toContain('rounded-pill')
    expect(
      screen.getByRole('button', { name: 'Toggle Output Preview panel visibility' }).className
    ).toContain('rounded-pill')
    expect(screen.getByRole('button', { name: 'Toggle Editor Focus' }).className).toContain(
      'rounded-pill'
    )
    expect(
      screen.getByRole('button', { name: 'Worship Service Countdown Timer' }).className
    ).toContain('rounded-pill')
  })
})
