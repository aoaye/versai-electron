import type { TimeCodeFrameRate, TimeCodeFrameRateKey, TimecodeComponents } from './types'

/**
 * SMPTE frame numbering with authoritative 29.97 drop-frame handling.
 *
 * Non-drop rates use straight `HH*3600*N + MM*60*N + SS*N + FF` numbering.
 * 29.97 drop-frame follows SMPTE ST 12-1: skip frames 00 and 01 at the start
 * of every minute except every tenth minute (00, 10, 20, 30, 40, 50).
 *
 * Numbers correspond to _the frame index of the labelled instant_ — not to
 * physical frames elapsed. That is what SMPTE HH:MM:SS:FF actually encodes.
 */

export const FRAME_RATE_KEYS = [
  '23.976',
  '24',
  '25',
  '29.97-ND',
  '29.97-DF',
  '30'
] as const satisfies readonly TimeCodeFrameRateKey[]

/**
 * Nominal integer frame count per second for each rate. 23.976/29.97 both use
 * the ceiling nominal `24`/`30` for HH:MM:SS:FF wheel numbering — the fractional
 * rate lives in the wall-clock projection, not the frame counter.
 */
export function nominalFramesPerSecond(rate: TimeCodeFrameRate): number {
  switch (rate) {
    case 23.976:
    case 24:
      return 24
    case 25:
      return 25
    case 29.97:
    case 30:
      return 30
    default: {
      // exhaustiveness safety
      const exhaustive: never = rate
      throw new Error(`Unknown frame rate: ${String(exhaustive)}`)
    }
  }
}

export function frameRateFromKey(key: TimeCodeFrameRateKey): TimeCodeFrameRate {
  switch (key) {
    case '23.976':
      return 23.976
    case '24':
      return 24
    case '25':
      return 25
    case '29.97-ND':
    case '29.97-DF':
      return 29.97
    case '30':
      return 30
    default: {
      const exhaustive: never = key
      throw new Error(`Unknown frame rate key: ${String(exhaustive)}`)
    }
  }
}

export function frameRateKeyFor(rate: TimeCodeFrameRate, dropFrame: boolean): TimeCodeFrameRateKey {
  if (rate === 23.976) return '23.976'
  if (rate === 24) return '24'
  if (rate === 25) return '25'
  if (rate === 30) return '30'
  return dropFrame ? '29.97-DF' : '29.97-ND'
}

/** True when this key represents drop-frame numbering. */
export function isDropFrameKey(key: TimeCodeFrameRateKey): boolean {
  return key === '29.97-DF'
}

/** Whole-day maximum frame count for a rate (exclusive upper bound). */
export function framesPerDay(rate: TimeCodeFrameRate, dropFrame: boolean): number {
  if (rate === 29.97 && dropFrame) {
    // 24h * 60 minutes = 1440 minutes.
    // 24h * 6 tenth-minutes = 144 tenth-minutes (dropped = 0).
    // Other 1296 minutes drop 2 frames each = 2592 frames dropped in a day.
    return 24 * 60 * 60 * 30 - 2592
  }
  return 24 * 60 * 60 * nominalFramesPerSecond(rate)
}

function assertRange(components: TimecodeComponents): void {
  const { hours, minutes, seconds, frames, frameRate, dropFrame } = components
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    !Number.isInteger(seconds) ||
    !Number.isInteger(frames)
  ) {
    throw new Error('Timecode components must be integers')
  }
  if (hours < 0 || hours > 23) throw new Error(`Bad hours: ${hours}`)
  if (minutes < 0 || minutes > 59) throw new Error(`Bad minutes: ${minutes}`)
  if (seconds < 0 || seconds > 59) throw new Error(`Bad seconds: ${seconds}`)
  const maxFrame = nominalFramesPerSecond(frameRate) - 1
  if (frames < 0 || frames > maxFrame) {
    throw new Error(`Bad frames: ${frames} for rate ${frameRate}`)
  }
  if (dropFrame) {
    if (frameRate !== 29.97) {
      throw new Error(`Drop-frame only valid at 29.97 (got ${frameRate})`)
    }
    // Frames 00 and 01 of minutes not divisible by 10 are skipped.
    if (seconds === 0 && minutes % 10 !== 0 && frames < 2) {
      throw new Error(`Invalid drop-frame labelling: minute ${minutes} cannot use frame ${frames}`)
    }
  }
}

