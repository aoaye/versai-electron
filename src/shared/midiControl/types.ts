/** MIDI control contracts (VRS-234). Mapping executes only through VRS-230. */

export const MIDI_CONTROL_PROFILE_VERSION = 1 as const
export const MIDI_INTEGRATION_CAPABILITY = 'integration.midi' as const

export type MidiMessageKind =
  | 'note_on'
  | 'note_off'
  | 'cc'
  | 'program_change'
  | 'transport_start'
  | 'transport_continue'
  | 'transport_stop'
  | 'mtc_quarter_frame'
  | 'mtc_full_frame'
  | 'other'

export type MidiDeviceRole = 'input' | 'output'
export type MidiDeviceMatchState = 'bound' | 'unbound' | 'ambiguous'

export interface MidiParsedMessage {
  kind: MidiMessageKind
  /** 1–16 when channel voice; null for system messages. */
  channel: number | null
  data1: number | null
  data2: number | null
  raw: number[]
  /** True when this message must never enter learn/command mapping (VRS-175 path). */
  isTimeCode: boolean
}

export interface MidiDeviceBinding {
  bindingId: string
  role: MidiDeviceRole
  nameHint: string | null
  manufacturerHint: string | null
  lastPortId: string | null
  matchState: MidiDeviceMatchState
}

export type MidiCcEdgeMode = 'any' | 'rising' | 'falling'

export interface MidiMessageFilter {
  kinds: readonly MidiMessageKind[]
  /** Empty = omni. Channels are 1–16. */
  channels: readonly number[]
  data1Min?: number
  data1Max?: number
  data2Min?: number
  data2Max?: number
}

export interface MidiCcPolicy {
  debounceMs: number
  hysteresis: number
  edge: MidiCcEdgeMode
}

export interface MidiMapping {
  mappingId: string
  bindingId: string
  filter: MidiMessageFilter
  commandId: string
  targetKind: 'none' | 'agenda_item' | 'slide' | 'section' | 'timer' | 'output'
  targetId: string | null
  ccPolicy?: MidiCcPolicy
  /** Optional feedback event id from production-control registry. */
  feedbackEventId?: string | null
  /** Outbound CC/note for feedback when set. */
  feedbackOut?: {
    kind: 'cc' | 'note_on'
    channel: number
    data1: number
  } | null
  /** Preferred Web MIDI output port id for feedback (never inferred by input name alone). */
  feedbackOutputPortId?: string | null
  label?: string
}

export interface MidiControlProfile {
  version: typeof MIDI_CONTROL_PROFILE_VERSION
  enabled: boolean
  devices: MidiDeviceBinding[]
  mappings: MidiMapping[]
}

export interface MidiLearnCapture {
  bindingId: string
  portId: string | null
  nameHint: string | null
  manufacturerHint: string | null
  message: MidiParsedMessage
  capturedAtMs: number
}

export interface MidiControlSettings {
  /** Off by default — no MIDI command dispatch until enabled. */
  enabled: boolean
}

export function defaultMidiControlSettings(): MidiControlSettings {
  return { enabled: false }
}

export function normalizeMidiControlSettings(raw: unknown): MidiControlSettings {
  if (!raw || typeof raw !== 'object') return defaultMidiControlSettings()
  const o = raw as Record<string, unknown>
  return { enabled: o.enabled === true }
}

export function emptyMidiControlProfile(): MidiControlProfile {
  return {
    version: MIDI_CONTROL_PROFILE_VERSION,
    enabled: false,
    devices: [],
    mappings: []
  }
}
