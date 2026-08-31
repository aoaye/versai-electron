import {
  absoluteFrameFromComponents,
  frameRateFromKey,
  frameRateKeyFor,
  isDropFrameKey
} from './smpte'
import type {
  TimeCodeFrameRate,
  TimeCodeFrameRateKey,
  TimecodeComponents,
  TimecodeObservation,
  TimecodeProviderError
} from './types'

/**
 * MIDI Time Code (MTC) assembler.
 *
 * MTC delivers time in one of two forms:
 *
 *   - **Quarter-frame (QF)** messages: `F1 nn` where `nn`'s high 3 bits pick
 *     the piece (0..7) and low 4 bits carry the nibble. Eight messages
 *     assemble one full frame; consecutive frames arrive interleaved so the
 *     encoded time is 2 frames behind the wall clock. Pieces 0-3 carry
 *     frame/seconds/minutes low nibbles, 4-7 the high nibbles (+ rate).
 *
 *   - **Full-frame SysEx**: `F0 7F cc 01 01 hr mn sc fr F7`, where `hr` carries
 *     both the rate (2 bits) and hours (5 bits). Used at seek / play.
 *
 * The assembler is pure and returns `TimecodeComponents` when a frame is fully
 * assembled. Malformed or out-of-order QF sequences yield a structured error.
 */

export interface MtcAssemblerResult {
  components?: TimecodeComponents
  error?: TimecodeProviderError
  /** True when the message advanced state but did not yet produce a full frame. */
  partial?: boolean
}

const RATE_KEYS: readonly TimeCodeFrameRateKey[] = ['24', '25', '29.97-DF', '30']

function rateKeyFromRateBits(bits: number): TimeCodeFrameRateKey {
  return RATE_KEYS[bits & 0b11] ?? '30'
}

interface AssemblerState {
  frameLo: number
  frameHi: number
  secondsLo: number
  secondsHi: number
  minutesLo: number
  minutesHi: number
  hoursLo: number
  hoursHi: number
  /** Track which pieces have arrived since the last assembled frame. */
  received: number // bitmask 0..7
}

function emptyState(): AssemblerState {
  return {
    frameLo: 0,
    frameHi: 0,
    secondsLo: 0,
    secondsHi: 0,
    minutesLo: 0,
    minutesHi: 0,
    hoursLo: 0,
    hoursHi: 0,
    received: 0
  }
}

const ALL_PIECES = 0b11111111

export class MtcAssembler {
  private readonly sourceId: string
  private state: AssemblerState = emptyState()
  private lastRateKey: TimeCodeFrameRateKey | null = null
  private lastAssembledFrame: TimecodeComponents | null = null

  constructor(sourceId: string) {
    this.sourceId = sourceId
  }

  /** Reset internal state (e.g. after a jump or reconnect). */
  reset(): void {
    this.state = emptyState()
  }

  /**
   * Ingest one quarter-frame message. `piece` is the high 3 bits of the QF
   * payload byte (0..7). `nibble` is the low 4 bits.
   *
   * The eighth piece (7) triggers full-frame assembly. Per SMPTE the reported
   * time refers to the frame that *started* two frames ago.
   */
  onQuarterFrame(piece: number, nibble: number, arrivedAtWallMs: number): MtcAssemblerResult {
    if (piece < 0 || piece > 7 || nibble < 0 || nibble > 0xf) {
      return {
        error: {
          provider: 'MTC',
          sourceId: this.sourceId,
          code: 'MALFORMED_QF',
          message: `Bad QF piece=${piece} nibble=${nibble}`,
          arrivedAtWallMs
        }
      }
    }

    switch (piece) {
      case 0:
        this.state.frameLo = nibble
        break
      case 1:
        this.state.frameHi = nibble & 0b1
        break
      case 2:
        this.state.secondsLo = nibble
        break
      case 3:
        this.state.secondsHi = nibble & 0b11
        break
      case 4:
        this.state.minutesLo = nibble
        break
      case 5:
        this.state.minutesHi = nibble & 0b11
        break
      case 6:
        this.state.hoursLo = nibble
        break
      case 7: {
        this.state.hoursHi = nibble & 0b1
        const rateBits = (nibble >> 1) & 0b11
        this.state.received |= 1 << piece
        // Only assemble when we've seen all eight pieces since the last frame.
        if (this.state.received !== ALL_PIECES) {
          return { partial: true }
        }
        const components = this.assemble(rateKeyFromRateBits(rateBits))
        this.state.received = 0
        if (!components) {
          return {
            error: {
              provider: 'MTC',
              sourceId: this.sourceId,
              code: 'MALFORMED_QF',
              message: 'QF sequence produced out-of-range components',
              arrivedAtWallMs
            }
          }
        }
        this.lastAssembledFrame = components
        return { components }
      }
      default:
        break
    }

    this.state.received |= 1 << piece
    return { partial: true }
  }

