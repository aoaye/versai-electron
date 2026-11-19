import {
  serviceUnderstandingFixtureBundleSchema,
  type ServiceUnderstandingFixtureBundle,
  type ServiceUnderstandingFixtureCase,
  type ServiceUnderstandingProvenanceSource
} from './types'

export class FixtureValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FixtureValidationError'
  }
}

/** Sources allowed in the checked-in CI corpus path. */
export const CI_SAFE_PROVENANCE_SOURCES: ReadonlySet<ServiceUnderstandingProvenanceSource> =
  new Set(['synthetic', 'redacted', 'licensed'])

function assertMonotonicServiceUs(
  caseId: string,
  events: { serviceUs: number }[],
  label: string
): void {
  for (let i = 1; i < events.length; i += 1) {
    if (events[i]!.serviceUs < events[i - 1]!.serviceUs) {
      throw new FixtureValidationError(
        `${caseId}: ${label} serviceUs must be non-decreasing (${events[i - 1]!.serviceUs} → ${events[i]!.serviceUs})`
      )
    }
  }
}

function assertMonotonicStartServiceUs(
  caseId: string,
  events: { startServiceUs: number }[],
  label: string
): void {
  for (let i = 1; i < events.length; i += 1) {
    if (events[i]!.startServiceUs < events[i - 1]!.startServiceUs) {
      throw new FixtureValidationError(
        `${caseId}: ${label} startServiceUs must be non-decreasing (${events[i - 1]!.startServiceUs} → ${events[i]!.startServiceUs})`
      )
    }
  }
}

export function assertValidPhaseGroundTruth(
  caseId: string,
  intervals: ServiceUnderstandingFixtureCase['groundTruthPhases']
): void {
  for (let i = 0; i < intervals.length; i += 1) {
    const interval = intervals[i]!
    if (interval.endServiceUs <= interval.startServiceUs) {
      throw new FixtureValidationError(
        `${caseId}: groundTruthPhases[${i}] must have positive duration (${interval.startServiceUs} → ${interval.endServiceUs})`
      )
    }
    if (i > 0 && interval.startServiceUs < intervals[i - 1]!.endServiceUs) {
      throw new FixtureValidationError(
        `${caseId}: groundTruthPhases intervals must be ordered and non-overlapping`
      )
    }
  }
}

export function assertCiSafeProvenance(
  source: ServiceUnderstandingProvenanceSource,
  options: { allowLocalConsented?: boolean } = {}
): void {
  if (source === 'local_consented' && !options.allowLocalConsented) {
    throw new FixtureValidationError(
      'CI corpus refuses local_consented provenance; keep private corpora outside the checked-in path'
    )
  }
  if (!CI_SAFE_PROVENANCE_SOURCES.has(source) && source !== 'local_consented') {
    throw new FixtureValidationError(`Unknown provenance source: ${source}`)
  }
}

export function parseFixtureBundle(
  raw: unknown,
  options: { allowLocalConsented?: boolean } = {}
): ServiceUnderstandingFixtureBundle {
  const parsed = serviceUnderstandingFixtureBundleSchema.safeParse(raw)
  if (!parsed.success) {
    throw new FixtureValidationError(parsed.error.message)
  }

  assertCiSafeProvenance(parsed.data.provenance.source, options)

  const ids = new Set<string>()
  for (const fixtureCase of parsed.data.cases) {
    if (ids.has(fixtureCase.id)) {
      throw new FixtureValidationError(`Duplicate case id: ${fixtureCase.id}`)
    }
    ids.add(fixtureCase.id)
    assertMonotonicServiceUs(fixtureCase.id, fixtureCase.factualEvents, 'factualEvents')
    assertMonotonicStartServiceUs(
      fixtureCase.id,
      fixtureCase.transcriptSegments,
      'transcriptSegments'
    )
    if (fixtureCase.corrections) {
      assertMonotonicStartServiceUs(fixtureCase.id, fixtureCase.corrections, 'corrections')
      const knownSegments = new Map(
        fixtureCase.transcriptSegments.map((segment) => [segment.id, segment.startServiceUs])
      )
      for (const correction of fixtureCase.corrections) {
        const supersededId = correction.supersedesSegmentId?.trim()
        if (!supersededId) {
          throw new FixtureValidationError(
            `${fixtureCase.id}: corrections require supersedesSegmentId`
          )
        }
        const priorStart = knownSegments.get(supersededId)
        if (priorStart === undefined) {
          throw new FixtureValidationError(
            `${fixtureCase.id}: correction ${correction.id} supersedes unknown segment ${supersededId}`
          )
        }
        if (correction.startServiceUs < priorStart) {
          throw new FixtureValidationError(
            `${fixtureCase.id}: correction ${correction.id} startServiceUs (${correction.startServiceUs}) must be >= superseded segment start (${priorStart})`
          )
        }
        // Later corrections may supersede earlier correction tips in the same case.
        knownSegments.set(correction.id, correction.startServiceUs)
      }
    }
    if (fixtureCase.operatorPhaseAnchors) {
      assertMonotonicServiceUs(
        fixtureCase.id,
        fixtureCase.operatorPhaseAnchors,
        'operatorPhaseAnchors'
      )
    }
    assertValidPhaseGroundTruth(fixtureCase.id, fixtureCase.groundTruthPhases)
    if (fixtureCase.groundTruthTopics) {
      for (let i = 0; i < fixtureCase.groundTruthTopics.length; i += 1) {
        const topic = fixtureCase.groundTruthTopics[i]!
        if (topic.endServiceUs <= topic.startServiceUs) {
          throw new FixtureValidationError(
            `${fixtureCase.id}: groundTruthTopics[${i}] must have positive duration`
          )
        }
      }
    }
    if (fixtureCase.groundTruthFacts) {
      for (let i = 0; i < fixtureCase.groundTruthFacts.length; i += 1) {
        const fact = fixtureCase.groundTruthFacts[i]!
        if (fact.endServiceUs != null && fact.endServiceUs < fact.startServiceUs) {
          throw new FixtureValidationError(
            `${fixtureCase.id}: groundTruthFacts[${i}] endServiceUs must be >= startServiceUs`
          )
        }
      }
    }
  }

  return parsed.data as ServiceUnderstandingFixtureBundle
}
