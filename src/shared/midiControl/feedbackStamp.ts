/**
 * Outbound MIDI feedback stamps for echo / loop suppression (VRS-234).
 */

export interface MidiFeedbackStamp {
  bindingId: string
  statusByte: number
  data1: number
  data2: number | null
  stateAtMs: number
  correlationHint: string | null
}

export class MidiFeedbackStampBook {
  private stamps: MidiFeedbackStamp[] = []

  constructor(
    private readonly windowMs: number = 75,
    private readonly maxEntries: number = 128
  ) {}

  clear(): void {
    this.stamps = []
  }

  record(stamp: MidiFeedbackStamp): void {
    this.stamps.push(stamp)
    if (this.stamps.length > this.maxEntries) {
      this.stamps = this.stamps.slice(-this.maxEntries)
    }
  }

  /** True when inbound looks like a recent outbound feedback echo. */
  isEcho(input: {
    bindingId: string
    statusByte: number
    data1: number
    data2: number | null
    nowMs: number
  }): boolean {
    this.stamps = this.stamps.filter((s) => input.nowMs - s.stateAtMs <= this.windowMs)
    return this.stamps.some(
      (s) =>
        s.bindingId === input.bindingId &&
        s.statusByte === input.statusByte &&
        s.data1 === input.data1 &&
        (s.data2 == null || input.data2 == null || s.data2 === input.data2)
    )
  }
}

export function encodeFeedbackBytes(input: {
  kind: 'cc' | 'note_on'
  channel: number
  data1: number
  value: number
}): { statusByte: number; data1: number; data2: number; bytes: number[] } {
  const ch = Math.min(16, Math.max(1, Math.floor(input.channel))) - 1
  const data1 = Math.min(127, Math.max(0, Math.floor(input.data1)))
  const data2 = Math.min(127, Math.max(0, Math.floor(input.value)))
  if (input.kind === 'cc') {
    const statusByte = 0xb0 | ch
    return { statusByte, data1, data2, bytes: [statusByte, data1, data2] }
  }
  const statusByte = 0x90 | ch
  return { statusByte, data1, data2, bytes: [statusByte, data1, data2] }
}
