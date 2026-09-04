/**
 * MIDI byte parse + MTC demux helpers (VRS-234).
 * Time-code messages must never enter learn/command mapping.
 */

import type { MidiMessageKind, MidiParsedMessage } from './types'

function isMtcFullFrameSysEx(data: readonly number[]): boolean {
  // F0 7F cc 01 01 hr mn sc fr F7
  return (
    data.length >= 10 &&
    data[0] === 0xf0 &&
    data[1] === 0x7f &&
    data[3] === 0x01 &&
    data[4] === 0x01 &&
    data[data.length - 1] === 0xf7
  )
}

/** True for MTC quarter-frame or MTC full-frame SysEx (VRS-175 path only). */
export function isMtcOrTimeCodeMessage(data: readonly number[]): boolean {
  if (!data.length) return false
  if (data[0] === 0xf1) return true
  return isMtcFullFrameSysEx(data)
}

export function parseMidiMessage(data: readonly number[]): MidiParsedMessage | null {
  if (!data.length) return null
  const status = data[0] & 0xff
  const raw = [...data]

  if (status === 0xf1) {
    return {
      kind: 'mtc_quarter_frame',
      channel: null,
      data1: data[1] ?? null,
      data2: null,
      raw,
      isTimeCode: true
    }
  }

  if (isMtcFullFrameSysEx(data)) {
    return {
      kind: 'mtc_full_frame',
      channel: null,
      data1: null,
      data2: null,
      raw,
      isTimeCode: true
    }
  }

  if (status === 0xfa) {
    return {
      kind: 'transport_start',
      channel: null,
      data1: null,
      data2: null,
      raw,
      isTimeCode: false
    }
  }
  if (status === 0xfb) {
    return {
      kind: 'transport_continue',
      channel: null,
      data1: null,
      data2: null,
      raw,
      isTimeCode: false
    }
  }
  if (status === 0xfc) {
    return {
      kind: 'transport_stop',
      channel: null,
      data1: null,
      data2: null,
      raw,
      isTimeCode: false
    }
  }

  const high = status & 0xf0
  const channel = (status & 0x0f) + 1
  if (high === 0x90) {
    const velocity = data[2] ?? 0
    const kind: MidiMessageKind = velocity === 0 ? 'note_off' : 'note_on'
    return {
      kind,
      channel,
      data1: data[1] ?? null,
      data2: velocity,
      raw,
      isTimeCode: false
    }
  }
  if (high === 0x80) {
    return {
      kind: 'note_off',
      channel,
      data1: data[1] ?? null,
      data2: data[2] ?? 0,
      raw,
      isTimeCode: false
    }
  }
  if (high === 0xb0) {
    return {
      kind: 'cc',
      channel,
      data1: data[1] ?? null,
      data2: data[2] ?? 0,
      raw,
      isTimeCode: false
    }
  }
  if (high === 0xc0) {
    return {
      kind: 'program_change',
      channel,
      data1: data[1] ?? null,
      data2: null,
      raw,
      isTimeCode: false
    }
  }

  return {
    kind: 'other',
    channel: status < 0xf0 ? channel : null,
    data1: data[1] ?? null,
    data2: data[2] ?? null,
    raw,
    isTimeCode: false
  }
}

/** Learn/match eligibility — rejects time code and unsupported "other". */
export function isMidiCommandEligible(message: MidiParsedMessage): boolean {
  if (message.isTimeCode) return false
  return (
    message.kind === 'note_on' ||
    message.kind === 'note_off' ||
    message.kind === 'cc' ||
    message.kind === 'program_change' ||
    message.kind === 'transport_start' ||
    message.kind === 'transport_continue' ||
    message.kind === 'transport_stop'
  )
}
