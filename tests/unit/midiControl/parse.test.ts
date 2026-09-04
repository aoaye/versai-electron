import {
  isMidiCommandEligible,
  isMtcOrTimeCodeMessage,
  parseMidiMessage
} from '../../../src/shared/midiControl'

describe('MIDI parse + MTC demux (VRS-234)', () => {
  it('rejects MTC quarter-frame as time code and non-learnable', () => {
    expect(isMtcOrTimeCodeMessage([0xf1, 0x01])).toBe(true)
    const msg = parseMidiMessage([0xf1, 0x01])
    expect(msg?.isTimeCode).toBe(true)
    expect(msg?.kind).toBe('mtc_quarter_frame')
    expect(isMidiCommandEligible(msg!)).toBe(false)
  })

  it('rejects MTC full-frame SysEx', () => {
    const sysex = [0xf0, 0x7f, 0x7f, 0x01, 0x01, 0x20, 0x00, 0x00, 0x00, 0xf7]
    expect(isMtcOrTimeCodeMessage(sysex)).toBe(true)
    const msg = parseMidiMessage(sysex)
    expect(msg?.kind).toBe('mtc_full_frame')
    expect(isMidiCommandEligible(msg!)).toBe(false)
  })

  it('parses note, CC, program change, and transport', () => {
    expect(parseMidiMessage([0x90, 60, 100])?.kind).toBe('note_on')
    expect(parseMidiMessage([0x90, 60, 0])?.kind).toBe('note_off')
    expect(parseMidiMessage([0xb0, 7, 64])?.kind).toBe('cc')
    expect(parseMidiMessage([0xc0, 12])?.kind).toBe('program_change')
    expect(parseMidiMessage([0xfa])?.kind).toBe('transport_start')
    expect(parseMidiMessage([0xfb])?.kind).toBe('transport_continue')
    expect(parseMidiMessage([0xfc])?.kind).toBe('transport_stop')
    for (const bytes of [[0x90, 60, 100], [0xb0, 7, 64], [0xc0, 12], [0xfa]] as number[][]) {
      expect(isMidiCommandEligible(parseMidiMessage(bytes)!)).toBe(true)
    }
  })
})
