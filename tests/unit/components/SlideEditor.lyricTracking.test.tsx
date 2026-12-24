import { act, render, screen } from '@testing-library/react'
import { SlideEditor } from '../../../src/renderer/src/components/workspace/SlideEditor'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { useLyricTrackingSession } from '../../../src/renderer/src/hooks/useLyricTrackingSession'
import {
  getLyricSlideHighlight,
  lyricGridHighlights
} from '../../../src/renderer/src/live/lyricSlideHighlight'
import {
  emptyLyricTrackingSessionSnapshot,
  type LyricTrackingSessionSnapshot
} from '../../../src/shared/lyricTracking/coordinator'
import type { ProjectSlide } from '../../../src/shared/types'

const mockRender = jest.fn()
jest.mock('../../../src/renderer/src/components/workspace/SlidePageCarousel', () => ({
  SlidePageCarousel: () => null
}))
jest.mock('../../../src/renderer/src/components/workspace/SlideStageContent', () => ({
  SlideStageContent: ({ slide }: { slide: ProjectSlide }) => {
    mockRender(slide.id)
    return <span>{slide.text}</span>
  }
}))

const binding = { itemId: 'song', serviceRunId: 'run' }
const slides = ['a', 'b', 'c', 'd'].map((id) => ({ id, text: 'Line ' + id }))
function snapshot(current = 'a', early = 'b'): LyricTrackingSessionSnapshot {
  return {
    ...emptyLyricTrackingSessionSnapshot(1),
    ...binding,
    songId: 'song',
    health: 'ACTIVE',
    tracker: { slideId: current, mode: 'TRACKING', confidence: 0.91 } as NonNullable<
      LyricTrackingSessionSnapshot['tracker']
    >,
    followSuggestions: [
      { kind: 'current', slideId: current },
      { kind: 'early', slideId: early }
    ] as LyricTrackingSessionSnapshot['followSuggestions']
  }
}

it('requires a confident bound current slide and never promotes a generic alternative', () => {
  const ready = snapshot()
  for (const off of [
    { health: 'OFF' },
    { itemId: null },
    { itemId: 'other' },
    { serviceRunId: 'other' },
    { tracker: null },
    { tracker: { mode: 'UNCERTAIN', slideId: 'a' } },
    { followSuggestions: [] }
  ]) {
    expect(
      lyricGridHighlights(
        { ...ready, ...off } as LyricTrackingSessionSnapshot,
        binding,
        slides,
        true
      )
    ).toEqual({})
  }
  expect(lyricGridHighlights(ready, binding, slides, false)).toEqual({})
  expect(lyricGridHighlights(snapshot('missing'), binding, slides, true)).toEqual({})
  ready.followSuggestions[1]!.kind = 'alternative'
  expect(lyricGridHighlights(ready, binding, slides, true).suggestedId).toBeUndefined()
  const pages = [
    { id: 'a:p0', sourceSlideId: 'a', text: 'page 1' },
    { id: 'a:p1', sourceSlideId: 'a', text: 'page 2' }
  ]
  expect(lyricGridHighlights(snapshot('a', 'a:p1'), binding, pages, true)).toEqual({
    trackedId: 'a:p0',
    suggestedId: 'a:p1'
  })
  expect(
    lyricGridHighlights(snapshot('a', 'a:p0'), binding, pages, true).suggestedId
  ).toBeUndefined()
  expect(getLyricSlideHighlight({ trackedId: 'a', suggestedId: 'a' }, 'a')).toBe('tracked')
})

function OtherSurface(): null {
  useLyricTrackingSession()
  return null
}

it('shares one stream, ignores a late initial read, and only redraws changed cards without cueing', async () => {
  let send!: (s: LyricTrackingSessionSnapshot) => void
  let finish!: (s: { success: true; data: LyricTrackingSessionSnapshot }) => void
  const stop = jest.fn()
  const api = {
    onSnapshot: jest.fn((callback) => {
      send = callback
      return stop
    }),
    getSnapshot: jest.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
  }
  Object.defineProperty(window, 'api', { configurable: true, value: { lyricTracking: api } })
  useSettingsStore.setState({ lyricTrackingEnabled: true, automationLevel: 'suggestions_only' })
  const select = jest.fn(),
    take = jest.fn()
  const grid = (itemId: string): React.ReactElement => (
    <>
      <OtherSurface />
      <SlideEditor
        slides={slides}
        activeSlideId="a"
        liveSlideId="a"
        serviceTitle="Test"
        lyricBinding={{ ...binding, itemId }}
        onSelectSlide={select}
        onDoubleClickSlide={take}
      />
    </>
  )
  const view = render(grid('song'))
  expect(api.onSnapshot).toHaveBeenCalledTimes(1)
  expect(api.getSnapshot).toHaveBeenCalledTimes(1)
  mockRender.mockClear()
  act(() => send(snapshot()))
  expect(mockRender.mock.calls.flat()).toEqual(['a', 'b'])
  const card = screen.getByText('Line a').closest('button')!
  card.focus()
  expect(card).toHaveTextContent('Tracked')
  expect(card).toHaveTextContent('Preview')
  expect(card).toHaveTextContent('LIVE')
  expect(screen.getByText('Line b').closest('button')).toHaveTextContent('Suggested')
  mockRender.mockClear()
  await act(async () => finish({ success: true, data: snapshot('c', 'd') }))
  act(() => send({ ...snapshot(), updatedAtMs: 2 }))
  expect(mockRender).not.toHaveBeenCalled()
  act(() => send(snapshot('a', 'c')))
  expect(mockRender.mock.calls.flat()).toEqual(['b', 'c'])
  expect(card).toHaveFocus()
  act(() => send(emptyLyricTrackingSessionSnapshot(3)))
  expect(view.container.querySelector('[data-lyric-highlight]')).toBeNull()
  act(() => send(snapshot()))
  view.rerender(grid('other'))
  expect(view.container.querySelector('[data-lyric-highlight]')).toBeNull()
  expect(select).not.toHaveBeenCalled()
  expect(take).not.toHaveBeenCalled()
  view.unmount()
  expect(stop).toHaveBeenCalledTimes(1)
})
