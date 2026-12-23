import {
  boundDocumentRecoverySnapshot,
  createEmptyDocumentRecoverySnapshot,
  DOCUMENT_RECOVERY_MAX_BYTES,
  DOCUMENT_RECOVERY_MAX_SESSIONS,
  normalizeDocumentRecoverySnapshot
} from '../../src/shared/documentSessionRecovery'

describe('documentSessionRecovery', () => {
  it('normalizes valid recovery snapshots', () => {
    const raw = {
      schemaVersion: 1,
      savedAt: 42,
      sessions: [
        {
          sessionId: 'sess-1',
          kind: 'song',
          title: 'Draft Song',
          isDirty: true,
          draft: { kind: 'song', title: 'Draft Song', payload: '{"lyrics":[]}' }
        }
      ]
    }
    expect(normalizeDocumentRecoverySnapshot(raw)?.sessions).toHaveLength(1)
  })

  it('bounds session count and payload bytes', () => {
    const sessions = Array.from({ length: DOCUMENT_RECOVERY_MAX_SESSIONS + 3 }, (_, i) => ({
      sessionId: `sess-${i}`,
      kind: 'song' as const,
      title: `Song ${i}`,
      isDirty: i % 2 === 0,
      draft: {
        kind: 'song' as const,
        title: `Song ${i}`,
        payload: 'x'.repeat(1024)
      }
    }))
    const bounded = boundDocumentRecoverySnapshot({
      ...createEmptyDocumentRecoverySnapshot(),
      savedAt: 1,
      sessions
    })
    expect(bounded.sessions.length).toBeLessThanOrEqual(DOCUMENT_RECOVERY_MAX_SESSIONS)
    const totalPayload = bounded.sessions.reduce(
      (sum, entry) => sum + (entry.draft?.payload?.length ?? 0),
      0
    )
    expect(totalPayload).toBeLessThanOrEqual(DOCUMENT_RECOVERY_MAX_BYTES)
  })

  it('rejects incompatible schema versions', () => {
    expect(
      normalizeDocumentRecoverySnapshot({
        schemaVersion: 99,
        savedAt: 1,
        sessions: []
      })
    ).toBeNull()
  })
})

it('counts UTF-8 bytes and metadata on both paths and refuses ambiguous session identities', () => {
  const snapshot = createEmptyDocumentRecoverySnapshot()
  const entry = { kind: 'song' as const, sessionId: 'a', title: '歌'.repeat(180000), isDirty: true }
  snapshot.sessions = [entry]
  expect(boundDocumentRecoverySnapshot(snapshot).sessions).toEqual([])
  expect(normalizeDocumentRecoverySnapshot(snapshot)).toBeNull()
  entry.title = 'Hymn'
  snapshot.sessions.push(entry)
  expect(normalizeDocumentRecoverySnapshot(snapshot)).toBeNull()
  snapshot.sessions = [{ ...entry, sessionId: '__proto__' }]
  expect(normalizeDocumentRecoverySnapshot(snapshot)).toBeNull()
  snapshot.sessions = Array.from({ length: 9 }, (_, i) => ({ ...entry, sessionId: String(i) }))
  expect(normalizeDocumentRecoverySnapshot(snapshot)).toBeNull()
})
