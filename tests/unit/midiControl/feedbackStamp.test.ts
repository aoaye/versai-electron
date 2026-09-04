import { encodeFeedbackBytes, MidiFeedbackStampBook } from '../../../src/shared/midiControl'

describe('MIDI feedback stamps (VRS-234)', () => {
  it('suppresses echo within the window and clears on reconnect', () => {
    const book = new MidiFeedbackStampBook(75)
    const encoded = encodeFeedbackBytes({ kind: 'cc', channel: 1, data1: 7, value: 64 })
    book.record({
      bindingId: 'dev',
      statusByte: encoded.statusByte,
      data1: encoded.data1,
      data2: encoded.data2,
      stateAtMs: 1000,
      correlationHint: 'c1'
    })
    expect(
      book.isEcho({
        bindingId: 'dev',
        statusByte: encoded.statusByte,
        data1: encoded.data1,
        data2: encoded.data2,
        nowMs: 1040
      })
    ).toBe(true)
    expect(
      book.isEcho({
        bindingId: 'dev',
        statusByte: encoded.statusByte,
        data1: encoded.data1,
        data2: encoded.data2,
        nowMs: 1200
      })
    ).toBe(false)
    book.record({
      bindingId: 'dev',
      statusByte: encoded.statusByte,
      data1: encoded.data1,
      data2: encoded.data2,
      stateAtMs: 2000,
      correlationHint: null
    })
    book.clear()
    expect(
      book.isEcho({
        bindingId: 'dev',
        statusByte: encoded.statusByte,
        data1: encoded.data1,
        data2: encoded.data2,
        nowMs: 2010
      })
    ).toBe(false)
  })
})
