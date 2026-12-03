import { materializeDisplayedOccurrences } from '../../../../src/shared/serviceUnderstanding/facts/displayed'
import type { FactSourceEvent } from '../../../../src/shared/serviceUnderstanding/facts/types'

describe('AI-09 displayed scripture trigger provenance', () => {
  it('preserves triggerSource from AGENDA_ITEM_DISPLAYED on DISPLAYED_SCRIPTURE occurrences', () => {
    const events: FactSourceEvent[] = [
      {
        id: 'ev-live',
        eventType: 'AGENDA_ITEM_DISPLAYED',
        dataLevel: 'FACTUAL',
        startMs: 1000,
        payload: {
          payloadVersion: 1,
          itemId: 'scripture:John 3:16',
          itemType: 'scripture',
          title: 'John 3:16',
          triggerSource: 'live_suggestion'
        }
      },
      {
        id: 'ev-manual',
        eventType: 'AGENDA_ITEM_DISPLAYED',
        dataLevel: 'FACTUAL',
        startMs: 5000,
        payload: {
          payloadVersion: 1,
          itemId: 'scripture:Romans 8:28',
          itemType: 'scripture',
          title: 'Romans 8:28',
          triggerSource: 'manual_search'
        }
      },
      {
        id: 'ev-plan',
        eventType: 'AGENDA_ITEM_DISPLAYED',
        dataLevel: 'FACTUAL',
        startMs: 9000,
        payload: {
          payloadVersion: 1,
          itemId: 'plan-item-1',
          itemType: 'scripture',
          title: 'Psalm 23:1',
          triggerSource: 'planned_agenda'
        }
      }
    ]

    const out = materializeDisplayedOccurrences([], events)
    expect(out).toHaveLength(3)
    expect(out[0]!.payload.triggerSource).toBe('live_suggestion')
    expect(out[1]!.payload.triggerSource).toBe('manual_search')
    expect(out[2]!.payload.triggerSource).toBe('planned_agenda')
  })
})
