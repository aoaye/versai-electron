import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import { songTaxonomyReviewDecisions } from '../schema'
import type { TaxonomyReviewDecisionKind } from '../../shared/songModel/taxonomyReviewTypes'
import type { TaxonomyReviewDecisionRecord } from '../../shared/songModel/taxonomyReviewTypes'
import { newSongModelId } from '../../shared/songModel/ids'

export async function listTaxonomyReviewDecisions(
  songVersionId: string
): Promise<TaxonomyReviewDecisionRecord[]> {
  const db = getDb()
  return db
    .select()
    .from(songTaxonomyReviewDecisions)
    .where(eq(songTaxonomyReviewDecisions.songVersionId, songVersionId))
    .all()
    .map((row) => ({
      songId: row.songId,
      songVersionId: row.songVersionId,
      findingKey: row.findingKey,
      sourceHash: row.sourceHash,
      decision: row.decision as TaxonomyReviewDecisionKind,
      createdAt: row.createdAt
    }))
}

export async function recordTaxonomyReviewDecision(input: {
  songId: string
  songVersionId: string
  findingKey: string
  sourceHash: string
  decision: TaxonomyReviewDecisionKind
}): Promise<TaxonomyReviewDecisionRecord> {
  const db = getDb()
  const now = new Date()
  const existing = db
    .select()
    .from(songTaxonomyReviewDecisions)
    .where(eq(songTaxonomyReviewDecisions.songVersionId, input.songVersionId))
    .all()
    .find((row) => row.findingKey === input.findingKey)

  if (existing) {
    db.update(songTaxonomyReviewDecisions)
      .set({
        sourceHash: input.sourceHash,
        decision: input.decision,
        createdAt: now
      })
      .where(eq(songTaxonomyReviewDecisions.id, existing.id))
      .run()
  } else {
    db.insert(songTaxonomyReviewDecisions)
      .values({
        id: newSongModelId(),
        songId: input.songId,
        songVersionId: input.songVersionId,
        findingKey: input.findingKey,
        sourceHash: input.sourceHash,
        decision: input.decision,
        createdAt: now
      })
      .run()
  }

  return {
    songId: input.songId,
    songVersionId: input.songVersionId,
    findingKey: input.findingKey,
    sourceHash: input.sourceHash,
    decision: input.decision,
    createdAt: now
  }
}
