/** @jest-environment jsdom */
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

it.each([true, false])('leaves the mic off if saving capture=%s fails', async (enabled) => {
  const update = jest
    .fn()
    .mockResolvedValueOnce({ success: false, error: { message: 'Cannot save' } })
    .mockRejectedValueOnce(new Error('Disconnected'))
  Object.defineProperty(window, 'api', { configurable: true, value: { settings: { update } } })
  for (const reason of ['Cannot save', 'Disconnected']) {
    useSettingsStore.setState({ audioCaptureEnabled: !enabled })
    await expect(
      useSettingsStore.getState().updateSettings({ audioCaptureEnabled: enabled })
    ).rejects.toThrow(reason)
    expect(useSettingsStore.getState().audioCaptureEnabled).toBe(false)
  }
})
it('restores live assistance choices if the operator settings write is refused', async () => {
  const update = jest.fn().mockResolvedValue({ success: false })
  Object.defineProperty(window, 'api', { configurable: true, value: { settings: { update } } })
  expect(useSettingsStore.getInitialState().voiceNavigationCuesEnabled).toBe(true)
  useSettingsStore.setState({ voiceNavigationCuesEnabled: false, lyricTrackingEnabled: true })
  await expect(
    useSettingsStore
      .getState()
      .updateSettings({ voiceNavigationCuesEnabled: true, lyricTrackingEnabled: false })
  ).rejects.toThrow('live assistance')
  expect(useSettingsStore.getState()).toMatchObject({
    voiceNavigationCuesEnabled: false,
    lyricTrackingEnabled: true
  })
})
