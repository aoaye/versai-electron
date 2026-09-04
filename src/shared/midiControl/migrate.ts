import {
  emptyMidiControlProfile,
  MIDI_CONTROL_PROFILE_VERSION,
  type MidiControlProfile,
  type MidiDeviceBinding,
  type MidiMapping,
  type MidiMessageFilter,
  type MidiMessageKind
} from './types'

const COMMAND_KINDS: ReadonlySet<MidiMessageKind> = new Set([
  'note_on',
  'note_off',
  'cc',
  'program_change',
  'transport_start',
  'transport_continue',
  'transport_stop'
])

function asRecord(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null
}

function migrateFilter(raw: unknown): MidiMessageFilter | null {
  const o = asRecord(raw)
  if (!o) return null
  const kindsRaw = Array.isArray(o.kinds) ? o.kinds : []
  const kinds = kindsRaw.filter(
    (k): k is MidiMessageKind => typeof k === 'string' && COMMAND_KINDS.has(k as MidiMessageKind)
  )
  if (!kinds.length) return null
  const channels = Array.isArray(o.channels)
    ? o.channels.filter((c): c is number => typeof c === 'number' && c >= 1 && c <= 16)
    : []
  return {
    kinds,
    channels,
    data1Min: typeof o.data1Min === 'number' ? o.data1Min : undefined,
    data1Max: typeof o.data1Max === 'number' ? o.data1Max : undefined,
    data2Min: typeof o.data2Min === 'number' ? o.data2Min : undefined,
    data2Max: typeof o.data2Max === 'number' ? o.data2Max : undefined
  }
}

function migrateDevice(raw: unknown): MidiDeviceBinding | null {
  const o = asRecord(raw)
  if (!o || typeof o.bindingId !== 'string' || !o.bindingId) return null
  const role = o.role === 'output' ? 'output' : 'input'
  const matchState =
    o.matchState === 'bound' || o.matchState === 'ambiguous' || o.matchState === 'unbound'
      ? o.matchState
      : 'unbound'
  return {
    bindingId: o.bindingId,
    role,
    nameHint: typeof o.nameHint === 'string' ? o.nameHint : null,
    manufacturerHint: typeof o.manufacturerHint === 'string' ? o.manufacturerHint : null,
    lastPortId: typeof o.lastPortId === 'string' ? o.lastPortId : null,
    matchState
  }
}

function migrateMapping(raw: unknown): MidiMapping | null {
  const o = asRecord(raw)
  if (!o || typeof o.mappingId !== 'string' || !o.mappingId) return null
  if (typeof o.bindingId !== 'string' || !o.bindingId) return null
  if (typeof o.commandId !== 'string' || !o.commandId) return null
  const filter = migrateFilter(o.filter)
  if (!filter) return null
  const targetKind =
    o.targetKind === 'agenda_item' ||
    o.targetKind === 'slide' ||
    o.targetKind === 'section' ||
    o.targetKind === 'timer' ||
    o.targetKind === 'output'
      ? o.targetKind
      : 'none'
  const mapping: MidiMapping = {
    mappingId: o.mappingId,
    bindingId: o.bindingId,
    filter,
    commandId: o.commandId,
    targetKind,
    targetId: typeof o.targetId === 'string' ? o.targetId : null
  }
  if (o.ccPolicy && typeof o.ccPolicy === 'object') {
    const cc = o.ccPolicy as Record<string, unknown>
    mapping.ccPolicy = {
      debounceMs: typeof cc.debounceMs === 'number' ? Math.max(0, cc.debounceMs) : 40,
      hysteresis: typeof cc.hysteresis === 'number' ? Math.max(0, cc.hysteresis) : 2,
      edge: cc.edge === 'rising' || cc.edge === 'falling' ? cc.edge : 'any'
    }
  }
  if (typeof o.feedbackEventId === 'string') mapping.feedbackEventId = o.feedbackEventId
  if (o.feedbackOut && typeof o.feedbackOut === 'object') {
    const fo = o.feedbackOut as Record<string, unknown>
    if (
      (fo.kind === 'cc' || fo.kind === 'note_on') &&
      typeof fo.channel === 'number' &&
      typeof fo.data1 === 'number'
    ) {
      mapping.feedbackOut = { kind: fo.kind, channel: fo.channel, data1: fo.data1 }
    }
  }
  if (typeof o.feedbackOutputPortId === 'string') {
    mapping.feedbackOutputPortId = o.feedbackOutputPortId
  }
  if (typeof o.label === 'string') mapping.label = o.label
  return mapping
}

/**
 * Load/migrate a profile from disk. Unknown future versions keep devices/mappings
 * best-effort so downgrade does not wipe operator work.
 */
export function migrateMidiControlProfile(raw: unknown): MidiControlProfile {
  const empty = emptyMidiControlProfile()
  const o = asRecord(raw)
  if (!o) return empty

  const devices = Array.isArray(o.devices)
    ? o.devices.map(migrateDevice).filter((d): d is MidiDeviceBinding => d != null)
    : []
  const mappings = Array.isArray(o.mappings)
    ? o.mappings.map(migrateMapping).filter((m): m is MidiMapping => m != null)
    : []

  return {
    version: MIDI_CONTROL_PROFILE_VERSION,
    enabled: o.enabled === true,
    devices,
    mappings
  }
}
