import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import {
  ensureScriptureHistorySubscription,
  useScriptureHistoryStore
} from '../../../src/renderer/src/stores/scriptureHistoryStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import type { ProjectSlide } from '../../../src/shared/types'

function makeScripture(id: string, ref: string, text = 'Verse text'): ProjectSlide {
  return {
    id,
    text,
    contentKind: 'scripture',
    scripture: { arrangement: 'stacked', primary: { reference: ref, text, label: 'KJV' } }
  }
}

function makeSong(id: string): ProjectSlide {
  return { id, text: 'Amazing grace' }
}

describe('scriptureHistoryStore', () => {
  beforeEach(() => {
    ensureScriptureHistorySubscription()
    useScriptureHistoryStore.getState().reset()
    usePresentationStore.setState({
      liveSlides: [],
      liveSlideId: '',
      transientPreviewSlides: []
    })
    useOutputStore.setState({ isFrozen: false, outputMode: 'live' })
    useSettingsStore.setState({ presentationMode: 'direct-live' })
  })

  it('tracks live scripture transitions, collapses same-chapter verses, and ignores non-scripture slides', () => {
    const v21 = makeScripture('scripture-KJV-11-18-21', '1 Kings 18:21')
    const v22 = makeScripture('scripture-KJV-11-18-22', '1 Kings 18:22')
    const song = makeSong('song-1')
    const matt = makeScripture('scripture-KJV-40-5-3', 'Matthew 5:3')

    const pres = usePresentationStore.getState()
    pres.setLiveSlides([v21, v22])
    pres.setLiveSlideId(v21.id)
    pres.setLiveSlideId(v22.id)
    expect(useScriptureHistoryStore.getState().history.entries).toHaveLength(1)
    expect(useScriptureHistoryStore.getState().previousPassage).toBeNull()

    // Interleaved non-scripture slide preserves history stack
    pres.setLiveSlides([song])
    pres.setLiveSlideId(song.id)
    expect(useScriptureHistoryStore.getState().history.entries).toHaveLength(1)
    expect(useScriptureHistoryStore.getState().previousPassage?.referenceLabel).toBe(
      '1 Kings 18:22'
    )

    // Jump to Matthew 5:3
    pres.setLiveSlides([matt])
    pres.setLiveSlideId(matt.id)
    expect(useScriptureHistoryStore.getState().history.entries).toHaveLength(2)
    expect(useScriptureHistoryStore.getState().previousPassage?.referenceLabel).toBe(
      '1 Kings 18:22'
    )
  })

  it('restores directly to Live in direct-live mode and stages to Preview in preview-live or frozen mode', () => {
    const kings = makeScripture('scripture-KJV-11-18-22', '1 Kings 18:22')
    const matt = makeScripture('scripture-KJV-40-5-3', 'Matthew 5:3')

    const pres = usePresentationStore.getState()
    pres.setLiveSlides([kings])
    pres.setLiveSlideId(kings.id)
    pres.setLiveSlides([matt])
    pres.setLiveSlideId(matt.id)

    // preview-live stages without changing Live
    useSettingsStore.setState({ presentationMode: 'preview-live' })
    const staged = useScriptureHistoryStore.getState().goBackToPreviousPassage()
    expect(staged?.referenceLabel).toBe('1 Kings 18:22')
    expect(usePresentationStore.getState().liveSlideId).toBe(matt.id)
    expect(usePresentationStore.getState().transientPreviewSlides[0]?.id).toBe(kings.id)

    // direct-live + unfrozen takes live and swaps top/previous for bounce-back
    useSettingsStore.setState({ presentationMode: 'direct-live' })
    const returned = useScriptureHistoryStore.getState().goBackToPreviousPassage()
    expect(returned?.referenceLabel).toBe('1 Kings 18:22')
    expect(usePresentationStore.getState().liveSlideId).toBe(kings.id)
    expect(useScriptureHistoryStore.getState().previousPassage?.referenceLabel).toBe('Matthew 5:3')

    // direct-live + frozen stages to Preview instead of touching Live
    useOutputStore.setState({ isFrozen: true })
    useScriptureHistoryStore.getState().goBackToPreviousPassage()
    expect(usePresentationStore.getState().liveSlideId).toBe(kings.id)
  })

  it('returns from an interleaved song in direct-live without losing prior anchor history', () => {
    const kings = makeScripture('scripture-KJV-11-18-22', '1 Kings 18:22')
    const matt = makeScripture('scripture-KJV-40-5-3', 'Matthew 5:3')
    const song = makeSong('song-2')

    const pres = usePresentationStore.getState()
    pres.setLiveSlides([kings])
    pres.setLiveSlideId(kings.id)
    pres.setLiveSlides([matt])
    pres.setLiveSlideId(matt.id)
    pres.setLiveSlides([song])
    pres.setLiveSlideId(song.id)

    expect(useScriptureHistoryStore.getState().previousPassage?.referenceLabel).toBe('Matthew 5:3')
    useScriptureHistoryStore.getState().goBackToPreviousPassage()
    expect(usePresentationStore.getState().liveSlideId).toBe(matt.id)
    expect(useScriptureHistoryStore.getState().previousPassage?.referenceLabel).toBe(
      '1 Kings 18:22'
    )
  })
})
