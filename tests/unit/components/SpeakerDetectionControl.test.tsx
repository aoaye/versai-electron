import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SpeakerDetectionControl } from '@/components/settings/sections/SpeakerDetectionControl'
import { SettingsHub } from '@/components/settings/SettingsHub'
import { resolveSettingsSearch } from '@/components/settings/settingsSearch'
import { SpeakerDetectionPrompt } from '@/components/serviceReview/SpeakerDetectionPrompt'
import { useAppMenuActions } from '@/hooks/useAppMenuActions'
import { useSettingsStore } from '@/stores/settingsStore'
import { useSpeakerPackStore } from '@/stores/speakerPackStore'

const missing = { success: true, data: { installed: false, bytes: 58000000, progress: null } }
const ready = { success: true, data: { ...missing.data, installed: true } }
const update = jest.fn()
const getPackStatus = jest.fn()
const installPack = jest.fn()

beforeEach(() => {
  jest.resetAllMocks()
  useSpeakerPackStore.setState({ status: null, error: null, installing: false })
  useSettingsStore.setState({ speakerDetectionEnabled: false })
  getPackStatus.mockResolvedValue(missing)
  Object.assign(window, {
    api: {
      app: { onMenuAction: () => jest.fn() },
      settings: { update },
      speakerDiarization: { getPackStatus, installPack }
    }
  })
})

function DeepLink(): React.JSX.Element {
  const [row, open] = useState<string>()
  useAppMenuActions({
    onOpenSettings: open,
    onOpenHelp: jest.fn(),
    onCheckUpdates: jest.fn(),
    onNewProject: jest.fn(),
    onOpenProject: jest.fn(),
    onSaveProject: jest.fn()
  })
  return (
    <>
      <SpeakerDetectionPrompt hasRecording />
      <SettingsHub
        isOpen={Boolean(row)}
        initialRow={row}
        onClose={jest.fn()}
        screens={[]}
        onOpenRecent={jest.fn()}
      />
    </>
  )
}

it('opens and focuses the indexed Audio row from review without starting a download', async () => {
  expect(resolveSettingsSearch('speaker detection').section).toBe('audio')
  render(<DeepLink />)
  fireEvent.click(await screen.findByText('Open Settings'))
  await waitFor(() =>
    expect(screen.getByRole('switch', { name: 'Speaker detection' })).toHaveFocus()
  )
  expect(await screen.findByText(/Download speaker pack/)).toBeInTheDocument()
  expect(installPack).not.toHaveBeenCalled()
})

it('only reflects confirmed consent and never installs on toggle', async () => {
  update.mockResolvedValueOnce({ success: false }).mockResolvedValueOnce({ success: true })
  render(<SpeakerDetectionControl />)
  const toggle = screen.getByRole('switch', { name: 'Speaker detection' })
  fireEvent.click(toggle)
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save')
  expect(toggle).not.toBeChecked()
  fireEvent.click(toggle)
  await waitFor(() => expect(toggle).toBeChecked())
  expect(update).toHaveBeenLastCalledWith({ speakerDetectionEnabled: true })
  expect(installPack).not.toHaveBeenCalled()
})

it('shows missing, failure, progress and ready states without enabling detection', async () => {
  let finish!: (result: typeof ready) => void
  installPack.mockRejectedValueOnce(new Error()).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve
    })
  )
  render(
    <>
      <SpeakerDetectionControl />
      <SpeakerDetectionPrompt hasRecording />
    </>
  )
  expect(await screen.findByText(/Optional speaker pack · Not installed/)).toBeInTheDocument()
  fireEvent.click(screen.getByText('Download speaker pack (58 MB)'))
  fireEvent.click(await screen.findByText('Retry download (58 MB)'))
  getPackStatus.mockResolvedValue({ success: true, data: { ...missing.data, progress: 0.6 } })
  await act(async () => useSpeakerPackStore.getState().refresh())
  expect(screen.getByText(/Optional speaker pack · Downloading… 60%/)).toBeInTheDocument()
  await act(async () => finish(ready))
  expect(screen.getByText('Speaker pack · Ready')).toBeInTheDocument()
  expect(update).not.toHaveBeenCalled()
})
