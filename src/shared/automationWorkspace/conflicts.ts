/**
 * Conflict detection for automation workspace (VRS-237).
 */

import { detectCrossProtocolUniverseAmbiguity } from '../lightingControl/validate'
import type { LightingEndpoint } from '../lightingControl/types'
import type { MidiMapping, MidiDeviceBinding, MidiMessageFilter } from '../midiControl/types'
import type { CueSequence } from '../timecodeCues/types'
import type { AutomationConflict } from './types'

function rangesOverlap(
  aMin: number | undefined,
  aMax: number | undefined,
  bMin: number | undefined,
  bMax: number | undefined
): boolean {
  const loA = aMin ?? Number.NEGATIVE_INFINITY
  const hiA = aMax ?? Number.POSITIVE_INFINITY
  const loB = bMin ?? Number.NEGATIVE_INFINITY
  const hiB = bMax ?? Number.POSITIVE_INFINITY
  return loA <= hiB && loB <= hiA
}

function channelsOverlap(a: readonly number[], b: readonly number[]): boolean {
  if (a.length === 0 || b.length === 0) return true // omni overlaps everything
  return a.some((c) => b.includes(c))
}

/** True when two filters can match the same inbound message. */
export function midiFiltersOverlap(a: MidiMessageFilter, b: MidiMessageFilter): boolean {
  const kindsOverlap = a.kinds.some((k) => b.kinds.includes(k))
  if (!kindsOverlap) return false
  if (!channelsOverlap(a.channels, b.channels)) return false
  if (!rangesOverlap(a.data1Min, a.data1Max, b.data1Min, b.data1Max)) return false
  if (!rangesOverlap(a.data2Min, a.data2Max, b.data2Min, b.data2Max)) return false
  return true
}

export function detectMidiMappingOverlaps(mappings: readonly MidiMapping[]): AutomationConflict[] {
  const conflicts: AutomationConflict[] = []
  for (let i = 0; i < mappings.length; i += 1) {
    for (let j = i + 1; j < mappings.length; j += 1) {
      const a = mappings[i]
      const b = mappings[j]
      if (a.bindingId !== b.bindingId) continue
      if (!midiFiltersOverlap(a.filter, b.filter)) continue
      conflicts.push({
        id: `midi.overlap.${a.mappingId}.${b.mappingId}`,
        kind: 'midi_mapping_overlap',
        severity: 'warning',
        title: 'Overlapping MIDI mappings',
        detail: `Mappings ${a.mappingId} and ${b.mappingId} on binding ${a.bindingId} can match the same message — both would fire.`,
        entityIds: [a.mappingId, b.mappingId, a.bindingId]
      })
    }
  }
  return conflicts
}

export function detectMidiDeviceAmbiguity(
  devices: readonly MidiDeviceBinding[]
): AutomationConflict[] {
  return devices
    .filter((d) => d.matchState === 'ambiguous')
    .map((d) => ({
      id: `midi.device.ambiguous.${d.bindingId}`,
      kind: 'midi_device_ambiguous' as const,
      severity: 'warning' as const,
      title: 'Ambiguous MIDI device',
      detail: `Device ${d.bindingId} matches multiple ports by name — bind explicitly.`,
      entityIds: [d.bindingId]
    }))
}

export function detectLightingUniverseConflicts(
  endpoints: readonly LightingEndpoint[]
): AutomationConflict[] {
  const hit = detectCrossProtocolUniverseAmbiguity(endpoints)
  if (!hit) return []
  return [
    {
      id: 'lighting.universe.cross_protocol',
      kind: 'lighting_universe_ambiguity',
      severity: 'error',
      title: 'Cross-protocol universe ambiguity',
      detail: hit.message,
      entityIds: endpoints.map((e) => e.endpointId)
    }
  ]
}

/** Same idempotencyKey on two cues in one sequence (or across sequences) is a clash. */
export function detectCueIdempotencyClashes(
  sequences: readonly CueSequence[]
): AutomationConflict[] {
  const seen = new Map<string, { sequenceId: string; cueId: string }>()
  const conflicts: AutomationConflict[] = []
  for (const seq of sequences) {
    for (const cue of seq.cues) {
      const key = cue.idempotencyKey
      if (!key) continue
      const prior = seen.get(key)
      if (prior) {
        conflicts.push({
          id: `cue.idempotency.${key}`,
          kind: 'cue_idempotency_clash',
          severity: 'error',
          title: 'Cue idempotency key clash',
          detail: `Key "${key}" used by cues ${prior.cueId} (${prior.sequenceId}) and ${cue.id} (${seq.sequenceId}).`,
          entityIds: [prior.cueId, cue.id, prior.sequenceId, seq.sequenceId]
        })
      } else {
        seen.set(key, { sequenceId: seq.sequenceId, cueId: cue.id })
      }
    }
  }
  return conflicts
}

export function collectAutomationConflicts(input: {
  midiMappings?: readonly MidiMapping[]
  midiDevices?: readonly MidiDeviceBinding[]
  lightingEndpoints?: readonly LightingEndpoint[]
  cueSequences?: readonly CueSequence[]
}): AutomationConflict[] {
  return [
    ...detectMidiMappingOverlaps(input.midiMappings ?? []),
    ...detectMidiDeviceAmbiguity(input.midiDevices ?? []),
    ...detectLightingUniverseConflicts(input.lightingEndpoints ?? []),
    ...detectCueIdempotencyClashes(input.cueSequences ?? [])
  ]
}
