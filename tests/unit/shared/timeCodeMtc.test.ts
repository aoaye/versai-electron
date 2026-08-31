import { MtcAssembler, observationFromMtcComponents } from '../../../src/shared/timeCode'

function qfMessages(
  hours: number,
  minutes: number,
  seconds: number,
  frames: number,
  rateBits: number
): Array<{ piece: number; nibble: number }> {
  return [
    { piece: 0, nibble: frames & 0xf },
    { piece: 1, nibble: (frames >> 4) & 0x1 },
    { piece: 2, nibble: seconds & 0xf },
    { piece: 3, nibble: (seconds >> 4) & 0x3 },
    { piece: 4, nibble: minutes & 0xf },
    { piece: 5, nibble: (minutes >> 4) & 0x3 },
    { piece: 6, nibble: hours & 0xf },
    { piece: 7, nibble: ((rateBits & 0x3) << 1) | ((hours >> 4) & 0x1) }
  ]
}

describe('MTC assembler', () => {
  it('assembles a full frame from eight quarter-frame messages', () => {
    const asm = new MtcAssembler('port-1')
    const now = 1234
    const seq = qfMessages(1, 15, 30, 10, 0b11) // 30 fps
    let output: ReturnType<typeof asm.onQuarterFrame> | undefined
    for (const { piece, nibble } of seq) {
      output = asm.onQuarterFrame(piece, nibble, now)
    }
    expect(output?.components).toEqual({
      hours: 1,
      minutes: 15,
      seconds: 30,
      frames: 10,
      frameRate: 30,
      dropFrame: false
    })
  })

  it('reports partials before all pieces arrive', () => {
    const asm = new MtcAssembler('port-1')
    const first = asm.onQuarterFrame(0, 5, 0)
    expect(first.partial).toBe(true)
    expect(first.components).toBeUndefined()
  })

  it('flags a malformed QF byte range', () => {
    const asm = new MtcAssembler('port-1')
    const result = asm.onQuarterFrame(9, 0, 0)
    expect(result.error?.code).toBe('MALFORMED_QF')
  })

  it('rejects a full-frame SysEx with out-of-range fields via SMPTE validation', () => {
    const asm = new MtcAssembler('port-1')
    const result = asm.onFullFrame(0b01100000 | 24, 0, 0, 0, 0) // hours=24 invalid
    expect(result.error?.code).toBe('MALFORMED_SYSEX')
  })

  it('assembles a full-frame SysEx directly', () => {
    const asm = new MtcAssembler('port-1')
    const rateBits = 0b11 // 30
    const hours = 0
    const hr = (rateBits << 5) | (hours & 0x1f)
    const result = asm.onFullFrame(hr, 15, 30, 10, 0)
    expect(result.components).toEqual({
      hours: 0,
      minutes: 15,
      seconds: 30,
      frames: 10,
      frameRate: 30,
      dropFrame: false
    })
  })

  it('projects an observation for downstream consumers', () => {
    const observation = observationFromMtcComponents({
      sourceId: 'port-1',
      arrivedAtWallMs: 42,
      components: {
        hours: 0,
        minutes: 0,
        seconds: 1,
        frames: 0,
        frameRate: 30,
        dropFrame: false
      },
      previousFrame: null
    })
    expect(observation.provider).toBe('MTC')
    expect(observation.sourceId).toBe('port-1')
    expect(observation.absoluteFrame).toBe(30)
    expect(observation.quality).toBe(1)
  })
})
