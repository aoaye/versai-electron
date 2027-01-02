/** @jest-environment jsdom */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StageMessagePopover } from '../../../src/renderer/src/components/workspace/StageMessagePopover'
import { useSettingsStore } from '../../../src/renderer/src/stores'
import {
  applyStageRuntimeSnapshot,
  useStageRuntimeStore
} from '../../../src/renderer/src/stores/stageRuntimeStore'
import { defaultStageProfileLibrary } from '../../../src/shared/stageProfiles'

describe('StageMessagePopover (UI-23)', () => {
  beforeEach(() => {
    useSettingsStore.setState({
      stageProfiles: defaultStageProfileLibrary()
    })
    applyStageRuntimeSnapshot({
      countdown: { status: 'idle', durationSec: 0, remainingMs: 0 },
      countdownDisplay: { isActive: false, secondsLeft: 0, state: 'idle' },
      message: null,
      serviceMs: null,
      updatedAtMs: 0
    })
  })

  it('opens popover, posts a message to all profiles, displays active message state, and clears it', async () => {
    const user = userEvent.setup()
    const applyMessage = jest.fn().mockImplementation(async (cmd) => ({
      success: true,
      data: {
        countdown: { status: 'idle', durationSec: 0, remainingMs: 0 },
        countdownDisplay: { isActive: false, secondsLeft: 0, state: 'idle' },
        message:
          cmd.type === 'post'
            ? {
                id: 'msg-1',
                text: cmd.text,
                priority: 1,
                targetProfileIds: cmd.targetProfileIds,
                createdAtServiceMs: 100
              }
            : null,
        serviceMs: 100,
        updatedAtMs: 100
      }
    }))
    ;(window as unknown as { api: unknown }).api = {
      stageRuntime: { applyMessage }
    }
    const onNotify = jest.fn()

    render(<StageMessagePopover onNotify={onNotify} />)

    await user.click(screen.getByTestId('stage-message-popover-trigger'))
    const postBtn = screen.getByRole('button', { name: 'Post message' }) as HTMLButtonElement
    expect(postBtn.disabled).toBe(true)

    const textarea = screen.getByLabelText('Stage message text')
    fireEvent.change(textarea, { target: { value: 'Wrap up in 2 mins' } })
    expect(postBtn.disabled).toBe(false)

    await user.click(postBtn)
    await waitFor(() =>
      expect(applyMessage).toHaveBeenCalledWith({
        type: 'post',
        text: 'Wrap up in 2 mins',
        targetProfileIds: 'all',
        expiresInSec: 120
      })
    )
    expect(onNotify).toHaveBeenCalledWith('Stage message posted', 'success')
    expect(screen.getByTestId('stage-message-active-banner').textContent).toContain(
      'Wrap up in 2 mins'
    )
    expect(useStageRuntimeStore.getState().message?.text).toBe('Wrap up in 2 mins')

    await user.click(screen.getByRole('button', { name: 'Clear' }))
    await waitFor(() => expect(applyMessage).toHaveBeenCalledWith({ type: 'clear' }))
    expect(onNotify).toHaveBeenCalledWith('Stage messages cleared', 'success')
    expect(screen.queryByTestId('stage-message-active-banner')).toBeNull()
  })

  it('warns when custom target selection has zero profiles selected or stageRuntime API is missing', async () => {
    const user = userEvent.setup()
    const applyMessage = jest.fn().mockResolvedValue({ success: false, error: { message: 'Boom' } })
    ;(window as unknown as { api: unknown }).api = {
      stageRuntime: { applyMessage }
    }
    const onNotify = jest.fn()

    render(<StageMessagePopover onNotify={onNotify} />)

    await user.click(screen.getByTestId('stage-message-popover-trigger'))
    await user.click(screen.getByRole('switch', { name: 'Target all Stage profiles' }))

    fireEvent.change(screen.getByLabelText('Stage message text'), {
      target: { value: 'Mic 2 muted' }
    })
    await user.click(screen.getByRole('button', { name: 'Post message' }))
    expect(onNotify).toHaveBeenCalledWith('Select at least one Stage profile', 'warning')
    expect(applyMessage).not.toHaveBeenCalled()

    await user.click(screen.getByRole('switch', { name: 'Target all Stage profiles' }))
    await user.click(screen.getByRole('button', { name: 'Post message' }))
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Boom', 'danger'))
    ;(window as unknown as { api: unknown }).api = {}
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(onNotify).toHaveBeenCalledWith('Stage runtime is unavailable in this session', 'warning')
  })

  it('targets selected profiles, ignores deleted profile IDs, submits on Ctrl+Enter, handles rejections, and updates active banner (UI-23)', async () => {
    const user = userEvent.setup()
    const profiles = defaultStageProfileLibrary()
    const targetProfile = profiles.profiles[0]!
    let counter = 0
    const applyMessage = jest.fn().mockImplementation(async (cmd) => ({
      success: true,
      data: {
        countdown: { status: 'idle', durationSec: 0, remainingMs: 0 },
        countdownDisplay: { isActive: false, secondsLeft: 0, state: 'idle' },
        message:
          cmd.type === 'post'
            ? {
                id: `msg-${++counter}`,
                text: cmd.text,
                priority: 1,
                targetProfileIds: cmd.targetProfileIds,
                createdAtServiceMs: 200
              }
            : null,
        serviceMs: 200,
        updatedAtMs: 200
      }
    }))
    ;(window as unknown as { api: unknown }).api = {
      stageRuntime: { applyMessage }
    }
    const onNotify = jest.fn()

    render(<StageMessagePopover onNotify={onNotify} />)
    await user.click(screen.getByTestId('stage-message-popover-trigger'))
    await user.click(screen.getByRole('switch', { name: 'Target all Stage profiles' }))
    await user.click(screen.getByRole('switch', { name: `Target ${targetProfile.name}` }))

    const textarea = screen.getByLabelText('Stage message text')
    fireEvent.change(textarea, { target: { value: 'First targeted alert' } })
    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true })

    await waitFor(() =>
      expect(applyMessage).toHaveBeenCalledWith({
        type: 'post',
        text: 'First targeted alert',
        targetProfileIds: [targetProfile.id],
        expiresInSec: 120
      })
    )
    expect(screen.getByTestId('stage-message-active-banner').textContent).toContain(
      'First targeted alert'
    )

    // Replacing live message with Ctrl+Enter updates the active banner
    fireEvent.change(textarea, { target: { value: 'Replacement alert' } })
    fireEvent.keyDown(textarea, { key: 'Enter', metaKey: true })
    await waitFor(() =>
      expect(screen.getByTestId('stage-message-active-banner').textContent).toContain(
        'Replacement alert'
      )
    )

    // Rejected IPC call reports danger toast and resets submitting state
    applyMessage.mockRejectedValueOnce(new Error('IPC lost'))
    fireEvent.change(textarea, { target: { value: 'Failing alert' } })
    await user.click(screen.getByRole('button', { name: 'Post message' }))
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith('Failed to post stage message', 'danger')
    )

    // Removing the previously selected profile filters stale target IDs safely
    const callsBeforeStale = applyMessage.mock.calls.length
    act(() => {
      useSettingsStore.setState({
        stageProfiles: {
          ...profiles,
          profiles: profiles.profiles.filter((p) => p.id !== targetProfile.id)
        }
      })
    })
    fireEvent.change(textarea, { target: { value: 'Stale target alert' } })
    await user.click(screen.getByRole('button', { name: 'Post message' }))
    expect(onNotify).toHaveBeenCalledWith('Select at least one Stage profile', 'warning')
    expect(applyMessage).toHaveBeenCalledTimes(callsBeforeStale)
  })

  it('warns when a targeted profile lacks a visible operator_message widget (refinement 40)', async () => {
    const user = userEvent.setup()
    const applyMessage = jest.fn().mockResolvedValue({
      success: true,
      data: {
        revision: 4,
        timer: { status: 'idle', durationSec: 300, remainingSec: 300, endsAtMs: null, label: '' },
        message: {
          id: 'm4',
          text: 'Check mic',
          targetProfileIds: ['builtin:speaker'],
          createdAtMs: 1000,
          expiresAtMs: 121000
        }
      }
    })
    ;(window as unknown as { api: unknown }).api = { stageRuntime: { applyMessage } }
    useSettingsStore.setState({
      stageProfiles: {
        ...useSettingsStore.getState().stageProfiles,
        activeProfileId: 'builtin:speaker'
      }
    })
    const onNotify = jest.fn()

    render(<StageMessagePopover onNotify={onNotify} />)
    await user.click(screen.getByTestId('stage-message-popover-trigger'))
    fireEvent.change(screen.getByLabelText('Stage message text'), {
      target: { value: 'Check mic' }
    })
    await user.click(screen.getByRole('button', { name: 'Post message' }))
    await waitFor(() =>
      expect(onNotify).toHaveBeenCalledWith(
        'Stage message posted, but Speaker has no visible Operator Message widget.',
        'warning'
      )
    )
  })
})
