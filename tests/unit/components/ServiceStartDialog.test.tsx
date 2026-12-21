/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ServiceStartDialog } from '../../../src/renderer/src/components/service/ServiceStartDialog'
import { useServiceStartPromptStore } from '../../../src/renderer/src/stores/serviceStartPromptStore'
import { useProductionPreflightStore } from '../../../src/renderer/src/stores/productionPreflightStore'
import { useServiceEventStore } from '../../../src/renderer/src/stores/serviceEventStore'
import { useServiceRecordingStore } from '../../../src/renderer/src/stores/serviceRecordingStore'
import { useSettingsStore } from '../../../src/renderer/src/stores'

jest.mock('../../../src/renderer/src/live/serviceLifecycle', () => ({
  startServiceSession: jest.fn().mockResolvedValue({
    id: 'run-1',
    title: 'Sunday Service',
    status: 'ACTIVE'
  })
}))

import { startServiceSession } from '../../../src/renderer/src/live/serviceLifecycle'

describe('ServiceStartDialog (UI-20)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useSettingsStore.setState({
      recordingEnabledDefault: false,
      promptBeforeAutoStartService: true,
      updateSettings: jest.fn().mockResolvedValue(undefined)
    })
    useServiceEventStore.setState({
      openRun: null,
      lastError: null
    })
    useServiceStartPromptStore.setState({
      open: false,
      trigger: null,
      pendingTitle: 'Sunday Service',
      pendingPlanId: 'plan-1',
      recordAudio: false,
      dontAskAgain: false,
      busy: false,
      error: null
    })
  })

  it('lets an operator name an unplanned service, rejects blank text and trims the saved title', async () => {
    const user = userEvent.setup()
    useServiceStartPromptStore.getState().openPrompt({ trigger: 'explicit', planId: null })
    render(<ServiceStartDialog />)
    const input = screen.getByRole('textbox', { name: 'Service title' })
    expect(input).toHaveValue('Untitled service')
    await user.clear(input)
    await user.type(input, '   ')
    expect(screen.getByTestId('service-start-confirm')).toBeDisabled()
    expect(await useServiceStartPromptStore.getState().confirm()).toBe(false)
    expect(startServiceSession).not.toHaveBeenCalled()
    await user.type(input, 'Evening rehearsal  ')
    await user.click(screen.getByTestId('service-start-confirm'))
    expect(startServiceSession).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Evening rehearsal', planId: null })
    )
  })

  it('toggles Also record audio to reveal recording consent disclosure and updates CTA label', async () => {
    const user = userEvent.setup()
    useServiceStartPromptStore.getState().openPrompt({
      trigger: 'explicit',
      title: 'Sunday Service',
      planId: 'plan-1'
    })

    render(<ServiceStartDialog />)

    expect(screen.queryByRole('textbox', { name: 'Service title' })).not.toBeInTheDocument()
    expect(screen.getByTestId('service-start-confirm')).toHaveTextContent('Start Service')
    expect(screen.queryByTestId('recording-policy-disclosure')).not.toBeInTheDocument()

    await user.click(screen.getByTestId('service-start-record-toggle'))

    expect(screen.getByTestId('service-start-confirm')).toHaveTextContent('Start & Record')
    const disclosure = screen.getByTestId('recording-policy-disclosure')
    expect(disclosure).toHaveTextContent(
      'Recordings are saved locally as compact .m4a audio under the app data folder and are never uploaded automatically.'
    )
    expect(screen.getByTestId('service-start-save-transcript')).toBeChecked()

    await user.click(screen.getByTestId('service-start-confirm'))
    expect(startServiceSession).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Sunday Service',
        planId: 'plan-1',
        startSource: 'EXPLICIT',
        record: true,
        transcriptRetentionMode: 'SAVE_LOCAL'
      })
    )
  })

  it('persists promptBeforeAutoStartService=false when Dont ask again is checked', async () => {
    const user = userEvent.setup()
    const updateSettings = jest.fn().mockResolvedValue(undefined)
    useSettingsStore.setState({ updateSettings })
    useServiceStartPromptStore.getState().openPrompt({
      trigger: 'auto-live',
      title: 'Sunday Service'
    })

    render(<ServiceStartDialog />)

    await user.click(screen.getByTestId('service-start-dont-ask-again'))
    await user.click(screen.getByTestId('service-start-confirm'))

    expect(updateSettings).toHaveBeenCalledWith({ promptBeforeAutoStartService: false })
    expect(startServiceSession).toHaveBeenCalledWith(
      expect.objectContaining({
        startSource: 'FIRST_LIVE',
        record: false
      })
    )
  })

  it('opens ProductionPreflightDialog from Review Preflight button', async () => {
    const user = userEvent.setup()
    const openAnytime = jest.fn().mockResolvedValue(undefined)
    useProductionPreflightStore.setState({ openAnytime })
    useServiceStartPromptStore.getState().openPrompt({
      trigger: 'explicit',
      title: 'Sunday Service'
    })

    render(<ServiceStartDialog />)
    await user.click(screen.getByTestId('service-start-review-preflight'))
    expect(openAnytime).toHaveBeenCalledTimes(1)
  })

  it('shows recording consent and calls startRecording when run is already ACTIVE on record-audio trigger', async () => {
    const user = userEvent.setup()
    const startRecording = jest.fn().mockResolvedValue(true)
    useServiceEventStore.setState({
      openRun: { id: 'run-active', title: 'Sunday Service', status: 'ACTIVE' } as never
    })
    useServiceRecordingStore.setState({ startRecording })
    useSettingsStore.setState({ promptBeforeAutoStartService: false })

    useServiceStartPromptStore.getState().openPrompt({
      trigger: 'record-audio',
      defaultRecord: true
    })

    render(<ServiceStartDialog />)
    expect(screen.getByTestId('recording-policy-disclosure')).toBeInTheDocument()
    expect(screen.queryByTestId('service-start-dont-ask-again')).not.toBeInTheDocument()
    expect(screen.getByTestId('service-start-confirm')).toHaveTextContent('Start recording')

    await user.click(screen.getByTestId('service-start-confirm'))
    expect(startRecording).toHaveBeenCalledWith(true)
    expect(startServiceSession).not.toHaveBeenCalled()
  })
})
