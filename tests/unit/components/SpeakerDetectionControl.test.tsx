import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SpeakerDetectionControl } from '@/components/settings/sections/SpeakerDetectionControl'
import { SettingsHub } from '@/components/settings/SettingsHub'
import { resolveSettingsSearch } from '@/components/settings/settingsSearch'
import { SpeakerDetectionPrompt } from '@/components/serviceReview/SpeakerDetectionPrompt'
import { useAppMenuActions } from '@/hooks/useAppMenuActions'
import { useSettingsStore } from '@/stores/settingsStore'
import { useSpeakerPackStore } from '@/stores/speakerPackStore'

const missing = { success: true, data: { installed: false, bytes: 39109202, progress: null } }
const ready = { success: true, data: { ...missing.data, installed: true } }
const update = jest.fn()
const getPackStatus = jest.fn()
const installPack = jest.fn()

beforeEach(() => {
  jest.resetAllMocks()
  useSpeakerPackStore.setState({ status: null, error: null, installing: false })
  useSettingsStore.setState({ speakerDetectionEnabled: false })
  getPackStatus.mockResolvedValue(ready)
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

it('opens and focuses the indexed Audio row showing built-in ready status with no download button', async () => {
  expect(resolveSettingsSearch('speaker detection').section).toBe('audio')
  render(<DeepLink />)
  fireEvent.click(await screen.findByText('Open Settings'))
  await waitFor(() =>
    expect(screen.getByRole('switch', { name: 'Speaker detection' })).toHaveFocus()
  )
  expect(await screen.findByText('Speaker detection · Built-in · Ready')).toBeInTheDocument()
  expect(screen.queryByText(/Download speaker pack/i)).toBeNull()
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

it('fails gracefully when bundled speaker detection files are missing and recovers on retry', async () => {
  getPackStatus.mockResolvedValue(missing)
  render(
    <>
      <SpeakerDetectionControl />
      <SpeakerDetectionPrompt hasRecording />
    </>
  )
  expect(
    await screen.findByText(
      /Built-in speaker detection files are missing or damaged\. Reinstall VersAI/
    )
  ).toBeInTheDocument()
  expect(screen.queryByText(/Download speaker pack/i)).toBeNull()
  getPackStatus.mockResolvedValue(ready)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Retry check' }))
  })
  expect(await screen.findByText('Speaker detection · Built-in · Ready')).toBeInTheDocument()
  expect(update).not.toHaveBeenCalled()
})
