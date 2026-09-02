import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import {
  listAnomalyReviewDecisions,
  recordAnomalyReviewDecision
} from '../../../src/db/repositories/songAnomalyReviewRepository'
import { detectSongAnomalies } from '../../../src/shared/songModel/detectSongAnomalies'
import { filterSuppressedFindings } from '../../../src/shared/songModel/anomalyReviewTypes'
import { createSong } from '../../../src/db/repositories/songRepository'
import { getSongStructure } from '../../../src/db/repositories/songRepository'
import { scanSongAnomalies } from '../../../src/db/repositories/songAnomalyScan'

describe('song anomaly review repository (VRS-213)', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false, finalizeCanonical: false })
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('suppresses dismissed findings until source hash changes', async () => {
    await createSong(
      {
        id: 's1',
        title: 'Long line song',
        lyrics: `[verse]\n${'word '.repeat(80)}`,
        createdAt: new Date(),
        updatedAt: new Date()
      },
      []
    )
    const structure = (await getSongStructure('s1'))!
    const scan = detectSongAnomalies(structure, 's1')
    const finding = scan.anomalies.find((entry) => entry.code === 'long_line')
    expect(finding).toBeTruthy()
    if (!finding) return

    await recordAnomalyReviewDecision({
      songId: 's1',
      songVersionId: structure.version.id,
      findingKey: finding.findingKey,
      sourceHash: scan.sourceHash,
      decision: 'dismissed'
    })

    const decisions = await listAnomalyReviewDecisions(structure.version.id)
    const filtered = filterSuppressedFindings(scan.anomalies, scan.sourceHash, decisions)
    expect(filtered.some((entry) => entry.findingKey === finding.findingKey)).toBe(false)
  })

  it('scanSongAnomalies returns deterministic findings for saved songs', async () => {
    await createSong(
      {
        id: 's1',
        title: 'Long line song',
        lyrics: `[verse]\n${'word '.repeat(80)}`,
        createdAt: new Date(),
        updatedAt: new Date()
      },
      []
    )
    const structure = (await getSongStructure('s1'))!
    const scan = await scanSongAnomalies('s1', structure)
    expect(scan.anomalies.some((entry) => entry.code === 'long_line')).toBe(true)
  })
})
