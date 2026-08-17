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
  isNewSong: false,
  isImportingSong: false,
  onNewSong: jest.fn(),
  onImportSong: jest.fn(),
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
  onResetTimer: jest.fn(),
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

  it('shows full labels at a wide header width', () => {
    render(<WorkspaceHeader {...baseProps} />)
    expect(screen.getByText('Monitor')).toBeInTheDocument()
    expect(screen.getByText('Timer')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Search/)).toBeInTheDocument()
    expect(screen.queryByLabelText('More header actions')).not.toBeInTheDocument()
  })

  it('drops labels to icon-only before collapsing search', () => {
    mockedWidth.mockReturnValue(1280)
    render(<WorkspaceHeader {...baseProps} />)
    expect(screen.queryByText('Monitor')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Toggle Output Display Panel')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Search/)).toBeInTheDocument()
    expect(screen.getByLabelText('Transition duration')).toBeInTheDocument()
  })

  it('collapses search to an icon while keeping duration reachable', () => {
    mockedWidth.mockReturnValue(1139)
    render(<WorkspaceHeader {...baseProps} />)
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument()
    expect(screen.queryByLabelText('More header actions')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Transition duration')).toBeInTheDocument()
  })

  it('puts leftover actions in the overflow dropdown at the compact stage', async () => {
    const user = userEvent.setup()
    mockedWidth.mockReturnValue(1024)
    render(<WorkspaceHeader {...baseProps} />)
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument()
    expect(screen.getByLabelText('Transition duration')).toBeInTheDocument()
    await user.click(screen.getByLabelText('More header actions'))
    expect(screen.getByText('New Song')).toBeInTheDocument()
    expect(screen.getByText('Theme: Dark')).toBeInTheDocument()
    expect(screen.getByText('Transition: Fade')).toBeInTheDocument()
  })

  it('puts scripture style settings in the overflow menu on the compact stage', async () => {
    const user = userEvent.setup()
    mockedWidth.mockReturnValue(1024)
    render(<WorkspaceHeader {...baseProps} activeLibraryTab="scriptures" />)
    await user.click(screen.getByLabelText('More header actions'))
    expect(screen.getByText('Style Settings')).toBeInTheDocument()
  })
})