  /** Full-frame SysEx: `F0 7F cc 01 01 hr mn sc fr F7`. */
  onFullFrame(
    hr: number,
    mn: number,
    sc: number,
    fr: number,
    arrivedAtWallMs: number
  ): MtcAssemblerResult {
    if (
      !Number.isInteger(hr) ||
      !Number.isInteger(mn) ||
      !Number.isInteger(sc) ||
      !Number.isInteger(fr) ||
      hr < 0 ||
      mn < 0 ||
      sc < 0 ||
      fr < 0 ||
      hr > 0xff ||
      mn > 0xff ||
      sc > 0xff ||
      fr > 0xff
    ) {
      return {
        error: {
          provider: 'MTC',
          sourceId: this.sourceId,
          code: 'MALFORMED_SYSEX',
          message: `Bad full-frame bytes: hr=${hr} mn=${mn} sc=${sc} fr=${fr}`,
          arrivedAtWallMs
        }
      }
    }
    const rateBits = (hr >> 5) & 0b11
    const rateKey = rateKeyFromRateBits(rateBits)
    const rate = frameRateFromKey(rateKey)
    const hours = hr & 0b11111
    const minutes = mn & 0b111111
    const seconds = sc & 0b111111
    const frames = fr & 0b11111
    this.lastRateKey = rateKey
    const components = normalizeComponents(
      { hours, minutes, seconds, frames, frameRate: rate, dropFrame: isDropFrameKey(rateKey) },
      arrivedAtWallMs,
      this.sourceId
    )
    if ('error' in components) return { error: components.error }
    this.lastAssembledFrame = components.components
    return { components: components.components }
  }

  /**
   * Best-effort last-known SMPTE rate. QF and SysEx both carry a 2-bit rate
   * indicator; if neither has been received yet we return null.
   */
  getDetectedRate(): TimeCodeFrameRate | null {
    if (this.lastRateKey) return frameRateFromKey(this.lastRateKey)
    if (this.lastAssembledFrame) return this.lastAssembledFrame.frameRate
    return null
  }

  private assemble(rateKey: TimeCodeFrameRateKey): TimecodeComponents | null {
    this.lastRateKey = rateKey
    const rate = frameRateFromKey(rateKey)
    const hours = (this.state.hoursHi << 4) | this.state.hoursLo
    const minutes = (this.state.minutesHi << 4) | this.state.minutesLo
    const seconds = (this.state.secondsHi << 4) | this.state.secondsLo
    const frames = (this.state.frameHi << 4) | this.state.frameLo
    if (hours > 23 || minutes > 59 || seconds > 59) return null
    return {
      hours,
      minutes,
      seconds,
      frames,
      frameRate: rate,
      dropFrame: isDropFrameKey(rateKey)
    }
  }
}

interface NormalizedComponents {
  components: TimecodeComponents
}

interface NormalizeError {
  error: TimecodeProviderError
}

function normalizeComponents(
  components: TimecodeComponents,
  arrivedAtWallMs: number,
  sourceId: string
): NormalizedComponents | NormalizeError {
  try {
    absoluteFrameFromComponents(components)
    return { components }
  } catch (err) {
    return {
      error: {
        provider: 'MTC',
        sourceId,
        code: 'MALFORMED_SYSEX',
        message: err instanceof Error ? err.message : String(err),
        arrivedAtWallMs
      }
    }
  }
}

/** Build a normalized `TimecodeObservation` from an assembler output. */
export function observationFromMtcComponents(input: {
  sourceId: string
  arrivedAtWallMs: number
  components: TimecodeComponents
  previousFrame: number | null
}): TimecodeObservation {
  const absoluteFrame = absoluteFrameFromComponents(input.components)
  const wrappedDay = input.previousFrame != null && absoluteFrame < input.previousFrame - 3600 // rough half-day
  return {
    provider: 'MTC',
    sourceId: input.sourceId,
    arrivedAtWallMs: input.arrivedAtWallMs,
    components: input.components,
    absoluteFrame,
    quality: 1,
    wrappedDay
  }
}

/** Encode the detected rate for diagnostics/mapping. */
export function frameRateKeyFromComponents(components: TimecodeComponents): TimeCodeFrameRateKey {
  return frameRateKeyFor(components.frameRate, components.dropFrame)
}
