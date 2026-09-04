import {
  createCcConditionerState,
  findMatchingMappings,
  messageMatchesFilter,
  shouldAcceptCcValue,
  type MidiMapping
} from '../../../src/shared/midiControl'
import { parseMidiMessage } from '../../../src/shared/midiControl'

describe('MIDI match + CC conditioning (VRS-234)', () => {
  const mapping: MidiMapping = {
    mappingId: 'm1',
    bindingId: 'dev-a',
    filter: { kinds: ['note_on'], channels: [1], data1Min: 60, data1Max: 60 },
    commandId: 'live.next',
    targetKind: 'none',
    targetId: null
  }

  it('matches channel/value filters and ignores other bindings', () => {
    const note = parseMidiMessage([0x90, 60, 100])!
    expect(messageMatchesFilter(note, mapping.filter)).toBe(true)
    expect(findMatchingMappings(note, [mapping], 'dev-a')).toHaveLength(1)
    expect(findMatchingMappings(note, [mapping], 'other')).toHaveLength(0)
    expect(findMatchingMappings(parseMidiMessage([0xf1, 0x01])!, [mapping], 'dev-a')).toHaveLength(
      0
    )
  })

  it('applies CC debounce and hysteresis', () => {
    const state = createCcConditionerState()
    const policy = { debounceMs: 50, hysteresis: 3, edge: 'any' as const }
    expect(shouldAcceptCcValue(10, 1000, policy, state)).toBe(true)
    expect(shouldAcceptCcValue(11, 1010, policy, state)).toBe(false) // hysteresis
    expect(shouldAcceptCcValue(20, 1020, policy, state)).toBe(false) // debounce
    expect(shouldAcceptCcValue(20, 1060, policy, state)).toBe(true)
  })
})
