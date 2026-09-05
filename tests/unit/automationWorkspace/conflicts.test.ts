import {
  collectAutomationConflicts,
  detectMidiMappingOverlaps,
  midiFiltersOverlap
} from '../../../src/shared/automationWorkspace'
import type { MidiMapping } from '../../../src/shared/midiControl'
import type { CueSequence } from '../../../src/shared/timecodeCues'

function mapping(
  partial: Partial<MidiMapping> & Pick<MidiMapping, 'mappingId' | 'bindingId'>
): MidiMapping {
  return {
    commandId: 'presentation.next',
    targetKind: 'none',
    targetId: null,
    filter: {
      kinds: ['note_on'],
      channels: [1],
      data1Min: 60,
      data1Max: 60
    },
    ...partial
  }
}

describe('automation workspace conflicts (VRS-237)', () => {
  it('detects overlapping MIDI filters on the same binding', () => {
    expect(
      midiFiltersOverlap(
        { kinds: ['cc'], channels: [1], data1Min: 1, data1Max: 10 },
        { kinds: ['cc'], channels: [], data1Min: 5, data1Max: 5 }
      )
    ).toBe(true)
    expect(
      midiFiltersOverlap({ kinds: ['note_on'], channels: [1] }, { kinds: ['cc'], channels: [1] })
    ).toBe(false)

    const overlaps = detectMidiMappingOverlaps([
      mapping({ mappingId: 'a', bindingId: 'dev1' }),
      mapping({ mappingId: 'b', bindingId: 'dev1' }),
      mapping({
        mappingId: 'c',
        bindingId: 'dev2',
        filter: { kinds: ['note_on'], channels: [1], data1Min: 60, data1Max: 60 }
      })
    ])
    expect(overlaps).toHaveLength(1)
    expect(overlaps[0].kind).toBe('midi_mapping_overlap')
  })

  it('detects lighting universe ambiguity and cue idempotency clashes', () => {
    const conflicts = collectAutomationConflicts({
      lightingEndpoints: [
        {
          endpointId: 'a',
          protocol: 'artnet',
          universe: 1,
          host: null,
          port: null,
          priority: 100,
          interfaceId: null,
          label: null
        },
        {
          endpointId: 'b',
          protocol: 'sacn',
          universe: 1,
          host: null,
          port: null,
          priority: 100,
          interfaceId: null,
          label: null
        }
      ],
      cueSequences: [
        {
          sequenceId: 's1',
          title: 'S1',
          armed: false,
          armedServiceRunId: null,
          cues: [
            {
              id: 'c1',
              title: 'C1',
              commandId: 'presentation.next',
              params: {},
              target: { kind: 'none', id: null },
              trigger: { kind: 'service_time', serviceUs: 0 },
              armState: 'disarmed',
              idempotencyKey: 'same-key',
              latePolicy: 'skip',
              seekPolicy: 'suppress_refire',
              lossPolicy: 'suspend_sequence',
              graceUs: 0,
              catchUpPolicy: 'none'
            },
            {
              id: 'c2',
              title: 'C2',
              commandId: 'presentation.prev',
              params: {},
              target: { kind: 'none', id: null },
              trigger: { kind: 'service_time', serviceUs: 1_000_000 },
              armState: 'disarmed',
              idempotencyKey: 'same-key',
              latePolicy: 'skip',
              seekPolicy: 'suppress_refire',
              lossPolicy: 'suspend_sequence',
              graceUs: 0,
              catchUpPolicy: 'none'
            }
          ]
        } satisfies CueSequence
      ]
    })
    expect(conflicts.some((c) => c.kind === 'lighting_universe_ambiguity')).toBe(true)
    expect(conflicts.some((c) => c.kind === 'cue_idempotency_clash')).toBe(true)
  })
})
