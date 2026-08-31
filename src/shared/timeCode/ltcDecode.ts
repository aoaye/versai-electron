import { absoluteFrameFromComponents, frameRateFromKey, isDropFrameKey } from './smpte'
import type {
  TimeCodeFrameRate,
  TimeCodeFrameRateKey,
  TimecodeComponents,
  TimecodeObservation,
  TimecodeProviderError
} from './types'

/**
 * SMPTE LTC decoder.
 *
 * LTC (Longitudinal Time Code) is a Manchester (biphase-mark) encoded audio
 * signal at ~2400 Hz (30 fps) or lower. Each SMPTE frame is 80 bits ending
 * in a fixed sync pattern `0011111111111101` (LSB-first over the wire).
 *
 * This implementation is a pure Float32 → TimecodeObservation decoder that is
 * sufficient for the ticket's synthetic fixtures:
 *
 *   1. Extract zero-crossings from the PCM stream.
 *   2. Measure interval between crossings; short (≈ T/2) = a `1` bit half,
 *      long (≈ T) = a `0` bit. Two consecutive shorts form a `1`.
 *   3. When the sync pattern appears, parse the previous 80 bits.
 *
 * The decoder rejects malformed / partial frames rather than guessing. It is
 * intentionally not optimised for noisy live tape — that path lives in
 * VRS-182's multi-OS hardware soak.
 */

const MIN_ABS_LEVEL = 0.02
const MAX_FRAMES_PER_CALL = 64

const SYNC_WORD_BITS: readonly number[] = [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1]
const SYNC_WORD_MASK = (1 << SYNC_WORD_BITS.length) - 1
const SYNC_WORD_VALUE = SYNC_WORD_BITS.reduce<number>((acc, bit, i) => acc | (bit << i), 0)

export interface LtcDecodeParams {
  sampleRate: number
  /** Provider identity to stamp on observations/errors. */
  sourceId: string
  /** Nominal frame rate the decoder should try first — usually 30. */
  expectedFrameRate?: TimeCodeFrameRate
  /** Dropout tolerance: samples of near-silence before we assume signal loss. */
  silenceSamples?: number
}

export interface LtcDecodeResult {
  observations: TimecodeObservation[]
  errors: TimecodeProviderError[]
  /** True when the buffer contained too much silence to expect a frame. */
  wasDropout: boolean
}

/**
 * Streaming-friendly decoder. Feed successive PCM chunks via `push`; each call
 * emits every complete LTC frame it decoded, plus any structural errors.
 */
export class LtcDecoder {
  private readonly sourceId: string
  private readonly silenceSamples: number
  private previousSample: number = 0
  private lastCrossingSample: number = -1
  private samplesConsumed: number = 0
  /** Median half-bit interval in samples (updated online). */
  private halfBit: number | null = null
  /** Rolling 16-bit shift register of last decoded bits (LSB-first). */
  private syncRegister: number = 0
  private frameBits: number[] = []
  private inHalfPair = false
  private consecutiveSilentSamples = 0

  constructor(params: LtcDecodeParams) {
    if (!(params.sampleRate > 0)) {
      throw new Error(`LtcDecoder requires positive sampleRate (got ${params.sampleRate})`)
    }
    this.sourceId = params.sourceId
    this.silenceSamples = params.silenceSamples ?? Math.max(1, Math.round(params.sampleRate * 0.1))
    if (params.expectedFrameRate) {
      const nominal = params.expectedFrameRate === 29.97 ? 30 : params.expectedFrameRate
      this.halfBit = params.sampleRate / (nominal * 80 * 2)
    }
  }

  push(samples: Float32Array, arrivedAtWallMs: number): LtcDecodeResult {
    const observations: TimecodeObservation[] = []
    const errors: TimecodeProviderError[] = []
    let silent = 0

    for (let i = 0; i < samples.length; i += 1) {
      const sample = samples[i]
      if (Math.abs(sample) < MIN_ABS_LEVEL) {
        silent += 1
      } else {
        silent = 0
      }
      // Detect zero crossings — signed change of sign with the previous sample.
      const previous = this.previousSample
      this.previousSample = sample
      this.samplesConsumed += 1
      if (previous === 0 && sample === 0) continue
      if (previous >= 0 !== sample >= 0) {
        this.handleCrossing(this.samplesConsumed, arrivedAtWallMs, observations, errors)
        if (observations.length >= MAX_FRAMES_PER_CALL) break
      }
    }

    this.consecutiveSilentSamples =
      silent === samples.length ? this.consecutiveSilentSamples + silent : silent
    const wasDropout = this.consecutiveSilentSamples > this.silenceSamples

    return { observations, errors, wasDropout }
  }

