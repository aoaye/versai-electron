import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import { songAnomalyReviewDecisions } from '../schema'
import type {
  AnomalyReviewDecisionKind,
  AnomalyReviewDecisionRecord
} from '../../shared/songModel/anomalyReviewTypes'
import { newSongModelId } from '../../shared/songModel/ids'

export async function listAnomalyReviewDecisions(
  songVersionId: string
): Promise<AnomalyReviewDecisionRecord[]> {
  const db = getDb()
  const rows = db
    .select()
    .from(songAnomalyReviewDecisions)
    .where(eq(songAnomalyReviewDecisions.songVersionId, songVersionId))
    .all()
  return rows.map((row) => ({
    songId: row.songId,
    songVersionId: row.songVersionId,
    findingKey: row.findingKey,
    sourceHash: row.sourceHash,
    decision: row.decision as AnomalyReviewDecisionKind,
    createdAt: row.createdAt
  }))
}

export async function recordAnomalyReviewDecision(input: {
  songId: string
  songVersionId: string
  findingKey: string
  sourceHash: string
  decision: AnomalyReviewDecisionKind
}): Promise<AnomalyReviewDecisionRecord> {
  const db = getDb()
  const now = new Date()
  const existing = db
    .select()
    .from(songAnomalyReviewDecisions)
    .where(eq(songAnomalyReviewDecisions.songVersionId, input.songVersionId))
    .all()
    .find((row) => row.findingKey === input.findingKey)

  if (existing) {
    db.update(songAnomalyReviewDecisions)
      .set({
        sourceHash: input.sourceHash,
        decision: input.decision,
        createdAt: now
      })
      .where(eq(songAnomalyReviewDecisions.id, existing.id))
      .run()
    return {
      songId: input.songId,
      songVersionId: input.songVersionId,
      findingKey: input.findingKey,
      sourceHash: input.sourceHash,
      decision: input.decision,
      createdAt: now
    }
  }

  const id = newSongModelId()
  db.insert(songAnomalyReviewDecisions)
    .values({
      id,
      songId: input.songId,
      songVersionId: input.songVersionId,
      findingKey: input.findingKey,
      sourceHash: input.sourceHash,
      decision: input.decision,
      createdAt: now
    })
    .run()

  return {
    songId: input.songId,
    songVersionId: input.songVersionId,
    findingKey: input.findingKey,
    sourceHash: input.sourceHash,
    decision: input.decision,
    createdAt: now
  }
}
