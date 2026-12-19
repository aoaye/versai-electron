import { editAgendaSong } from '../../../src/renderer/src/agenda/editSong'
import { reconcileAgendaSongUpdate } from '../../../src/renderer/src/agenda/reconcileAgendaWithLibrary'
import { useServiceFlowStore as store } from '../../../src/renderer/src/stores/serviceFlowStore'
import { syncLyricTrackingForLiveItem } from '../../../src/renderer/src/live/lyricTrackingLiveBind'

const first = {
  id: 'one',
  type: 'song' as const,
  title: 'Grace',
  librarySongId: 's',
  songVersionId: 'v1'
}
const second = { ...first, id: 'two' }
const other = { ...first, id: 'three', librarySongId: 'other' }
const latest = {
  id: 's',
  title: 'Grace',
  lyrics: 'Library chorus',
  latestVersionId: 'v2',
  artist: null,
  composer: null,
  verseArrangement: null,
  isFavorite: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  tags: []
}
const getById = jest.fn()
const bindLiveSong = jest.fn()
const previous = window.api
beforeEach(() => {
  store.getState().loadDraft({
    items: [first, second, other],
    activeId: first.id,
    slidesByItemId: { one: [{ id: 'a', text: 'Original' }] }
  })
  store.getState().setLiveId('one')
  getById.mockReset().mockResolvedValue({ success: true, data: latest })
  bindLiveSong.mockReset().mockResolvedValue({ success: true })
  Object.assign(window, { api: { songs: { getById }, lyricTracking: { bindLiveSong } } })
})
afterEach(() => {
  Object.assign(window, { api: previous })
})

test('service edits scope by library identity and undo as one without replacing Live', async () => {
  await editAgendaSong(store.getState(), first, false, 'First chorus')
  const single = store.getState()
  expect(single.items[1]).toBe(second)
  await editAgendaSong(single, single.items[0], true, 'Both choruses')
  const both = store.getState()
  expect(both.items.map((i) => i.serviceLyrics)).toEqual([
    'Both choruses',
    'Both choruses',
    undefined
  ])
  expect(both.slidesByItemId.one[0].id).not.toBe(both.slidesByItemId.two[0].id)
  expect(both.liveItem).toBe(first)
  both.undo()
  expect(store.getState().items).toEqual(single.items)
  expect(store.getState().slidesByItemId.one[0].text).toBe('First chorus')
  store.getState().redo()
  expect(store.getState().items).toEqual(both.items)
})
test('overrides survive library saves and bind independently, until explicitly refreshed', async () => {
  await editAgendaSong(store.getState(), first, false, 'New chorus')
  await reconcileAgendaSongUpdate(latest)
  const plan = store.getState()
  expect(plan.slidesByItemId.one[0].text).toBe('New chorus')
  await syncLyricTrackingForLiveItem({
    runId: 'run',
    nextItem: plan.items[0],
    slides: plan.slidesByItemId.one
  })
  expect(bindLiveSong).toHaveBeenCalledWith(expect.objectContaining({ lyrics: 'New chorus' }))
  expect(getById).not.toHaveBeenCalled()
  await editAgendaSong(plan, plan.items[0], false, latest)
  expect(store.getState().items[0].serviceLyrics).toBeUndefined()
  expect(store.getState().items[0].songVersionId).toBe('v2')
  expect(store.getState().slidesByItemId.one[0].text).toBe('Library chorus')
})
test.each([null, { ...latest, latestVersionId: 'v3' }])(
  'refresh rejects deleted or superseded source %j',
  async (data) => {
    getById.mockResolvedValue({ success: true, data })
    const plan = store.getState()
    await expect(editAgendaSong(plan, first, true, latest)).rejects.toThrow(/library song changed/)
    expect(store.getState().items).toBe(plan.items)
  }
)
test('pending edit cannot overwrite another plan', async () => {
  const pending = editAgendaSong(store.getState(), first, true, 'Change')
  store.getState().loadDraft({ items: [], activeId: '', slidesByItemId: {} })
  await expect(pending).rejects.toThrow(/agenda changed/)
  expect(store.getState().items).toEqual([])
})
