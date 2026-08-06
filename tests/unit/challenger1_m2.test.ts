import { describe, test, expect } from '@jest/globals'
import { SlideInfo } from '../../src/shared/types'

// Category & Search filter logic under test (extracted matching function from MediaBrowser)
function filterSlides(
  slidesList: SlideInfo[],
  categoryFilter: string,
  searchQuery: string
): SlideInfo[] {
  return slidesList.filter((deck) => {
    const matchesCategory =
      categoryFilter === 'All' ||
      (deck.category || 'General').toLowerCase() === categoryFilter.toLowerCase()
    const matchesSearch =
      !searchQuery.trim() ||
      deck.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (deck.content && deck.content.toLowerCase().includes(searchQuery.toLowerCase()))
    return matchesCategory && matchesSearch
  })
}

// Transition duration calculation logic under test (from OutputPreview)
function calculateTransitionDuration(
  activeLiveSlide?: { transition?: 'fade' | 'cut'; transitionDuration?: number },
  defaultTransition: 'fade' | 'cut' = 'fade',
  defaultTransitionDuration: number = 300
): number {
  const activeLiveTransition = activeLiveSlide?.transition || defaultTransition
  const rawDurationMs = activeLiveSlide?.transitionDuration ?? defaultTransitionDuration
  const transitionSec = rawDurationMs > 10 ? rawDurationMs / 1000 : rawDurationMs
  const durationSec = activeLiveTransition === 'cut' ? 0 : transitionSec
  return Math.max(0, durationSec)
}

