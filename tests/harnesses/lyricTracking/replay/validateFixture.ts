import {
  lyricFollowingFixtureBundleSchema,
  type LyricFollowingFixtureBundle,
  type LyricFollowingFixtureCase
} from './types'

export class FixtureValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FixtureValidationError'
  }
}

function assertMonotonicEvents(caseId: string, events: { tMs: number }[], label: string): void {
  for (let i = 1; i < events.length; i += 1) {
    if (events[i]!.tMs < events[i - 1]!.tMs) {
      throw new FixtureValidationError(
        `${caseId}: ${label} timestamps must be non-decreasing (${events[i - 1]!.tMs} → ${events[i]!.tMs})`
      )
    }
  }
}

export function assertValidGroundTruthIntervals(
  caseId: string,
  intervals: LyricFollowingFixtureCase['groundTruth']
): void {
  for (let i = 0; i < intervals.length; i += 1) {
    const interval = intervals[i]!
    if (interval.endMs <= interval.startMs) {
      throw new FixtureValidationError(
        `${caseId}: groundTruth[${i}] must have positive duration (${interval.startMs} → ${interval.endMs})`
      )
    }
    if (i > 0 && interval.startMs < intervals[i - 1]!.endMs) {
      throw new FixtureValidationError(
        `${caseId}: groundTruth intervals must be ordered and non-overlapping`
      )
    }
    if (
      (interval.state === 'TRACKING' || interval.state === 'REACQUIRING') &&
      (interval.acceptable.length === 0 ||
        interval.acceptable.some((position) => !position.lineId?.trim()))
    ) {
      throw new FixtureValidationError(
        `${caseId}: ${interval.state} interval[${i}] requires non-empty lineId targets`
      )
    }
    for (const [positionIndex, position] of interval.acceptable.entries()) {
      if (
        (interval.state === 'TRACKING' || interval.state === 'REACQUIRING') &&
        !position.lineId?.trim()
      ) {
        throw new FixtureValidationError(
          `${caseId}: ${interval.state} groundTruth[${i}].acceptable[${positionIndex}] requires a non-empty lineId`
        )
      }
      if (!position.lineId && !position.slideId && !position.occurrenceId) {
        throw new FixtureValidationError(
          `${caseId}: groundTruth[${i}].acceptable[${positionIndex}] is empty`
        )
      }
    }
  }
}

export function parseFixtureBundle(raw: unknown): LyricFollowingFixtureBundle {
  const parsed = lyricFollowingFixtureBundleSchema.safeParse(raw)
  if (!parsed.success) {
    throw new FixtureValidationError(parsed.error.message)
  }

  const ids = new Set<string>()
  for (const fixtureCase of parsed.data.cases) {
    if (ids.has(fixtureCase.id)) {
      throw new FixtureValidationError(`Duplicate case id: ${fixtureCase.id}`)
    }
    ids.add(fixtureCase.id)
    assertMonotonicEvents(fixtureCase.id, fixtureCase.transcriptEvents, 'transcriptEvents')
    if (fixtureCase.operatorEvents) {
      assertMonotonicEvents(fixtureCase.id, fixtureCase.operatorEvents, 'operatorEvents')
    }
    assertValidGroundTruthIntervals(fixtureCase.id, fixtureCase.groundTruth)
  }

  return parsed.data
}
