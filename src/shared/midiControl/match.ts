import type { MidiCcPolicy, MidiMapping, MidiMessageFilter, MidiParsedMessage } from './types'

export function messageMatchesFilter(
  message: MidiParsedMessage,
  filter: MidiMessageFilter
): boolean {
  if (!filter.kinds.includes(message.kind)) return false
  if (filter.channels.length > 0) {
    if (message.channel == null || !filter.channels.includes(message.channel)) return false
  }
  if (message.data1 != null) {
    if (filter.data1Min != null && message.data1 < filter.data1Min) return false
    if (filter.data1Max != null && message.data1 > filter.data1Max) return false
  }
  if (message.data2 != null) {
    if (filter.data2Min != null && message.data2 < filter.data2Min) return false
    if (filter.data2Max != null && message.data2 > filter.data2Max) return false
  }
  return true
}

export function findMatchingMappings(
  message: MidiParsedMessage,
  mappings: readonly MidiMapping[],
  bindingId: string
): MidiMapping[] {
  if (message.isTimeCode) return []
  return mappings.filter(
    (m) => m.bindingId === bindingId && messageMatchesFilter(message, m.filter)
  )
}

export interface CcConditionerState {
  lastAcceptedValue: number | null
  lastEmitAtMs: number
}

export function createCcConditionerState(): CcConditionerState {
  return { lastAcceptedValue: null, lastEmitAtMs: 0 }
}

/**
 * Returns true when the CC value should fire a command given debounce + hysteresis.
 */
export function shouldAcceptCcValue(
  value: number,
  nowMs: number,
  policy: MidiCcPolicy,
  state: CcConditionerState
): boolean {
  const prev = state.lastAcceptedValue
  if (prev != null) {
    const delta = value - prev
    if (Math.abs(delta) < policy.hysteresis) return false
    if (policy.edge === 'rising' && delta <= 0) return false
    if (policy.edge === 'falling' && delta >= 0) return false
  }
  if (policy.debounceMs > 0 && nowMs - state.lastEmitAtMs < policy.debounceMs) {
    return false
  }
  state.lastAcceptedValue = value
  state.lastEmitAtMs = nowMs
  return true
}
