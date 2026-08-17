import type { SlideInfo } from '../../../shared/types'

export function filterSlideDecks(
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
