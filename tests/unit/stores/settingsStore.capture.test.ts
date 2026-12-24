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
  expect(useSettingsStore.getInitialState().voiceNavigationCuesEnabled).toBe(false)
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

it('stops voice cues immediately on a failed write and ignores an older pending enable', async () => {
  let resolveEnable!: (r: { success: boolean }) => void
  const update = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolveEnable = r
        })
    )
    .mockResolvedValue({ success: false })
  Object.defineProperty(window, 'api', { configurable: true, value: { settings: { update } } })
  useSettingsStore.setState({ voiceNavigationCuesEnabled: false })
  const store = useSettingsStore.getState()
  const pending = store.updateSettings({ voiceNavigationCuesEnabled: true })
  expect(useSettingsStore.getState().voiceNavigationCuesEnabled).toBe(false)
  useSettingsStore.setState({ voiceNavigationCuesEnabled: true })
  const stop = store.updateSettings({ voiceNavigationCuesEnabled: false })
  expect(useSettingsStore.getState().voiceNavigationCuesEnabled).toBe(false)
  await expect(stop).rejects.toThrow()
  resolveEnable({ success: true })
  await pending
  expect(useSettingsStore.getState().voiceNavigationCuesEnabled).toBe(false)
})

it.each(['refused', 'disconnected'])(
  'keeps voice cues off when loading preferences is %s',
  async (failure) => {
    const get = jest.fn()
    if (failure === 'refused') get.mockResolvedValue({ success: false })
    else get.mockRejectedValue(new Error('Disconnected'))
    const update = jest.fn().mockResolvedValue({ success: true })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: { settings: { get, update } }
    })
    useSettingsStore.setState({ voiceNavigationCuesEnabled: true })
    const pending = useSettingsStore.getState().loadSettings()
    expect(useSettingsStore.getState().voiceNavigationCuesEnabled).toBe(false)
    if (failure === 'refused') await pending
    else await expect(pending).rejects.toThrow('Disconnected')
    await useSettingsStore.getState().updateSettings({ audioCaptureEnabled: true })
    expect(useSettingsStore.getState().voiceNavigationCuesEnabled).toBe(false)
  }
)
