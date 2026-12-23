import { act } from 'react'
import {
  hasNavigatedAwayFromFrozen,
  toggleOutputFreeze,
  unfreezeAndGoLive,
  unfreezeReturnToOnAir
} from '../../../src/renderer/src/outputs/freezeOutput'
import { useMediaStore } from '../../../src/renderer/src/stores/mediaStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import type { ProjectSlide } from '../../../src/shared/types'

const SLIDE_A1: ProjectSlide = { id: 'a1', text: 'Amazing Grace' }
const SLIDE_A2: ProjectSlide = { id: 'a2', text: 'How Sweet the Sound' }
const SLIDE_B1: ProjectSlide = { id: 'b1', text: 'In Christ Alone' }

describe('freezeOutput (CLN-22)', () => {
  beforeEach(() => {
    act(() => {
      useOutputStore.setState({
        outputMode: 'live',
        isBlackout: false,
        isLogoOnly: false,
        isClear: false,
        isFrozen: false,
        frozenSnapshot: null,
        liveOutputText: ''
      })
      useServiceFlowStore.setState({
        items: [
          { id: 'item-a', title: 'Song A', type: 'song' },
          { id: 'item-b', title: 'Song B', type: 'song' }
        ],
        slidesByItemId: {
          'item-a': [SLIDE_A1, SLIDE_A2],
          'item-b': [SLIDE_B1]
        },
        activeId: 'item-a',
        liveId: 'item-a'
      })
      usePresentationStore.setState({
        transientPreviewSlides: [],
        activeSlideId: 'a1',
        liveSlides: [SLIDE_A1, SLIDE_A2],
        liveSlideId: 'a1',
        previewLockedToLive: true
      })
      useMediaStore.setState({
        liveBackgroundMedia: 'bg-loop.mp4'
      })
    })
  })

  it('freezes public layers alone without taking a selected preview live on resume', () => {
    usePresentationStore.setState({ liveSlides: [], liveSlideId: '' })
    useOutputStore.setState({ liveOutputText: '', publicLayersActive: true })
    useMediaStore.setState({ liveBackgroundMedia: '' })
    expect(toggleOutputFreeze()).toEqual({ ok: true, isFrozen: true })
    useOutputStore.setState({ publicLayersActive: false })
    expect(toggleOutputFreeze()).toEqual({ ok: true, isFrozen: false })
    expect(usePresentationStore.getState().liveSlides).toEqual([])
  })

  it('refuses to freeze when nothing is live or when Clear is active', () => {
    act(() => {
      usePresentationStore.setState({ liveSlides: [], liveSlideId: '' })
      useOutputStore.setState({ liveOutputText: '' })
      useMediaStore.setState({ liveBackgroundMedia: '' })
    })
    expect(toggleOutputFreeze()).toEqual({
      ok: false,
      isFrozen: false,
      reason: 'nothing_live'
    })

    act(() => {
      usePresentationStore.setState({ liveSlides: [SLIDE_A1], liveSlideId: 'a1' })
      useOutputStore.getState().setClear()
    })
    expect(toggleOutputFreeze()).toEqual({
      ok: false,
      isFrozen: false,
      reason: 'clear_active'
    })
  })

  it('captures frozenSnapshot and preserves it across Blackout, Logo, and Clear toggles', () => {
    act(() => {
      useOutputStore.getState().setLiveOutputText('Amazing Grace')
    })

    let res: ReturnType<typeof toggleOutputFreeze> | undefined
    act(() => {
      res = toggleOutputFreeze()
    })
    expect(res).toEqual({ ok: true, isFrozen: true })
    expect(useOutputStore.getState().isFrozen).toBe(true)
    expect(useOutputStore.getState().frozenSnapshot?.liveSlideId).toBe('a1')
    expect(useOutputStore.getState().frozenSnapshot?.liveOutputText).toBe('Amazing Grace')
    expect(useOutputStore.getState().frozenSnapshot?.liveBackgroundMedia).toBe('bg-loop.mp4')

    // Blackout / Logo / Clear must take precedence without clearing frozenSnapshot
    act(() => useOutputStore.getState().setBlackout(true))
    expect(useOutputStore.getState().isBlackout).toBe(true)
    expect(useOutputStore.getState().isFrozen).toBe(true)
    expect(useOutputStore.getState().frozenSnapshot?.liveSlideId).toBe('a1')

    act(() => useOutputStore.getState().setBlackout(false))
    act(() => useOutputStore.getState().setLogoOnly(true))
    expect(useOutputStore.getState().isLogoOnly).toBe(true)
    expect(useOutputStore.getState().isFrozen).toBe(true)

    act(() => useOutputStore.getState().setLogoOnly(false))
    expect(useOutputStore.getState().outputMode).toBe('live')
    expect(useOutputStore.getState().isFrozen).toBe(true)
    expect(useOutputStore.getState().frozenSnapshot?.liveOutputText).toBe('Amazing Grace')
  })

  it('does not take a newly browsed clip live when unfreezing the same slide', () => {
    useMediaStore.getState().setPreviewBackgroundMedia('bg-loop.mp4')
    toggleOutputFreeze()
    useMediaStore.getState().setPreviewBackgroundMedia('/media/private.mp4')
    expect(hasNavigatedAwayFromFrozen()).toBe(true)
    toggleOutputFreeze()
    expect(useMediaStore.getState().liveBackgroundMedia).toBe('bg-loop.mp4')
    expect(useMediaStore.getState().previewBackgroundMedia).toBe('bg-loop.mp4')
  })

  it('pushes edited slide text live when unfreezing on the same slide', () => {
    act(() => {
      useOutputStore.getState().setLiveOutputText('Amazing Grace')
      toggleOutputFreeze()
      // Operator edits typo in the same slide while frozen
      useServiceFlowStore.setState({
        slidesByItemId: {
          'item-a': [{ id: 'a1', text: 'Amazing Grace (Fixed)' }, SLIDE_A2],
          'item-b': [SLIDE_B1]
        }
      })
    })
    expect(hasNavigatedAwayFromFrozen()).toBe(false)

    act(() => {
      toggleOutputFreeze()
    })

    expect(useOutputStore.getState().isFrozen).toBe(false)
    expect(useOutputStore.getState().frozenSnapshot).toBeNull()
    expect(useOutputStore.getState().liveOutputText).toBe('Amazing Grace (Fixed)')
    expect(usePresentationStore.getState().liveSlideId).toBe('a1')
  })

  it('supports Unfreeze & Go Live and Return to On-Air when browsed elsewhere while frozen', () => {
    act(() => {
      useOutputStore.getState().setLiveOutputText('Amazing Grace')
      toggleOutputFreeze()
      useServiceFlowStore.getState().setActiveId('item-b')
      usePresentationStore.setState({ activeSlideId: 'b1', previewLockedToLive: false })
    })
    expect(hasNavigatedAwayFromFrozen()).toBe(true)

    // Toggling Freeze off directly defaults safely to Return to On-Air
    act(() => {
      toggleOutputFreeze()
    })
    expect(useOutputStore.getState().isFrozen).toBe(false)
    expect(useServiceFlowStore.getState().activeId).toBe('item-a')
    expect(usePresentationStore.getState().activeSlideId).toBe('a1')
    expect(useOutputStore.getState().liveOutputText).toBe('Amazing Grace')

    // Re-freeze, browse to item-b, and explicitly click Unfreeze & Go Live
    act(() => {
      toggleOutputFreeze()
      useServiceFlowStore.getState().setActiveId('item-b')
      usePresentationStore.setState({ activeSlideId: 'b1', previewLockedToLive: false })
      unfreezeAndGoLive()
    })
    expect(useOutputStore.getState().isFrozen).toBe(false)
    expect(useServiceFlowStore.getState().liveId).toBe('item-b')
    expect(usePresentationStore.getState().liveSlideId).toBe('b1')
    expect(useOutputStore.getState().liveOutputText).toBe('In Christ Alone')

    // Re-freeze on item-b, browse to item-a, and explicitly click Return to On-Air
    act(() => {
      toggleOutputFreeze()
      useServiceFlowStore.getState().setActiveId('item-a')
      usePresentationStore.setState({ activeSlideId: 'a2', previewLockedToLive: false })
      unfreezeReturnToOnAir()
    })
    expect(useOutputStore.getState().isFrozen).toBe(false)
    expect(useServiceFlowStore.getState().activeId).toBe('item-b')
    expect(usePresentationStore.getState().activeSlideId).toBe('b1')
    expect(useOutputStore.getState().liveOutputText).toBe('In Christ Alone')
  })
})
