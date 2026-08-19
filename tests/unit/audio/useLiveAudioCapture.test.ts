import {
  isLiveAudioCaptureCancelled,
  selectedDeviceIdAfterStart,
  shouldApplySuccessfulStart,
  shouldStopCancelledStart
} from '../../../src/renderer/src/audio/captureStartFollowUp'
import {
  shouldApplyDeviceListResult,
  shouldReplaceDeviceList,
  shouldResetMissingInputDevice,
  shouldRestartCaptureAfterDeviceListChange,
  shouldSkipRedundantCaptureStart,
  shouldStopCaptureAfterDeviceListChange
} from '../../../src/renderer/src/audio/missingInputDevice'

describe('shouldResetMissingInputDevice', () => {
  it('does not clear a saved device when a granted enumerate is empty', () => {
    expect(
      shouldResetMissingInputDevice({
        selectedId: 'mic-1',
        devices: [],
        permission: 'granted'
      })
    ).toBe(false)
  })

  it('does not clear a saved device before permission produces identifiable ids', () => {
    expect(
      shouldResetMissingInputDevice({
        selectedId: 'mic-1',
        devices: [{ deviceId: '', label: 'Microphone', groupId: '' }],
        permission: 'unknown'
      })
    ).toBe(false)
  })

  it('clears when an identifiable list no longer includes the selection', () => {
    expect(
      shouldResetMissingInputDevice({
        selectedId: 'mic-1',
        devices: [{ deviceId: 'mic-2', label: 'Mixer', groupId: 'g' }],
        permission: 'unknown'
      })
    ).toBe(true)
  })
})

describe('capture start follow-up', () => {
  it('stops a cancelled start only when it still owns the generation', () => {
    expect(shouldStopCancelledStart(true, 3, 3)).toBe(true)
    expect(shouldStopCancelledStart(true, 2, 3)).toBe(false)
    expect(shouldStopCancelledStart(false, 3, 3)).toBe(false)
  })

  it('does not mark a superseded start as capturing', () => {
    expect(
      shouldApplySuccessfulStart({
        cancelled: false,
        started: true,
        resultGeneration: 1,
        currentGeneration: 2,
        isRunning: true
      })
    ).toBe(false)
    expect(
      shouldApplySuccessfulStart({
        cancelled: true,
        started: true,
        resultGeneration: 2,
        currentGeneration: 2,
        isRunning: true
      })
    ).toBe(false)
    expect(
      shouldApplySuccessfulStart({
        cancelled: false,
        started: true,
        resultGeneration: 2,
        currentGeneration: 2,
        isRunning: false
      })
    ).toBe(false)
    expect(
      shouldApplySuccessfulStart({
        cancelled: false,
        started: true,
        resultGeneration: 2,
        currentGeneration: 2,
        isRunning: true
      })
    ).toBe(true)
  })

  it('treats unmount and a disabled toggle as cancelled', () => {
    expect(isLiveAudioCaptureCancelled({ unmounted: true, enabled: true })).toBe(true)
    expect(isLiveAudioCaptureCancelled({ unmounted: false, enabled: false })).toBe(true)
    expect(isLiveAudioCaptureCancelled({ unmounted: false, enabled: true })).toBe(false)
  })

  it('clears the picker after an overconstrained fallback to the default device', () => {
    expect(
      selectedDeviceIdAfterStart({
        fallbackToDefault: true,
        selectedId: 'mic-1',
        devices: [{ deviceId: 'mic-2', label: 'Mixer', groupId: 'g' }],
        permission: 'granted'
      })
    ).toBe('')
  })

  it('leaves a missing id unchanged when a granted enumerate is empty', () => {
    expect(
      selectedDeviceIdAfterStart({
        fallbackToDefault: false,
        selectedId: 'mic-1',
        devices: [],
        permission: 'granted'
      })
    ).toBeUndefined()
  })
})

describe('shouldStopCaptureAfterDeviceListChange', () => {
  it('does not treat a transient empty enumerate as a disconnect', () => {
    expect(
      shouldStopCaptureAfterDeviceListChange({
        isCapturing: true,
        selectedId: '',
        devices: []
      })
    ).toBe(false)
  })

  it('stops when the selected device disappears from a non-empty list', () => {
    expect(
      shouldStopCaptureAfterDeviceListChange({
        isCapturing: true,
        selectedId: 'mic-1',
        devices: [{ deviceId: 'mic-2', label: 'Mixer', groupId: 'g' }]
      })
    ).toBe(true)
  })

  it('leaves a default-device capture running while another input remains', () => {
    expect(
      shouldStopCaptureAfterDeviceListChange({
        isCapturing: true,
        selectedId: '',
        devices: [{ deviceId: 'mic-2', label: 'Mixer', groupId: 'g' }]
      })
    ).toBe(false)
  })
})

describe('shouldRestartCaptureAfterDeviceListChange', () => {
  it('restarts enabled capture when inputs return after a disconnect', () => {
    expect(
      shouldRestartCaptureAfterDeviceListChange({
        enabled: true,
        isRunning: false,
        permission: 'granted',
        devices: [{ deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }]
      })
    ).toBe(true)
    expect(
      shouldRestartCaptureAfterDeviceListChange({
        enabled: true,
        isRunning: false,
        permission: 'unknown',
        devices: [{ deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }]
      })
    ).toBe(true)
  })

  it('does not restart while permission is denied or capture is already running', () => {
    expect(
      shouldRestartCaptureAfterDeviceListChange({
        enabled: true,
        isRunning: false,
        permission: 'denied',
        devices: [{ deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }]
      })
    ).toBe(false)
    expect(
      shouldRestartCaptureAfterDeviceListChange({
        enabled: true,
        isRunning: true,
        permission: 'granted',
        devices: [{ deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }]
      })
    ).toBe(false)
  })
})

describe('shouldSkipRedundantCaptureStart', () => {
  it('skips a restart when capture is already running on the desired device', () => {
    expect(
      shouldSkipRedundantCaptureStart({
        enabled: true,
        isRunning: true,
        desiredDeviceId: '',
        desiredProcessing: true,
        appliedDeviceId: '',
        appliedProcessing: true
      })
    ).toBe(true)
  })

  it('does not skip when the operator picks a different device or processing', () => {
    expect(
      shouldSkipRedundantCaptureStart({
        enabled: true,
        isRunning: true,
        desiredDeviceId: 'mic-1',
        desiredProcessing: true,
        appliedDeviceId: '',
        appliedProcessing: true
      })
    ).toBe(false)
  })
})

describe('shouldApplyDeviceListResult', () => {
  it('ignores a stale enumerate that finishes after a newer list', () => {
    expect(shouldApplyDeviceListResult(1, 2)).toBe(false)
    expect(shouldApplyDeviceListResult(2, 2)).toBe(true)
  })
})

describe('shouldReplaceDeviceList', () => {
  it('does not replace a labeled list with a pre-permission empty enumerate', () => {
    expect(
      shouldReplaceDeviceList({
        next: [],
        current: [{ deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }]
      })
    ).toBe(false)
  })

  it('replaces an empty list once device ids are available', () => {
    expect(
      shouldReplaceDeviceList({
        next: [{ deviceId: 'mic-1', label: 'Pulpit', groupId: 'g' }],
        current: []
      })
    ).toBe(true)
  })
})
