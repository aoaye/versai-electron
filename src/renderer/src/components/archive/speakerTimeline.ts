export interface TimelineSpeakerSegment {
  readonly startSeconds: number
  readonly endSeconds: number
  readonly label: string
  readonly color: string
  /** Only unreviewed solo turns may be grouped. */
  readonly automaticVoiceId?: string
}

// Keep raw turns for playback and accessibility. Collapse a sub-two-pixel
// interruption only between substantial contiguous spans of the same voice.
export function speakerColourRuns(
  segments: readonly TimelineSpeakerSegment[],
  duration: number,
  width: number
): TimelineSpeakerSegment[] {
  if (!(duration > 0 && Number.isFinite(duration))) return []
  const runs: TimelineSpeakerSegment[] = []
  for (const segment of segments) {
    if (!Number.isFinite(segment.startSeconds) || !Number.isFinite(segment.endSeconds)) continue
    const startSeconds = Math.max(0, segment.startSeconds)
    const endSeconds = Math.min(duration, segment.endSeconds)
    if (endSeconds <= startSeconds) continue
    const last = runs.at(-1)
    if (
      last &&
      last.automaticVoiceId &&
      last.automaticVoiceId === segment.automaticVoiceId &&
      last.endSeconds === startSeconds &&
      last.label === segment.label &&
      last.color === segment.color
    )
      runs[runs.length - 1] = { ...last, endSeconds }
    else runs.push({ ...segment, startSeconds, endSeconds })
  }
  if (!(width > 0 && Number.isFinite(width))) return runs
  const result: TimelineSpeakerSegment[] = []
  const hidden = new Set<number>()
  let coveredUntil = 0
  for (let i = 0; i < runs.length; i++) {
    const left = runs[i]!
    const mid = runs[i + 1],
      right = runs[i + 2]
    if (
      mid &&
      right &&
      left.automaticVoiceId &&
      mid.automaticVoiceId &&
      left.automaticVoiceId === right.automaticVoiceId &&
      left.automaticVoiceId !== mid.automaticVoiceId &&
      left.label === right.label &&
      left.color === right.color &&
      coveredUntil <= left.startSeconds &&
      left.endSeconds === mid.startSeconds &&
      mid.endSeconds === right.startSeconds &&
      (runs[i + 3]?.startSeconds ?? Infinity) >= right.endSeconds &&
      left.endSeconds - left.startSeconds >= 2 &&
      right.endSeconds - right.startSeconds >= 2 &&
      mid.endSeconds - mid.startSeconds <= 1 &&
      ((mid.endSeconds - mid.startSeconds) * width) / duration < 2
    ) {
      hidden.add(i + 1)
    }
    coveredUntil = Math.max(coveredUntil, left.endSeconds)
  }
  for (const [index, run] of runs.entries()) {
    if (hidden.has(index)) continue
    if (hidden.has(index - 1)) {
      const previous = result[result.length - 1]!
      result[result.length - 1] = { ...previous, endSeconds: run.endSeconds }
    } else result.push(run)
  }
  return result
}

// Use a binary lookup for ordered, disjoint runs. Preserve the existing
// first-match rule when older review data contains overlapping intervals.
export function speakerLookup(
  segments: readonly TimelineSpeakerSegment[]
): (seconds: number) => string {
  if (segments.some((s, i) => i > 0 && segments[i - 1]!.endSeconds > s.startSeconds))
    return (seconds) =>
      segments.find((s) => s.startSeconds <= seconds && seconds < s.endSeconds)?.label ?? ''
  return (seconds) => {
    let lo = 0,
      hi = segments.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (segments[mid]!.endSeconds <= seconds) lo = mid + 1
      else hi = mid
    }
    const turn = segments[lo]
    return turn && turn.startSeconds <= seconds ? turn.label : ''
  }
}
