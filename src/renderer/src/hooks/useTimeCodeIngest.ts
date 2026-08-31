import { useEffect, useRef } from 'react'
import { audioCaptureService } from '../audio/audioCaptureService'
import { LtcProvider } from '../timeCode/ltcProvider'
import { MtcProvider } from '../timeCode/mtcProvider'
import { TimeCodeIngestController } from '../timeCode/timeCodeIngestController'
import { useAudioCaptureStore } from '../stores/audioCaptureStore'
import { useSettingsStore } from '../stores/settingsStore'
import { useTimeCodeDiagnosticsStore } from '../stores/timeCodeDiagnosticsStore'

/**
 * Orchestrates the time-code ingest pipeline (VRS-175).
 *
 * The hook owns one `TimeCodeIngestController` per provider (LTC + MTC) and
 * gates provider startup on the relevant settings + live capture state. It
 * never imports slide, media, or go-live modules: nothing here can advance
 * slides or seek media. The controller is the sole owner of service-clock
 * mapping segments and it only writes to `window.api.serviceClock`.
 *
 * LTC wiring notes:
 *  - LTC reuses the live capture worklet's per-channel tap. We never open a
 *    second `getUserMedia` stack for LTC; the operator picks a channel index
 *    within the live input.
 *  - `ltcAudioDeviceId`, when set, acts as a strict filter: if it differs
 *    from the currently captured device, the provider is marked
 *    DISCONNECTED rather than silently ingesting frames from a device the
 *    operator did not select.
 *  - When capture is off but LTC is on, the provider is DISCONNECTED. It is
 *    the operator's responsibility to enable capture as well.
 */
const SERVICE_CLOCK_POLL_MS = 500

