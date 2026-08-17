import type { SlideInfo } from '../../../src/shared/types'
import { filterSlideDecks } from '../../../src/renderer/src/utils/filterSlideDecks'

const sampleDecks: SlideInfo[] = [
  {
    id: 'deck-1',
    title: 'Sunday Morning Sermon',
    category: 'Sermon',
    content: JSON.stringify([{ id: 's1', text: 'Grace and Mercy' }]),
    createdAt: new Date(),
    updatedAt: new Date()
  },
  {
    id: 'deck-2',
    title: 'Weekly Announcements',
    category: 'Announcement',
    content: JSON.stringify([{ id: 's2', text: 'Youth Fellowship on Friday' }]),
    createdAt: new Date(),
    updatedAt: new Date()
  },
  {
    id: 'deck-3',
    title: 'Communion Notice',
    category: 'Notice',
    content: JSON.stringify([{ id: 's3', text: 'Prepare your hearts' }]),
    createdAt: new Date(),
    updatedAt: new Date()
  },
  {
    id: 'deck-4',
    title: 'Pre-service 5 Min Countdown',
    category: 'Timer',
    content: JSON.stringify([{ id: 's4', text: 'Starting Soon' }]),
    createdAt: new Date(),
    updatedAt: new Date()
  },
  {
    id: 'deck-5',
    title: 'Default Uncategorized Deck',
    content: JSON.stringify([{ id: 's5', text: 'General slide text' }]),
    createdAt: new Date(),
    updatedAt: new Date()
  }
]

describe('filterSlideDecks', () => {
  it('returns all decks for category All and empty search', () => {
    expect(filterSlideDecks(sampleDecks, 'All', '')).toHaveLength(5)
  })

  it('matches categories case-insensitively', () => {
    expect(filterSlideDecks(sampleDecks, 'sermon', '')[0].id).toBe('deck-1')
    expect(filterSlideDecks(sampleDecks, 'TIMER', '')[0].id).toBe('deck-4')
  })

  it('treats missing category as General', () => {
    expect(filterSlideDecks(sampleDecks, 'General', '')).toHaveLength(1)
    expect(filterSlideDecks(sampleDecks, 'General', '')[0].id).toBe('deck-5')
  })

  it('matches title or inner content case-insensitively', () => {
    expect(filterSlideDecks(sampleDecks, 'All', 'communion')[0].id).toBe('deck-3')
    expect(filterSlideDecks(sampleDecks, 'All', 'youth fellowship')[0].id).toBe('deck-2')
  })

  it('ANDs category with search', () => {
    expect(filterSlideDecks(sampleDecks, 'Sermon', 'Youth')).toHaveLength(0)
    expect(filterSlideDecks(sampleDecks, 'Sermon', 'Grace')).toHaveLength(1)
  })

  it('treats whitespace-only search as empty', () => {
    expect(filterSlideDecks(sampleDecks, 'All', '   ')).toHaveLength(5)
  })

  it('does not throw on regex special characters', () => {
    expect(() => filterSlideDecks(sampleDecks, 'All', '(*+?^$|{[\\')).not.toThrow()
  })
})
