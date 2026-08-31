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

function assertGroundTruthIntervals(
  caseId: string,
  intervals: LyricFollowingFixtureCase['groundTruth']
): void {
  for (let i = 0; i < intervals.length; i += 1) {
    const interval = intervals[i]!
    if (interval.endMs < interval.startMs) {
      throw new FixtureValidationError(
        `${caseId}: groundTruth[${i}] endMs must be >= startMs (${interval.startMs} → ${interval.endMs})`
      )
    }
    if (interval.state === 'TRACKING' && interval.acceptable.length === 0) {
      throw new FixtureValidationError(
        `${caseId}: TRACKING interval[${i}] requires acceptable positions`
      )
    }
  }
}

export function parseFixtureBundle(raw: unknown): LyricFollowingFixtureBundle {
  const parsed = lyricFollowingFixtureBundleSchema.safeParse(raw)
  if (!parsed.success) {
    throw new FixtureValidationError(parsed.error.message)
  }

  for (const fixtureCase of parsed.data.cases) {
    assertMonotonicEvents(fixtureCase.id, fixtureCase.transcriptEvents, 'transcriptEvents')
    if (fixtureCase.operatorEvents) {
      assertMonotonicEvents(fixtureCase.id, fixtureCase.operatorEvents, 'operatorEvents')
    }
    assertGroundTruthIntervals(fixtureCase.id, fixtureCase.groundTruth)
  }

  return parsed.data
}