export function useTimeCodeIngest(): void {
  const ltcEnabled = useSettingsStore((s) => s.ltcEnabled)
  const ltcChannelIndex = useSettingsStore((s) => s.ltcChannelIndex)
  const ltcExpectedFrameRate = useSettingsStore((s) => s.ltcExpectedFrameRate)
  const mtcEnabled = useSettingsStore((s) => s.mtcEnabled)
  const mtcMidiPortId = useSettingsStore((s) => s.mtcMidiPortId)
  const mtcExpectedFrameRate = useSettingsStore((s) => s.mtcExpectedFrameRate)
  const timeCodeFreewheelMs = useSettingsStore((s) => s.timeCodeFreewheelMs)
  const timeCodeUserOffsetUs = useSettingsStore((s) => s.timeCodeUserOffsetUs)
  const timeCodeDiagnosticsEnabled = useSettingsStore((s) => s.timeCodeDiagnosticsEnabled)
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const audioInputDeviceId = useSettingsStore((s) => s.audioInputDeviceId)
  const ltcAudioDeviceId = useSettingsStore((s) => s.ltcAudioDeviceId)
  const isCapturing = useAudioCaptureStore((s) => s.isCapturing)

  const ltcControllerRef = useRef<TimeCodeIngestController | null>(null)
  const mtcControllerRef = useRef<TimeCodeIngestController | null>(null)

  useEffect(() => {
    if (!ltcEnabled) {
      useTimeCodeDiagnosticsStore.getState().resetProvider('LTC')
      return
    }
    const controller = new TimeCodeIngestController({
      provider: 'LTC',
      freewheelMs: timeCodeFreewheelMs,
      userOffsetUs: timeCodeUserOffsetUs,
      expectedFrameRateKey: ltcExpectedFrameRate
    })
    controller.start(100)
    ltcControllerRef.current = controller
    const unsubscribe = controller.onDiagnostics((diag) => {
      useTimeCodeDiagnosticsStore.getState().setLtc(diag)
    })
    return () => {
      unsubscribe()
      void controller.disable()
      controller.stop()
      if (ltcControllerRef.current === controller) ltcControllerRef.current = null
      useTimeCodeDiagnosticsStore.getState().resetProvider('LTC')
    }
    // Recreate the controller only when the LTC enable flag flips; runtime
    // parameter changes (freewheel/offset/expected rate) go through the
    // updateSettings effect below so the FSM does not lose lock state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ltcEnabled])

  useEffect(() => {
    ltcControllerRef.current?.updateSettings({
      freewheelMs: timeCodeFreewheelMs,
      userOffsetUs: timeCodeUserOffsetUs,
      expectedFrameRateKey: ltcExpectedFrameRate
    })
  }, [timeCodeFreewheelMs, timeCodeUserOffsetUs, ltcExpectedFrameRate])

  useEffect(() => {
    if (!ltcEnabled) return
    const controller = ltcControllerRef.current
    if (!controller) return

    const captureDeviceId = audioInputDeviceId || ''
    const ltcDeviceMatches = !ltcAudioDeviceId || ltcAudioDeviceId === captureDeviceId
    const canRun = audioCaptureEnabled && isCapturing && ltcDeviceMatches

    if (!canRun) {
      // We deliberately do NOT open a second capture stack for LTC. When the
      // operator's LTC device filter disagrees with the active capture
      // device, or capture is off, the LTC path is inert and diagnostics
      // report DISCONNECTED. The user must reconcile the two devices.
      audioCaptureService.setLtcChannelIndex(-1)
      void controller.markDisconnected()
      return
    }

    const sampleRate = audioCaptureService.nativeSampleRate
    if (!sampleRate) {
      void controller.markDisconnected()
      return
    }

    audioCaptureService.setLtcChannelIndex(ltcChannelIndex)
    const provider = new LtcProvider({
      controller,
      sourceId: `${captureDeviceId || 'default'}:ch${ltcChannelIndex}`,
      sampleRate
    })
    provider.enable()
    const unsubscribeSamples = audioCaptureService.onLtcSamples((sample) => {
      if (sample.channelIndex !== ltcChannelIndex) return
      provider.push(sample.samples, sample.arrivedAtWallMs)
    })
    return () => {
      unsubscribeSamples()
      provider.disable()
      audioCaptureService.setLtcChannelIndex(-1)
    }
  }, [
    ltcEnabled,
    audioCaptureEnabled,
    isCapturing,
    audioInputDeviceId,
    ltcAudioDeviceId,
    ltcChannelIndex
  ])

  useEffect(() => {
    if (!mtcEnabled) {
      useTimeCodeDiagnosticsStore.getState().resetProvider('MTC')
      return
    }
    const controller = new TimeCodeIngestController({
      provider: 'MTC',
      freewheelMs: timeCodeFreewheelMs,
      userOffsetUs: timeCodeUserOffsetUs,
      expectedFrameRateKey: mtcExpectedFrameRate
    })
    controller.start(100)
    mtcControllerRef.current = controller
    const unsubscribe = controller.onDiagnostics((diag) => {
      useTimeCodeDiagnosticsStore.getState().setMtc(diag)
    })
    return () => {
      unsubscribe()
      void controller.disable()
      controller.stop()
      if (mtcControllerRef.current === controller) mtcControllerRef.current = null
      useTimeCodeDiagnosticsStore.getState().resetProvider('MTC')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mtcEnabled])

  useEffect(() => {
    mtcControllerRef.current?.updateSettings({
      freewheelMs: timeCodeFreewheelMs,
      userOffsetUs: timeCodeUserOffsetUs,
      expectedFrameRateKey: mtcExpectedFrameRate
    })
  }, [timeCodeFreewheelMs, timeCodeUserOffsetUs, mtcExpectedFrameRate])

  useEffect(() => {
    if (!mtcEnabled) return
    const controller = mtcControllerRef.current
    if (!controller) return

    if (!mtcMidiPortId) {
      void controller.markDisconnected()
      return
    }

    const provider = new MtcProvider({ controller, midiPortId: mtcMidiPortId })
    void provider.enable(mtcMidiPortId)
    return () => {
      provider.disable()
    }
  }, [mtcEnabled, mtcMidiPortId])

  useEffect(() => {
    if (!ltcEnabled && !mtcEnabled && !timeCodeDiagnosticsEnabled) return
    let cancelled = false
    const setter = useTimeCodeDiagnosticsStore.getState().setServiceClock
    const tick = async (): Promise<void> => {
      try {
        const res = await window.api?.serviceClock?.getSnapshot?.()
        if (cancelled) return
        if (res?.success && res.data) setter(res.data)
      } catch {
        // Best effort — mapping/diagnostics simply reflect the last snapshot.
      }
    }
    void tick()
    const id = window.setInterval(() => {
      void tick()
    }, SERVICE_CLOCK_POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [ltcEnabled, mtcEnabled, timeCodeDiagnosticsEnabled])
}
