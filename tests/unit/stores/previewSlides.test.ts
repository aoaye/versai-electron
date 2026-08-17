import { selectPreviewSlides } from '../../../src/renderer/src/stores/previewSlides'

describe('selectPreviewSlides', () => {
  const agendaSlides = [{ id: 'a1', text: 'Agenda' }]
  const transientSlides = [{ id: 't1', text: 'Library' }]

  it('prefers transient preview deck over agenda content', () => {
    expect(selectPreviewSlides(transientSlides, 'item-1', { 'item-1': agendaSlides })).toEqual(
      transientSlides
    )
  })

  it('falls back to agenda slides when transient deck is empty', () => {
    expect(selectPreviewSlides([], 'item-1', { 'item-1': agendaSlides })).toEqual(agendaSlides)
  })

  it('returns empty when no active item and no transient deck', () => {
    expect(selectPreviewSlides([], null, {})).toEqual([])
  })
})
