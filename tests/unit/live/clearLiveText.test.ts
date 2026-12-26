/**
 * @jest-environment jsdom
 */
import type { ProjectSlide } from '../../../src/shared/types'
import {
  clearLiveText,
  hasLiveTextToClear,
  restoreLastClearedLive
} from '../../../src/renderer/src/live/clearLiveText'
import { useMediaStore } from '../../../src/renderer/src/stores/mediaStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useScriptureHistoryStore } from '../../../src/renderer/src/stores/scriptureHistoryStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useStageRuntimeStore } from '../../../src/renderer/src/stores/stageRuntimeStore'

const scriptureSlide: ProjectSlide = {
  id: 'scr-1',
  text: 'For God so loved the world...',
  order: 0,
  generatedContentType: 'scripture',
  scripture: {
    primary: {
      translationId: 'KJV',
      translationLabel: 'KJV',
      reference: 'John 3:16',
      text: 'For God so loved the world...',
      bookName: 'John',
      chapter: 3,
      verseStart: 16,
      verseEnd: 16
    }
  }
}

const nextScriptureSlide: ProjectSlide = {
  id: 'scr-2',
  text: 'The Lord is my shepherd.',
  order: 0,
  generatedContentType: 'scripture',
  scripture: {
    primary: {
      translationId: 'KJV',
      translationLabel: 'KJV',
      reference: 'Psalm 23:1',
      text: 'The Lord is my shepherd.',
      bookName: 'Psalms',
      chapter: 23,
      verseStart: 1,
      verseEnd: 1
    }
  }
}

const songSlide: ProjectSlide = {
  id: 'song-1',
  text: 'Amazing grace how sweet the sound\nThat saved a wretch like me',
  order: 0,
  generatedContentType: 'song'
}

describe('VRS-467 clearLiveText & restoreLastClearedLive', () => {
  beforeEach(() => {
    usePresentationStore.setState({
      transientPreviewSlides: [],
      activeSlideId: '',
      liveSlides: [],
      liveSlideId: '',
      lyricStep: 0,
      previewSource: null,
      liveTakenFrom: null,
      autoAdvanceTimeoutId: null
    })
    useOutputStore.setState({
      outputMode: 'live',
      isBlackout: false,
      isLogoOnly: false,
      isClear: false,
      isFrozen: false,
      frozenSnapshot: null,
      lastClearedLive: null,
      liveOutputText: '',
      publicLayersActive: true
    })
    useMediaStore.setState({
      liveBackgroundMedia: 'local-file:///bg/loop.mp4',
      previewBackgroundMedia: 'local-file:///bg/preview.mp4'
    })
    useServiceFlowStore.setState({
      activeId: 'svc-preview',
      liveId: 'svc-live'
    })
    useStageRuntimeStore.setState({
      countdownDisplay: {
        isActive: true,
        secondsLeft: 180,
        formatted: '03:00',
        isOvertime: false,
        warningLevel: 'none',
        label: 'Sermon'
      } as unknown as ReturnType<typeof useStageRuntimeStore.getState>['countdownDisplay']
    })
    useScriptureHistoryStore.getState().reset()
  })

  it('clears live text once, preserves background/timers/overlays, and does not toggle back on second clear', () => {
    usePresentationStore.setState({
      liveSlides: [scriptureSlide],
      liveSlideId: scriptureSlide.id
    })
    useOutputStore.setState({ liveOutputText: scriptureSlide.text })
    useScriptureHistoryStore.getState().setPreStagedNextRef('John 3:17')

    expect(
      hasLiveTextToClear({
        liveSlides: [scriptureSlide],
        liveSlideId: scriptureSlide.id,
        liveOutputText: scriptureSlide.text
      })
    ).toBe(true)

    expect(clearLiveText()).toBe(true)

    expect(usePresentationStore.getState().liveSlides).toEqual([])
    expect(usePresentationStore.getState().liveSlideId).toBe('')
    expect(useOutputStore.getState().liveOutputText).toBe('')
    expect(useOutputStore.getState().outputMode).toBe('live')
    expect(useOutputStore.getState().isClear).toBe(false)
    expect(useOutputStore.getState().publicLayersActive).toBe(true)
    expect(useMediaStore.getState().liveBackgroundMedia).toBe('local-file:///bg/loop.mp4')
    expect(useStageRuntimeStore.getState().countdownDisplay.isActive).toBe(true)
    expect(useScriptureHistoryStore.getState().preStagedNextRef).toBeNull()
    expect(useOutputStore.getState().lastClearedLive?.label).toBe('John 3:16')

    // Pressing Clear a second time is a safe no-op and keeps the snapshot intact.
    expect(clearLiveText()).toBe(false)
    expect(usePresentationStore.getState().liveSlideId).toBe('')
    expect(useOutputStore.getState().lastClearedLive?.label).toBe('John 3:16')
  })

  it('restores the cleared slide in one click without disturbing Preview', () => {
    usePresentationStore.setState({
      liveSlides: [scriptureSlide],
      liveSlideId: scriptureSlide.id,
      lyricStep: 1,
      transientPreviewSlides: [songSlide],
      activeSlideId: songSlide.id
    })
    useOutputStore.setState({ liveOutputText: scriptureSlide.text })

    expect(clearLiveText()).toBe(true)
    expect(usePresentationStore.getState().activeSlideId).toBe(songSlide.id)
    expect(usePresentationStore.getState().transientPreviewSlides).toEqual([songSlide])

    expect(restoreLastClearedLive()).toBe(true)
    expect(usePresentationStore.getState().liveSlides).toEqual([scriptureSlide])
    expect(usePresentationStore.getState().liveSlideId).toBe(scriptureSlide.id)
    expect(usePresentationStore.getState().lyricStep).toBe(1)
    expect(useOutputStore.getState().liveOutputText).toBe(scriptureSlide.text)
    expect(useOutputStore.getState().lastClearedLive).toBeNull()
    expect(useServiceFlowStore.getState().liveId).toBe('svc-live')

    // Preview remains untouched.
    expect(usePresentationStore.getState().activeSlideId).toBe(songSlide.id)
    expect(usePresentationStore.getState().transientPreviewSlides).toEqual([songSlide])
  })

  it('auto-dismisses the Restore snapshot when new content goes live and allows a new scripture later', () => {
    usePresentationStore.setState({
      liveSlides: [scriptureSlide],
      liveSlideId: scriptureSlide.id
    })
    useOutputStore.setState({ liveOutputText: scriptureSlide.text })

    expect(clearLiveText()).toBe(true)
    expect(useOutputStore.getState().lastClearedLive?.label).toBe('John 3:16')

    // New scripture goes live cleanly and dismisses the Restore chip.
    usePresentationStore.getState().setLiveSlides([nextScriptureSlide])
    usePresentationStore.getState().setLiveSlideId(nextScriptureSlide.id)
    expect(useOutputStore.getState().lastClearedLive).toBeNull()
    expect(usePresentationStore.getState().liveSlideId).toBe(nextScriptureSlide.id)
  })
})
