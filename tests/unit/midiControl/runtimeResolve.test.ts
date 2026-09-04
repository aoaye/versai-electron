import { resolveBindingForPort } from '../../../src/renderer/src/midiControl/midiControlRuntime'
import type { MidiDeviceBinding } from '../../../src/shared/midiControl'

describe('MIDI runtime binding resolve (VRS-234)', () => {
  it('matches only by lastPortId, never by name', () => {
    const devices: MidiDeviceBinding[] = [
      {
        bindingId: 'stable',
        role: 'input',
        nameHint: 'Pad',
        manufacturerHint: null,
        lastPortId: 'port-a',
        matchState: 'bound'
      }
    ]
    expect(resolveBindingForPort(devices, 'port-a')?.bindingId).toBe('stable')
    expect(resolveBindingForPort(devices, 'port-b')).toBeNull()
  })
})