/** HH:MM:SS:FF (labelled) → absolute frame index from midnight. */
export function absoluteFrameFromComponents(components: TimecodeComponents): number {
  assertRange(components)
  const { hours, minutes, seconds, frames, frameRate, dropFrame } = components
  const fps = nominalFramesPerSecond(frameRate)

  if (frameRate === 29.97 && dropFrame) {
    // See SMPTE ST 12-1. Every minute except every 10th drops 2 frames from
    // its labelling, so a minute has 30*60 - 2 = 1798 frames on the wheel
    // except minute-index 0,10,20,30,40,50 which have 1800.
    const totalMinutes = hours * 60 + minutes
    const droppedFrames = 2 * (totalMinutes - Math.floor(totalMinutes / 10))
    return hours * 3600 * 30 + minutes * 60 * 30 + seconds * 30 + frames - droppedFrames
  }

  return hours * 3600 * fps + minutes * 60 * fps + seconds * fps + frames
}

/** Absolute frame index → HH:MM:SS:FF labelled components (with wrap). */
export function componentsFromAbsoluteFrame(
  absoluteFrame: number,
  rate: TimeCodeFrameRate,
  dropFrame: boolean
): TimecodeComponents {
  if (!Number.isFinite(absoluteFrame)) {
    throw new Error(`Bad absolute frame: ${absoluteFrame}`)
  }
  const perDay = framesPerDay(rate, dropFrame)
  let frame = Math.trunc(absoluteFrame) % perDay
  if (frame < 0) frame += perDay

  if (rate === 29.97 && dropFrame) {
    // Inverse of the drop-frame numbering. We solve for the labelled minute
    // by iterating whole minutes forward — cheaper than the modular gymnastics
    // and easier to reason about at boundaries. Per-day frame count is small
    // (≈ 2.6e6), but we still avoid iterating every minute by using groups
    // of 10 minutes (17982 frames each) then residual minutes.
    const framesPer10Minutes = 17982 // 10 * 1800 - 9 * 2
    const groupIndex = Math.floor(frame / framesPer10Minutes)
    let remaining = frame - groupIndex * framesPer10Minutes
    let minutes = groupIndex * 10
    // Minute 0 in each group is a non-drop minute (1800 frames).
    if (remaining < 1800) {
      // still in the non-drop minute
    } else {
      remaining -= 1800
      minutes += 1
      // Subsequent 9 minutes drop 2 frames each = 1798 frames.
      const extraMinutes = Math.floor(remaining / 1798)
      minutes += extraMinutes
      remaining -= extraMinutes * 1798
    }
    const hours = Math.floor(minutes / 60) % 24
    const displayMinutes = minutes % 60
    // Within a minute the frame numbering is straight, except that in
    // non-tenth minutes the first two labels (00, 01) are skipped.
    const isTenthMinute = displayMinutes % 10 === 0
    const startingFrameOffset = isTenthMinute ? 0 : 2
    const framesIntoMinute = remaining + startingFrameOffset
    const secondsInMinute = Math.floor(framesIntoMinute / 30)
    const framesInSecond = framesIntoMinute - secondsInMinute * 30
    return {
      hours,
      minutes: displayMinutes,
      seconds: secondsInMinute,
      frames: framesInSecond,
      frameRate: rate,
      dropFrame: true
    }
  }

  const fps = nominalFramesPerSecond(rate)
  const secondsTotal = Math.floor(frame / fps)
  const frames = frame - secondsTotal * fps
  const seconds = secondsTotal % 60
  const minutesTotal = Math.floor(secondsTotal / 60)
  const minutes = minutesTotal % 60
  const hours = Math.floor(minutesTotal / 60) % 24
  return { hours, minutes, seconds, frames, frameRate: rate, dropFrame }
}

/**
 * Detect a mid-24h wrap between two SMPTE absolute frame counters. Returns
 * `true` when the counter appears to have gone backwards further than half
 * a day — i.e. the operator is watching 23:59:59:29 → 00:00:00:00 continuity.
 */
export function detectDayWrap(previousFrame: number, nextFrame: number, perDay: number): boolean {
  if (nextFrame >= previousFrame) return false
  return previousFrame - nextFrame > perDay / 2
}

/** Convert a normalized `TimecodeComponents` into microseconds of wall time. */
export function componentsToMicroseconds(components: TimecodeComponents): number {
  const { hours, minutes, seconds, frames, frameRate } = components
  // Fractional rates use the real rate for wall projection, not the nominal.
  const secondsFromClock = hours * 3600 + minutes * 60 + seconds
  const frameSeconds = frames / frameRate
  return Math.round((secondsFromClock + frameSeconds) * 1_000_000)
}