  /** Reset internal decoder state (e.g. after an explicit dropout). */
  reset(): void {
    this.lastCrossingSample = -1
    this.halfBit = null
    this.syncRegister = 0
    this.frameBits = []
    this.inHalfPair = false
    this.consecutiveSilentSamples = 0
  }

  private handleCrossing(
    at: number,
    arrivedAtWallMs: number,
    observations: TimecodeObservation[],
    errors: TimecodeProviderError[]
  ): void {
    if (this.lastCrossingSample < 0) {
      this.lastCrossingSample = at
      return
    }
    const interval = at - this.lastCrossingSample
    this.lastCrossingSample = at
    if (!(interval > 0)) return

    if (this.halfBit == null) {
      // Bootstrap: assume this is a whole bit period.
      this.halfBit = interval / 2
      return
    }

    // Distinguish short (half-bit) intervals from long (whole-bit) intervals
    // relative to the current estimate. A tolerance of ±25% around 1.5× the
    // half-bit is a robust discriminator for clean signal.
    const threshold = this.halfBit * 1.5
    const isShort = interval < threshold

    // Adapt the half-bit estimate slowly (EMA) so slight drift in synthetic
    // fixtures doesn't derail decoding.
    if (isShort) {
      this.halfBit = 0.9 * this.halfBit + 0.1 * interval
    } else {
      this.halfBit = 0.9 * this.halfBit + 0.1 * (interval / 2)
    }

    if (isShort) {
      // A "1" bit is encoded as two half-bit intervals; count in pairs.
      if (this.inHalfPair) {
        this.inHalfPair = false
        this.pushBit(1, arrivedAtWallMs, observations, errors)
      } else {
        this.inHalfPair = true
      }
    } else {
      if (this.inHalfPair) {
        // A pair was interrupted by a long interval — record the pending half as
        // structural noise and reset. This keeps decoding forgiving without
        // producing spurious frames.
        this.inHalfPair = false
      }
      this.pushBit(0, arrivedAtWallMs, observations, errors)
    }
  }

  private pushBit(
    bit: 0 | 1,
    arrivedAtWallMs: number,
    observations: TimecodeObservation[],
    errors: TimecodeProviderError[]
  ): void {
    this.frameBits.push(bit)
    this.syncRegister = ((this.syncRegister >> 1) | (bit << 15)) & SYNC_WORD_MASK

    if (this.syncRegister === SYNC_WORD_VALUE && this.frameBits.length >= 80) {
      const startIndex = this.frameBits.length - 80
      const bits = this.frameBits.slice(startIndex)
      this.frameBits = []
      const parsed = parseLtcFrameBits(bits, arrivedAtWallMs, this.sourceId)
      if ('error' in parsed) {
        errors.push(parsed.error)
      } else {
        observations.push(parsed.observation)
      }
    }

    // Prevent unbounded growth if we're stuck without sync — hard cap at 200 bits.
    if (this.frameBits.length > 200) {
      this.frameBits = this.frameBits.slice(-200)
    }
  }
}

