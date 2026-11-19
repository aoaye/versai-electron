import type {
  GroundTruthNoteCitation,
  NoteEvidenceMetricValues,
  PredictedNoteCitation,
  ReplayTranscriptSegment,
  ServiceUnderstandingPrediction
} from './types'

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator
}

function collectPredictedNotes(
  predictions: ServiceUnderstandingPrediction[]
): PredictedNoteCitation[] {
  const byId = new Map<string, PredictedNoteCitation>()
  for (const prediction of predictions) {
    for (const note of prediction.predictedNotes ?? []) {
      byId.set(note.noteId, note)
    }
  }
  return [...byId.values()]
}

/**
 * Note citation coverage + unsupported claim rate.
 * citationCoverage = cited evidence IDs that exist in case segments / total cited.
 * unsupportedClaimRate prefers predicted notes when present; otherwise GT unsupported flags.
 * Null when groundTruthNotes is empty/absent.
 */
export function scoreNoteEvidenceCase(
  groundTruthNotes: GroundTruthNoteCitation[] | undefined,
  transcriptSegments: ReplayTranscriptSegment[],
  corrections: ReplayTranscriptSegment[] | undefined,
  predictions: ServiceUnderstandingPrediction[] = []
): NoteEvidenceMetricValues {
  const notes = groundTruthNotes ?? []
  if (notes.length === 0) {
    return { citationCoverage: null, unsupportedClaimRate: null }
  }

  const knownSegmentIds = new Set(
    [...transcriptSegments, ...(corrections ?? [])].map((segment) => segment.id)
  )
  const predictedNotes = collectPredictedNotes(predictions)
  const citationSource =
    predictedNotes.length > 0
      ? predictedNotes.map((note) => note.citedEvidenceIds)
      : notes.map((note) => note.citedEvidenceIds)

  let citedTotal = 0
  let citedKnown = 0
  for (const citedIds of citationSource) {
    for (const id of citedIds) {
      citedTotal += 1
      if (knownSegmentIds.has(id)) citedKnown += 1
    }
  }

  const unsupportedSource = predictedNotes.length > 0 ? predictedNotes : notes
  const unsupportedCount = unsupportedSource.filter((note) => note.unsupported === true).length

  return {
    citationCoverage: ratio(citedKnown, citedTotal),
    unsupportedClaimRate: ratio(unsupportedCount, unsupportedSource.length)
  }
}

export function aggregateNoteEvidenceMetrics(
  values: NoteEvidenceMetricValues[]
): NoteEvidenceMetricValues {
  const coverageSamples = values
    .map((value) => value.citationCoverage)
    .filter((value): value is number => value !== null)
  const unsupportedSamples = values
    .map((value) => value.unsupportedClaimRate)
    .filter((value): value is number => value !== null)
  return {
    citationCoverage:
      coverageSamples.length === 0
        ? null
        : coverageSamples.reduce((sum, value) => sum + value, 0) / coverageSamples.length,
    unsupportedClaimRate:
      unsupportedSamples.length === 0
        ? null
        : unsupportedSamples.reduce((sum, value) => sum + value, 0) / unsupportedSamples.length
  }
}
