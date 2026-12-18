/** @jest-environment jsdom */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { LocalControlSection } from '../../../src/renderer/src/components/settings/sections/LocalControlSection'
import { AutomationWorkspacePanel } from '../../../src/renderer/src/components/settings/sections/AutomationWorkspacePanel'
import { ShortcutsSection } from '../../../src/renderer/src/components/settings/sections/ShortcutsSection'
import { useSettingsStore } from '../../../src/renderer/src/stores'

describe('LocalControlSection, AutomationWorkspacePanel & ShortcutsSection (UI-25)', () => {
  const lanPayload = {
    bindMode: 'loopback',
    host: '127.0.0.1',
    port: 41200,
    addresses: ['127.0.0.1', '192.168.1.50'],
    firewallGuidance: 'Allow TCP port 41200 on Private networks only.',
    acknowledgedAtMs: null
  }

  const snapshotPayload = {
    localControl: {
      settingsEnabled: true,
      listening: true,
      activeConnections: 1,
      pairedClientCount: 2
    },
    midi: {
      mappingCount: 4,
      deviceCount: 1
    },
    lighting: {
      lookCount: 3,
      endpointCount: 1,
      phase: 'ready',
      armed: false,
      looks: [{ lookId: 'look-1', title: 'Worship Warm' }]
    },
    cues: {
      sequenceCount: 2,
      phase: 'idle',
      armed: true
    },
    capabilities: {
      midiAllowed: true
    },
    feedbackPaths: [{ id: 'fb-1', source: 'midi', title: 'Live status', detail: 'CC 7 -> Ch 1' }],
    conflicts: [{ id: 'cf-1', severity: 'warning', title: 'Port overlap', detail: 'Check port 1' }]
  }

  let getSettingsMock: jest.Mock
  let updateSettingsMock: jest.Mock
  let acknowledgeLanMock: jest.Mock
  let enableLanMock: jest.Mock
  let disableLanMock: jest.Mock
  let startPairingMock: jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()
    useSettingsStore.setState({ advancedMode: false })

    getSettingsMock = jest.fn().mockResolvedValue({
      success: true,
      data: { localControl: { enabled: false, bindMode: 'loopback' } }
    })
    updateSettingsMock = jest.fn().mockResolvedValue({ success: true })
    acknowledgeLanMock = jest.fn().mockResolvedValue({ success: true })
    enableLanMock = jest.fn().mockResolvedValue({ success: true })
    disableLanMock = jest.fn().mockResolvedValue({ success: true })
    startPairingMock = jest.fn().mockResolvedValue({
      success: true,
      data: { code: '123456', expiresAtMs: Date.now() + 60_000 }
    })
    ;(window as unknown as { api: unknown }).api = {
      settings: {
        get: getSettingsMock,
        update: updateSettingsMock
      },
      localControl: {
        getLanExposureInfo: jest.fn().mockResolvedValue({ success: true, data: lanPayload }),
        listClients: jest.fn().mockResolvedValue({ success: true, data: [] }),
        getStatus: jest.fn().mockResolvedValue({ success: true, data: { connections: [] } }),
        acknowledgeLanExposure: acknowledgeLanMock,
        enableLan: enableLanMock,
        disableLan: disableLanMock,
        startPairing: startPairingMock,
        cancelPairing: jest.fn().mockResolvedValue({ success: true }),
        revokeClient: jest.fn().mockResolvedValue({ success: true }),
        revokeAll: jest.fn().mockResolvedValue({ success: true })
      },
      midiControl: {
        getStatus: jest.fn().mockResolvedValue({ success: true, data: null })
      },
      lightingControl: {
        getStatus: jest.fn().mockResolvedValue({ success: true, data: null })
      },
      timecodeCues: {
        getStatus: jest.fn().mockResolvedValue({ success: true, data: null })
      },
      automationWorkspace: {
        getSnapshot: jest.fn().mockResolvedValue({ success: true, data: snapshotPayload }),
        dryRunCueTick: jest.fn().mockResolvedValue({
          success: true,
          data: { sequenceId: 'seq-1', fires: [], wouldExecute: [] }
        }),
        dryRunCommand: jest.fn().mockResolvedValue({
          success: true,
          data: { ok: true, detail: 'validated' }
        })
      }
    }
  })

  it('renders plain-English LocalControlSection copy, InfoTooltips, and collapses LAN details until requested or enabled', async () => {
    render(<LocalControlSection matchingIds={null} />)

    await waitFor(() => expect(getSettingsMock).toHaveBeenCalled())
    expect(screen.queryByTestId('local-control-enable-lan')).toBeNull()

    expect(
      screen.getByText(
        /Control VersAI from external hardware like Stream Deck \/ Companion, MIDI, or lighting consoles\./
      )
    ).toBeInTheDocument()
    expect(screen.getByText('Loopback only')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'LAN exposure information' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pairing information' })).toBeInTheDocument()

    // LAN details collapsed by default in loopback mode
    expect(screen.queryByTestId('local-control-lan-details')).toBeNull()

    fireEvent.click(screen.getByTestId('local-control-lan-details-toggle'))
    expect(screen.getByTestId('local-control-lan-details')).toHaveTextContent('192.168.1.50')

    fireEvent.click(screen.getByTestId('local-control-enabled'))
    await waitFor(() =>
      expect(updateSettingsMock).toHaveBeenCalledWith({
        localControl: { enabled: true, bindMode: 'loopback' }
      })
    )

    fireEvent.click(screen.getByTestId('local-control-lan-details-toggle'))
    fireEvent.click(screen.getByTestId('local-control-enable-lan'))
    await waitFor(() => {
      expect(acknowledgeLanMock).toHaveBeenCalledTimes(1)
      expect(enableLanMock).toHaveBeenCalledTimes(1)
    })
  })

  it('auto-expands LAN details when bindMode is lan and surfaces pairing errors cleanly', async () => {
    getSettingsMock.mockResolvedValue({
      success: true,
      data: { localControl: { enabled: true, bindMode: 'lan' } }
    })
    startPairingMock.mockResolvedValueOnce({
      success: false,
      error: { message: 'Pairing locked while disabled' }
    })

    render(<LocalControlSection matchingIds={null} />)

    await waitFor(() => expect(screen.getByTestId('local-control-lan-details')).toBeInTheDocument())
    expect(screen.getByText('LAN enabled')).toBeInTheDocument()
    expect(screen.queryByTestId('local-control-lan-details-toggle')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Pair full control' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Pairing locked while disabled')
  })

  it('keeps failures visible even when the clients list is filtered out', async () => {
    getSettingsMock.mockResolvedValue({
      success: true,
      data: { localControl: { enabled: true, bindMode: 'loopback' } }
    })
    startPairingMock.mockResolvedValue({ success: false, error: { message: 'Pairing failed' } })
    render(<LocalControlSection matchingIds={new Set(['local-control-pairing'])} />)
    const pair = screen.getByRole('button', { name: 'Pair read-only' })
    await waitFor(() => expect(pair).toBeEnabled())
    fireEvent.click(pair)
    expect(await screen.findByRole('alert')).toHaveTextContent('Pairing failed')
  })

  it('shows lighting write errors on the filtered enable control', async () => {
    Object.assign(window.api.lightingControl, {
      getStatus: jest
        .fn()
        .mockResolvedValue({ success: true, data: { adminAllowed: true, settingsEnabled: false } })
    })
    updateSettingsMock.mockResolvedValue({ success: false, error: { message: 'Access denied' } })
    render(<LocalControlSection matchingIds={new Set(['lighting-control-enable'])} />)
    const control = screen.getByTestId('lighting-control-settings-enabled')
    await waitFor(() => expect(control).toBeEnabled())
    fireEvent.click(control)
    expect(await screen.findByRole('alert')).toHaveTextContent('Access denied')
    expect(control).not.toBeChecked()
  })

  it('requires review of each import and discards acceptance after edits', async () => {
    Object.assign(window.api.automationWorkspace, {
      previewImport: jest.fn().mockResolvedValue({
        success: true,
        data: {
          ok: true,
          previewToken: 'reviewed',
          diffs: [{ id: 'map', title: 'Map', detail: 'Changed', requiresAcceptance: true }]
        }
      })
    })
    render(<AutomationWorkspacePanel matchingIds={new Set(['automation-workspace-import'])} />)
    const editor = screen.getByTestId('automation-workspace-import-json')
    const apply = screen.getByTestId('automation-workspace-apply')
    fireEvent.change(editor, { target: { value: '{}' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview import' }))
    const accept = await screen.findByTestId('automation-import-accept-map')
    expect(apply).toBeDisabled()
    fireEvent.click(accept)
    expect(apply).toBeEnabled()
    fireEvent.change(editor, { target: { value: '{"changed":true}' } })
    expect(apply).toBeDisabled()
    expect(screen.queryByTestId('automation-workspace-import-diffs')).toBeNull()
  })

  it('gates AutomationWorkspacePanel behind advancedMode, reveals matched search rows, and organizes Overview & Diagnostics tabs', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<AutomationWorkspacePanel matchingIds={null} />)

    await waitFor(() =>
      expect(screen.getByTestId('automation-advanced-mode-hint')).toBeInTheDocument()
    )
    expect(screen.queryByTestId('automation-workspace-panel')).toBeNull()
    expect(screen.queryByTestId('automation-workspace-dry-run')).toBeNull()

    // Search bypass reveals matched Automation row even with advancedMode off
    rerender(<AutomationWorkspacePanel matchingIds={new Set(['automation-workspace-dry-run'])} />)
    expect(screen.getByTestId('automation-workspace-dry-run')).toBeInTheDocument()
    expect(screen.queryByTestId('automation-advanced-mode-hint')).toBeNull()

    // Enabling advancedMode exposes scannable Overview cards, tooltips, and Feedback & Conflicts tab
    act(() => {
      useSettingsStore.setState({ advancedMode: true })
    })
    rerender(<AutomationWorkspacePanel matchingIds={null} />)

    expect(screen.getByTestId('automation-workspace-panel')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Connections information' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mappings information' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Looks & Arm State information' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Sequences & Arm State information' })
    ).toBeInTheDocument()
    expect(screen.getByText('1 conflict(s)')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Feedback & Conflicts/ }))
    expect(screen.getByTestId('automation-workspace-feedback')).toHaveTextContent('Live status')
    expect(screen.getByTestId('automation-workspace-conflicts')).toHaveTextContent('Port overlap')
  })

  it('polishes ShortcutsSection header copy and uses standardized text-xs / text-2xs typography', () => {
    const { container } = render(
      <ToastProvider>
        <ShortcutsSection matchingIds={null} />
      </ToastProvider>
    )

    expect(
      screen.getByText(
        'Rebind keyboard actions. Click a binding, then press keys; press Esc to cancel.'
      )
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Custom Keyboard Shortcuts information' })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restore Defaults' })).toBeInTheDocument()

    // No tiny text-[9px] or text-[10px] sub-scale typography remains in ShortcutsSection
    expect(container.querySelector('.text-\\[9px\\]')).toBeNull()
    expect(container.querySelector('.text-\\[10px\\]')).toBeNull()
  })

  it('keeps Pairing visible when search matchingIds isolates local-control-pairing (UI-27)', () => {
    render(
      <ToastProvider>
        <LocalControlSection matchingIds={new Set(['local-control-pairing'])} />
      </ToastProvider>
    )

    expect(screen.getByText('Pairing')).toBeInTheDocument()
    expect(screen.queryByText('Enable local control API')).toBeNull()
  })
})
