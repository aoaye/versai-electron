import { act } from 'react'
import { useSlideStore } from '../../../src/renderer/src/stores/slideStore'
import { SlideInfo } from '../../../src/shared/types'

const mockDecks: SlideInfo[] = [
  {
    id: 'deck-1',
    title: 'Sunday Worship Sermon',
    category: 'Sermon',
    content: JSON.stringify([{ id: 's1', text: 'Grace and Peace' }]),
    createdAt: new Date(),
    updatedAt: new Date()
  },
  {
    id: 'deck-2',
    title: 'Weekly Notice Board',
    category: 'Notice',
    content: JSON.stringify([{ id: 's2', text: 'Youth meeting on Friday' }]),
    createdAt: new Date(),
    updatedAt: new Date()
  }
]

beforeEach(() => {
  // Setup global.window.api mocks
  ;(global as unknown as { window: unknown }).window = {
    api: {
      slides: {
        getAll: jest.fn().mockResolvedValue({ success: true, data: mockDecks }),
        getById: jest.fn().mockImplementation((id: string) => {
          const found = mockDecks.find((d) => d.id === id) || null
          return Promise.resolve({ success: true, data: found })
        }),
        create: jest.fn().mockResolvedValue({ success: true }),
        update: jest.fn().mockResolvedValue({ success: true }),
        delete: jest.fn().mockResolvedValue({ success: true }),
        clone: jest.fn().mockImplementation((id: string) => {
          const found = mockDecks.find((d) => d.id === id)
          if (!found) return Promise.resolve({ success: false, error: { message: 'Not found' } })
          const cloned: SlideInfo = {
            ...found,
            id: `${found.id}-copy`,
            title: `${found.title} (Copy)`
          }
          return Promise.resolve({ success: true, data: cloned })
        })
      }
    }
  }

  act(() => {
    useSlideStore.setState({
      slidesList: mockDecks,
      loading: false,
      categoryFilter: 'All',
      searchQuery: ''
    })
  })
})

describe('slideStore — Categories, Search & Deck Cloning', () => {
  it('updates category filter state', () => {
    act(() => {
      useSlideStore.getState().setCategoryFilter('Sermon')
    })
    expect(useSlideStore.getState().categoryFilter).toBe('Sermon')
  })

  it('updates search query state', () => {
    act(() => {
      useSlideStore.getState().setSearchQuery('Youth')
    })
    expect(useSlideStore.getState().searchQuery).toBe('Youth')
  })

  it('calls window.api.slides.clone when cloneSlideDeck action is executed', async () => {
    await act(async () => {
      await useSlideStore.getState().cloneSlideDeck('deck-1')
    })
    expect(window.api.slides.clone).toHaveBeenCalledWith('deck-1')
    expect(window.api.slides.getAll).toHaveBeenCalled()
  })

  it('reports failed deletes and clones without refreshing the library', async () => {
    ;(window.api.slides.delete as jest.Mock).mockResolvedValueOnce({ success: false })
    const store = useSlideStore.getState()
    expect(await store.deleteSlideDeck('deck-1')).toBe(false)
    expect(await store.cloneSlideDeck('missing')).toBe(false)
    expect(window.api.slides.getAll).not.toHaveBeenCalled()
  })

  it('fetches slides list successfully', async () => {
    await act(async () => {
      await useSlideStore.getState().fetchSlides()
    })
    expect(useSlideStore.getState().slidesList).toEqual(mockDecks)
  })
})

it('returns only a successfully created deck to the editor', async () => {
  const { createSlideDeck } = useSlideStore.getState()
  const create = window.api.slides.create as jest.Mock
  create.mockResolvedValueOnce({ success: false, error: { message: 'No space' } })
  expect(await createSlideDeck('Retry me', '[]')).toBeNull()
  const created = await createSlideDeck('Saved', '[]')
  expect(created).toEqual(create.mock.calls[1][0])
})