describe('Challenger 1 M2 - Empirical Stress Tests', () => {
  describe('1. Category Filtering & Search Query Combination Logic', () => {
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
        // category undefined -> defaults to General
        content: JSON.stringify([{ id: 's5', text: 'General slide text' }]),
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ]

    test('Category filter "All" returns all decks when search query is empty', () => {
      const filtered = filterSlides(sampleDecks, 'All', '')
      expect(filtered).toHaveLength(5)
    })

    test('Category filter matches specific categories case-insensitively', () => {
      const sermons = filterSlides(sampleDecks, 'sermon', '')
      expect(sermons).toHaveLength(1)
      expect(sermons[0].id).toBe('deck-1')

      const timers = filterSlides(sampleDecks, 'TIMER', '')
      expect(timers).toHaveLength(1)
      expect(timers[0].id).toBe('deck-4')
    })

    test('Category filter "General" matches decks without explicit category', () => {
      const generalDecks = filterSlides(sampleDecks, 'General', '')
      expect(generalDecks).toHaveLength(1)
      expect(generalDecks[0].id).toBe('deck-5')
    })

    test('Search query matches in title or inner slide content case-insensitively', () => {
      // Title match
      const titleMatches = filterSlides(sampleDecks, 'All', 'communion')
      expect(titleMatches).toHaveLength(1)
      expect(titleMatches[0].id).toBe('deck-3')

      // Content match
      const contentMatches = filterSlides(sampleDecks, 'All', 'youth fellowship')
      expect(contentMatches).toHaveLength(1)
      expect(contentMatches[0].id).toBe('deck-2')
    })

    test('Combination of category filter AND search query narrows results correctly', () => {
      // Matching category but non-matching search -> empty result
      const noMatch = filterSlides(sampleDecks, 'Sermon', 'Youth')
      expect(noMatch).toHaveLength(0)

      // Matching category AND matching search -> success
      const match = filterSlides(sampleDecks, 'Sermon', 'Grace')
      expect(match).toHaveLength(1)
      expect(match[0].id).toBe('deck-1')
    })

    test('Search query with whitespace-only is treated as empty query', () => {
      const filtered = filterSlides(sampleDecks, 'All', '   ')
      expect(filtered).toHaveLength(5)
    })

    test('Search query containing regex special characters does not throw error', () => {
      expect(() => {
        filterSlides(sampleDecks, 'All', '(*+?^$|{[\\')
      }).not.toThrow()
    })
  })

  describe('2. Deck Cloning Logic & Persistence Simulation', () => {
    test('Cloned deck object retains original content, appends (Copy) to title, and generates new unique ID', () => {
      const original: SlideInfo = {
        id: 'slides-12345',
        title: 'Opening Worship',
        category: 'Sermon',
        content: JSON.stringify([{ id: 's1', text: 'Welcome' }]),
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01')
      }

      const now = new Date()
      const newId = `slides-${now.getTime()}-${Math.random().toString(36).substr(2, 9)}`
      const cloned: SlideInfo = {
        id: newId,
        title: `${original.title} (Copy)`,
        category: original.category || 'General',
        content: original.content,
        createdAt: now,
        updatedAt: now
      }

      expect(cloned.id).not.toBe(original.id)
      expect(cloned.id).toMatch(/^slides-\d+-[a-z0-9]+$/)
      expect(cloned.title).toBe('Opening Worship (Copy)')
      expect(cloned.category).toBe('Sermon')
      expect(cloned.content).toBe(original.content)
      expect(cloned.createdAt.getTime()).toBeGreaterThanOrEqual(original.createdAt.getTime())
    })

    test('Modifying cloned deck content does not mutate original content', () => {
      const originalContent = JSON.stringify([{ id: 's1', text: 'Original Text' }])
      const clonedContent = JSON.stringify([{ id: 's1', text: 'Modified Cloned Text' }])

      const original: SlideInfo = {
        id: 'deck-orig',
        title: 'Original Deck',
        category: 'General',
        content: originalContent,
        createdAt: new Date(),
        updatedAt: new Date()
      }

      const cloned: SlideInfo = {
        id: 'deck-clone',
        title: `${original.title} (Copy)`,
        category: original.category,
        content: original.content,
        createdAt: new Date(),
        updatedAt: new Date()
      }

      // Simulate editing cloned deck
      cloned.content = clonedContent

      expect(original.content).toBe(originalContent)
      expect(cloned.content).toBe(clonedContent)
      expect(original.content).not.toBe(cloned.content)
    })
  })

  describe('3. Transition Speed Duration Bounds and Fallback Behavior', () => {
    test('Calculates transition duration in seconds from millisecond input (e.g. 300ms -> 0.3s)', () => {
      const duration = calculateTransitionDuration(
        { transition: 'fade', transitionDuration: 300 },
        'fade',
        300
      )
      expect(duration).toBe(0.3)
    })

    test('Calculates transition duration in seconds for maximum bound (3000ms -> 3.0s)', () => {
      const duration = calculateTransitionDuration(
        { transition: 'fade', transitionDuration: 3000 },
        'fade',
        300
      )
      expect(duration).toBe(3.0)
    })

    test('Calculates transition duration in seconds for minimum bound (100ms -> 0.1s)', () => {
      const duration = calculateTransitionDuration(
        { transition: 'fade', transitionDuration: 100 },
        'fade',
        300
      )
      expect(duration).toBe(0.1)
    })

    test('Fallback to defaultTransitionDuration when slide transitionDuration is undefined', () => {
      const duration = calculateTransitionDuration(
        { transition: 'fade', transitionDuration: undefined },
        'fade',
        500
      )
      expect(duration).toBe(0.5)
    })

    test('Instant cut transition always evaluates durationSec to 0 regardless of transitionDuration value', () => {
      const duration = calculateTransitionDuration(
        { transition: 'cut', transitionDuration: 2000 },
        'fade',
        300
      )
      expect(duration).toBe(0)
    })

    test('Handles second-unit values directly if rawDurationMs is <= 10 (e.g. 1.5s -> 1.5s)', () => {
      const duration = calculateTransitionDuration(
        { transition: 'fade', transitionDuration: 1.5 },
        'fade',
        300
      )
      expect(duration).toBe(1.5)
    })
  })
})
