/**
 * Device binding resolution (VRS-234).
 * Never auto-attaches by device name alone — only an exact lastPortId match binds.
 */

import type { MidiDeviceBinding, MidiDeviceMatchState, MidiDeviceRole } from './types'

export interface MidiPortSnapshot {
  portId: string
  name: string | null
  manufacturer: string | null
  role: MidiDeviceRole
}

/**
 * Resolve bindings against currently visible ports.
 * Name hints are display-only; missing/reordered ports stay unbound.
 */
export function resolveDeviceBindings(
  bindings: readonly MidiDeviceBinding[],
  ports: readonly MidiPortSnapshot[]
): MidiDeviceBinding[] {
  return bindings.map((binding) => {
    const candidates = ports.filter((p) => p.role === binding.role)
    let matchState: MidiDeviceMatchState = 'unbound'
    let lastPortId = binding.lastPortId

    if (binding.lastPortId) {
      const byId = candidates.find((p) => p.portId === binding.lastPortId)
      if (byId) {
        return { ...binding, matchState: 'bound', lastPortId: byId.portId }
      }
    }

    const nameMatches = candidates.filter((p) => {
      if (!binding.nameHint) return false
      return (p.name ?? '') === binding.nameHint
    })
    if (nameMatches.length > 1) {
      matchState = 'ambiguous'
      lastPortId = binding.lastPortId
    } else {
      matchState = 'unbound'
    }

    return { ...binding, matchState, lastPortId }
  })
}
