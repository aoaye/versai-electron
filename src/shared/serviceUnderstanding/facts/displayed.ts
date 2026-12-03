import type { ScriptureTriggerSource } from '../../serviceEvents'
import {
  materializeFactualOccurrences,
  type FactualMaterializeEvent
} from '../materializeFactualOccurrences'
import { mergeFactPolicy, type FactExtractionPolicy } from './policy'
import {
  FACTS_CONFIG_VERSION,
  type FactOccurrence,
  type FactParseReference,
  type FactSourceEvent,
  type FactTimelineSegment
} from './types'

function displayedKey(kind: string, resourceId: string, startServiceUs: number): string {
  return `${kind}:${resourceId}:${startServiceUs}`
}

/**
 * Materialize DISPLAYED_SCRIPTURE / DISPLAYED_SONG from timeline linkedResources
 * and FACTUAL AGENDA_ITEM_DISPLAYED events. Never invents resources.
 * Status is always CONFIRMED (these are factual).
 */
function resolveDisplayedScriptureMeta(
  label: string,
  parseReference: FactParseReference | undefined
): { canonicalIds: string[]; bookId: string | null } {
  if (!parseReference || !label.trim()) return { canonicalIds: [], bookId: null }
  const parsed = parseReference(label)
  if (!parsed.ok) return { canonicalIds: [], bookId: null }
  return {
    canonicalIds: [...(parsed.value.canonicalIds ?? [])],
    bookId: parsed.value.bookId ?? null
  }
}

export function materializeDisplayedOccurrences(
  timelineSegments: readonly FactTimelineSegment[],
  events: readonly FactSourceEvent[],
  policyOverrides?: Partial<FactExtractionPolicy>,
  parseReference?: FactParseReference
): FactOccurrence[] {
  const policy = mergeFactPolicy(policyOverrides)
  const byKey = new Map<string, FactOccurrence>()
  let seq = 0

  const upsert = (input: {
    kind: 'DISPLAYED_SCRIPTURE' | 'DISPLAYED_SONG'
    resourceId: string
    label: string
    startServiceUs: number
    endServiceUs: number
    eventIds: string[]
    triggerSource?: ScriptureTriggerSource
  }): void => {
    const key = displayedKey(input.kind, input.resourceId, input.startServiceUs)
    const scriptureMeta =
      input.kind === 'DISPLAYED_SCRIPTURE'
        ? resolveDisplayedScriptureMeta(input.label, parseReference)
        : { canonicalIds: [] as string[], bookId: null as string | null }
    const existing = byKey.get(key)
    if (existing) {
      const mergedEvents = [...new Set([...existing.evidence.eventIds, ...input.eventIds])]
      const mergedCanonical = [
        ...new Set([...(existing.payload.canonicalIds ?? []), ...scriptureMeta.canonicalIds])
      ]
      byKey.set(key, {
        ...existing,
        endServiceUs: Math.max(existing.endServiceUs, input.endServiceUs),
        evidence: { ...existing.evidence, eventIds: mergedEvents },
        payload: {
          ...existing.payload,
          label: existing.payload.label || input.label,
          canonicalIds: mergedCanonical,
          ...((existing.payload.triggerSource ?? input.triggerSource)
            ? { triggerSource: existing.payload.triggerSource ?? input.triggerSource }
            : {})
        }
      })
      return
    }
    seq += 1
    byKey.set(key, {
      id: `displayed-${seq}-${input.kind}-${input.resourceId}-${input.startServiceUs}`,
      sequence: seq,
      kind: input.kind,
      status: 'CONFIRMED',
      source: 'FACTUAL',
      startServiceUs: input.startServiceUs,
      endServiceUs: input.endServiceUs,
      confidence: 1,
      payload: {
        label: input.label,
        resourceId: input.resourceId,
        canonicalIds: scriptureMeta.canonicalIds,
        quoteText: null,
        notes: scriptureMeta.bookId ? `book:${scriptureMeta.bookId}` : null,
        ...(input.triggerSource ? { triggerSource: input.triggerSource } : {})
      },
      evidence: {
        segmentIds: [],
        charStart: null,
        charEnd: null,
        eventIds: [...input.eventIds]
      },
      configVersion: policy.configVersion || FACTS_CONFIG_VERSION
    })
  }

  const materialized = materializeFactualOccurrences({
    timelineSegments,
    events: events.filter(
      (e) => e.eventType === 'AGENDA_ITEM_DISPLAYED'
    ) as unknown as FactualMaterializeEvent[],
    pointDisplayDurationUs: 0,
    includeAgendaSongs: true,
    includeKinds: ['scripture', 'song']
  })

  for (const item of materialized) {
    const kind = item.kind === 'scripture' ? 'DISPLAYED_SCRIPTURE' : 'DISPLAYED_SONG'
    const end =
      item.endServiceUs != null && item.endServiceUs >= item.startServiceUs
        ? item.endServiceUs
        : item.startServiceUs
    upsert({
      kind,
      resourceId: item.resourceId,
      label: item.title?.trim() || item.resourceId,
      startServiceUs: item.startServiceUs,
      endServiceUs: end,
      eventIds: item.evidenceEventIds,
      triggerSource: item.triggerSource
    })
  }

  return [...byKey.values()]
    .sort((a, b) => a.startServiceUs - b.startServiceUs || a.id.localeCompare(b.id))
    .map((o, i) => ({ ...o, sequence: i + 1 }))
}
