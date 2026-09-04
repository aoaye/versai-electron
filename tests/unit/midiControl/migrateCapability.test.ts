import {
  emptyMidiControlProfile,
  migrateMidiControlProfile,
  MIDI_CONTROL_PROFILE_VERSION,
  MIDI_INTEGRATION_CAPABILITY,
  resolveDeviceBindings
} from '../../../src/shared/midiControl'
import { buildCapabilityCatalogue } from '../../../src/shared/capabilities'

describe('MIDI migrate + device match + capability (VRS-234)', () => {
  it('migrates unknown version best-effort without wiping mappings', () => {
    const migrated = migrateMidiControlProfile({
      version: 99,
      enabled: true,
      devices: [
        {
          bindingId: 'b1',
          role: 'input',
          nameHint: 'Pad',
          manufacturerHint: null,
          lastPortId: 'p1',
          matchState: 'bound'
        }
      ],
      mappings: [
        {
          mappingId: 'm1',
          bindingId: 'b1',
          filter: { kinds: ['note_on'], channels: [1], data1Min: 36, data1Max: 36 },
          commandId: 'live.take',
          targetKind: 'none',
          targetId: null
        },
        {
          mappingId: 'bad',
          bindingId: 'b1',
          filter: { kinds: ['mtc_quarter_frame'], channels: [] },
          commandId: 'live.take',
          targetKind: 'none',
          targetId: null
        }
      ]
    })
    expect(migrated.version).toBe(MIDI_CONTROL_PROFILE_VERSION)
    expect(migrated.enabled).toBe(true)
    expect(migrated.devices).toHaveLength(1)
    expect(migrated.mappings).toHaveLength(1)
    expect(migrated.mappings[0].commandId).toBe('live.take')
  })

  it('never silently attaches when a unique name matches without lastPortId', () => {
    const profile = emptyMidiControlProfile()
    profile.devices = [
      {
        bindingId: 'b1',
        role: 'input',
        nameHint: 'Controller',
        manufacturerHint: null,
        lastPortId: null,
        matchState: 'unbound'
      }
    ]
    const resolved = resolveDeviceBindings(profile.devices, [
      { portId: 'a', name: 'Controller', manufacturer: null, role: 'input' }
    ])
    expect(resolved[0].matchState).toBe('unbound')
    expect(resolved[0].lastPortId).toBeNull()
  })

  it('marks ambiguous when multiple name matches exist without lastPortId', () => {
    const resolved = resolveDeviceBindings(
      [
        {
          bindingId: 'b1',
          role: 'input',
          nameHint: 'Controller',
          manufacturerHint: null,
          lastPortId: null,
          matchState: 'unbound'
        }
      ],
      [
        { portId: 'a', name: 'Controller', manufacturer: null, role: 'input' },
        { portId: 'b', name: 'Controller', manufacturer: null, role: 'input' }
      ]
    )
    expect(resolved[0].matchState).toBe('ambiguous')
    expect(resolved[0].lastPortId).toBeNull()
  })

  it('marks missing devices unbound without stealing another port', () => {
    const resolved = resolveDeviceBindings(
      [
        {
          bindingId: 'b1',
          role: 'input',
          nameHint: 'Missing',
          manufacturerHint: null,
          lastPortId: 'gone',
          matchState: 'bound'
        }
      ],
      [{ portId: 'other', name: 'Other', manufacturer: null, role: 'input' }]
    )
    expect(resolved[0].matchState).toBe('unbound')
  })

  it('registers integration.midi in the capability catalogue', () => {
    const catalogue = buildCapabilityCatalogue()
    expect(catalogue.capabilities.some((c) => c.key === MIDI_INTEGRATION_CAPABILITY)).toBe(true)
  })
})
