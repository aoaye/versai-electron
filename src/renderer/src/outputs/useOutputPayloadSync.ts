import { useEffect } from 'react'
import {
  buildAudiencePayload,
  buildStagePayload,
  buildStreamPayload,
  type OutputSnapshot
} from '../utils/outputPayloads'
import {
  useMediaStore,
  useOutputStore,
  usePresentationStore,
  useServiceFlowStore,
  useSettingsStore
} from '../stores'

export function useOutputPayloadSync(): void {
  useEffect(() => {
    const syncAudience = (): void => {
      const { isBlackout, isLogoOnly, isClear, liveOutputText } = useOutputStore.getState()
      const { liveBackgroundMedia, playback } = useMediaStore.getState()
      const { liveSlideId, liveSlides, isTimerActive, countdownTimeLeft } =
        usePresentationStore.getState()
      const {
        defaultTransition,
        defaultTransitionDuration,
        scriptureBackground,
        scriptureBackgroundCustomColor,
        scriptureFont,
        scriptureLayout,
        scriptureVerseLayout,
        churchLogoPath,
        defaultPresentationFont,
        outputs,
        secondaryTranslationId
      } = useSettingsStore.getState()

      const snapshot: OutputSnapshot = {
        isBlackout,
        isLogoOnly,
        isClear,
        liveOutputText,
        liveBackgroundMedia,
        playback,
        liveSlideId,
        liveSlides,
        isTimerActive,
        countdownTimeLeft,
        defaultTransition,
        defaultTransitionDuration,
        scriptureBackground,
        scriptureBackgroundCustomColor,
        scriptureFont,
        scriptureLayout,
        scriptureVerseLayout,
        churchLogoPath,
        defaultPresentationFont,
        outputs,
        secondaryTranslationId,
        currentTime: new Date()
      }

      window.api.audience.sendSyncPayload(buildAudiencePayload(snapshot))
      window.api.stage?.sendSyncPayload(buildStagePayload(snapshot))
      window.api.stream?.sendSyncPayload(buildStreamPayload(snapshot))
    }

    const unsubOutput = useOutputStore.subscribe(syncAudience)
    const unsubMedia = useMediaStore.subscribe(syncAudience)
    const unsubPres = usePresentationStore.subscribe(syncAudience)
    const unsubSettings = useSettingsStore.subscribe(syncAudience)
    const unsubFlow = useServiceFlowStore.subscribe(syncAudience)

    syncAudience()

    return () => {
      unsubOutput()
      unsubMedia()
      unsubPres()
      unsubSettings()
      unsubFlow()
    }
  }, [])
}
