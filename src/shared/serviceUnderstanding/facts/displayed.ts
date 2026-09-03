import { mergeFactPolicy, type FactExtractionPolicy } from './policy'
import {
  FACTS_CONFIG_VERSION,
  type FactOccurrence,
  type FactParseReference,
  type FactSourceEvent,
  type FactTimelineSegment
} from './types'

/** Convert event startMs (ms) to service µs — mirrors timeline helper without importing Electron. */
function serviceUsFromEventStartMs(startMs: number): number {
  return Math.trunc(startMs * 1000)
}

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
          canonicalIds: mergedCanonical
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
        notes: scriptureMeta.bookId ? `book:${scriptureMeta.bookId}` : null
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

  for (const segment of timelineSegments) {
    for (const resource of segment.linkedResources) {
      if (resource.kind !== 'scripture' && resource.kind !== 'song') continue
      if (!resource.resourceId) continue
      const kind = resource.kind === 'scripture' ? 'DISPLAYED_SCRIPTURE' : 'DISPLAYED_SONG'
      const end =
        resource.endServiceUs != null && resource.endServiceUs >= resource.startServiceUs
          ? resource.endServiceUs
          : resource.startServiceUs
      upsert({
        kind,
        resourceId: resource.resourceId,
        label: resource.title?.trim() || resource.resourceId,
        startServiceUs: resource.startServiceUs,
        endServiceUs: end,
        eventIds: resource.evidenceEventIds ?? []
      })
    }
  }

  for (const event of events) {
    if (event.dataLevel !== 'FACTUAL') continue
    if (event.eventType !== 'AGENDA_ITEM_DISPLAYED') continue
    const itemType = event.payload.itemType
    const itemId = event.payload.itemId
    if (typeof itemId !== 'string' || !itemId) continue
    if (itemType !== 'scripture' && itemType !== 'song') continue
    const kind = itemType === 'scripture' ? 'DISPLAYED_SCRIPTURE' : 'DISPLAYED_SONG'
    const startUs = serviceUsFromEventStartMs(event.startMs)
    const title = typeof event.payload.title === 'string' ? event.payload.title : itemId
    upsert({
      kind,
      resourceId: itemId,
      label: title.trim() || itemId,
      startServiceUs: startUs,
      endServiceUs: startUs,
      eventIds: [event.id]
    })
  }

  return [...byKey.values()]
    .sort((a, b) => a.startServiceUs - b.startServiceUs || a.id.localeCompare(b.id))
    .map((o, i) => ({ ...o, sequence: i + 1 }))
}
