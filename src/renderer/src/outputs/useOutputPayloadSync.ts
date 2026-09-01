import { useEffect } from 'react'
import {
  buildAudiencePayload,
  buildStagePayload,
  buildStreamPayload,
  type OutputSnapshot
} from '../utils/outputPayloads'
import { resolveContentTypeForCue } from '../../../shared/displayTemplates'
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
        scriptureVerseLayout,
        churchLogoPath,
        defaultPresentationFont,
        outputs,
        displayTemplates,
        displayTemplateAssignments,
        stageProfiles,
        secondaryTranslationId
      } = useSettingsStore.getState()
      const { liveId, items } = useServiceFlowStore.getState()
      const liveItem = liveId ? items.find((item) => item.id === liveId) : undefined
      const liveSlide = liveSlides.find((slide) => slide.id === liveSlideId) ?? liveSlides[0]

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
        scriptureVerseLayout,
        churchLogoPath,
        defaultPresentationFont,
        outputs,
        displayTemplates,
        displayTemplateAssignments,
        stageProfiles,
        secondaryTranslationId,
        currentTime: new Date(),
        liveContentType: resolveContentTypeForCue({
          itemType: liveItem?.type,
          slide: liveSlide
        }),
        itemNotes: liveItem?.notes ?? null,
        slideNotes: liveSlide?.notes ?? null
        // serviceElapsedMs: StageApp polls ServiceClock locally (avoids 1Hz all-output resync)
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