/** Parse 80 LTC bits (sync-terminated) into a `TimecodeObservation`. */
export function parseLtcFrameBits(
  bits: readonly number[],
  arrivedAtWallMs: number,
  sourceId: string
): { observation: TimecodeObservation } | { error: TimecodeProviderError } {
  if (bits.length !== 80) {
    return {
      error: {
        provider: 'LTC',
        sourceId,
        code: 'MALFORMED_LTC',
        message: `Bad LTC frame length: ${bits.length}`,
        arrivedAtWallMs
      }
    }
  }
  const nibble = (start: number, width: number): number => {
    let value = 0
    for (let i = 0; i < width; i += 1) {
      value |= (bits[start + i] & 1) << i
    }
    return value
  }

  const framesUnits = nibble(0, 4)
  const framesTens = nibble(8, 2)
  const dropFrame = (bits[10] & 1) === 1
  const secondsUnits = nibble(16, 4)
  const secondsTens = nibble(24, 3)
  const minutesUnits = nibble(32, 4)
  const minutesTens = nibble(40, 3)
  const hoursUnits = nibble(48, 4)
  const hoursTens = nibble(56, 2)

  const frames = framesTens * 10 + framesUnits
  const seconds = secondsTens * 10 + secondsUnits
  const minutes = minutesTens * 10 + minutesUnits
  const hours = hoursTens * 10 + hoursUnits

  // Sync word check
  for (let i = 0; i < SYNC_WORD_BITS.length; i += 1) {
    if ((bits[64 + i] & 1) !== SYNC_WORD_BITS[i]) {
      return {
        error: {
          provider: 'LTC',
          sourceId,
          code: 'MALFORMED_LTC',
          message: 'Sync word mismatch',
          arrivedAtWallMs
        }
      }
    }
  }

  // Frame rate is inferred from the maximum observed frames field. LTC does not
  // carry an explicit rate — decoders trust the labelled frames field with the
  // drop-frame bit as a tie-break.
  const inferredRateKey: TimeCodeFrameRateKey = dropFrame
    ? '29.97-DF'
    : frames > 24
      ? '30'
      : frames > 23
        ? '25'
        : '24'
  const frameRate = frameRateFromKey(inferredRateKey)
  const dropFrameFlag = isDropFrameKey(inferredRateKey)

  const components: TimecodeComponents = {
    hours,
    minutes,
    seconds,
    frames,
    frameRate,
    dropFrame: dropFrameFlag
  }
  try {
    const absoluteFrame = absoluteFrameFromComponents(components)
    return {
      observation: {
        provider: 'LTC',
        sourceId,
        arrivedAtWallMs,
        components,
        absoluteFrame,
        quality: 1,
        wrappedDay: false
      }
    }
  } catch (err) {
    return {
      error: {
        provider: 'LTC',
        sourceId,
        code: 'MALFORMED_LTC',
        message: err instanceof Error ? err.message : String(err),
        arrivedAtWallMs
      }
    }
  }
}

/** Encode 80 clean LTC bits for a component tuple (test fixture helper). */
export function encodeLtcFrameBits(components: TimecodeComponents): number[] {
  const { hours, minutes, seconds, frames, dropFrame } = components
  const framesUnits = frames % 10
  const framesTens = Math.floor(frames / 10)
  const secondsUnits = seconds % 10
  const secondsTens = Math.floor(seconds / 10)
  const minutesUnits = minutes % 10
  const minutesTens = Math.floor(minutes / 10)
  const hoursUnits = hours % 10
  const hoursTens = Math.floor(hours / 10)

  const bits = new Array<number>(80).fill(0)
  const writeNibble = (start: number, width: number, value: number): void => {
    for (let i = 0; i < width; i += 1) {
      bits[start + i] = (value >> i) & 1
    }
  }
  writeNibble(0, 4, framesUnits)
  writeNibble(8, 2, framesTens)
  bits[10] = dropFrame ? 1 : 0
  writeNibble(16, 4, secondsUnits)
  writeNibble(24, 3, secondsTens)
  writeNibble(32, 4, minutesUnits)
  writeNibble(40, 3, minutesTens)
  writeNibble(48, 4, hoursUnits)
  writeNibble(56, 2, hoursTens)
  for (let i = 0; i < SYNC_WORD_BITS.length; i += 1) {
    bits[64 + i] = SYNC_WORD_BITS[i]
  }
  return bits
}

/**
 * Synthesize clean biphase-mark PCM for a stream of 80-bit LTC frames.
 *
 * Biphase-mark encoding:
 *   - Level transitions at EVERY bit boundary.
 *   - Additional mid-bit transition for a "1" bit only.
 */
export function synthesizeLtcPcm(
  frames: readonly TimecodeComponents[],
  sampleRate: number,
  amplitude: number = 0.9
): Float32Array {
  if (frames.length === 0) return new Float32Array(0)
  const nominalRate = frames[0].frameRate === 29.97 ? 30 : frames[0].frameRate
  const samplesPerBit = sampleRate / (nominalRate * 80)
  const samplesPerHalfBit = samplesPerBit / 2
  const totalSamples = Math.ceil(samplesPerBit * 80 * frames.length)
  const out = new Float32Array(totalSamples)
  let level = amplitude
  let sampleIndex = 0

  const writeHalfBit = (): void => {
    const end = Math.min(totalSamples, sampleIndex + Math.round(samplesPerHalfBit))
    for (let i = sampleIndex; i < end; i += 1) out[i] = level
    sampleIndex = end
  }

  for (const frame of frames) {
    const bits = encodeLtcFrameBits(frame)
    for (const bit of bits) {
      level = -level
      writeHalfBit()
      if (bit === 1) {
        level = -level
      }
      writeHalfBit()
    }
  }
  return out.subarray(0, sampleIndex)
}
