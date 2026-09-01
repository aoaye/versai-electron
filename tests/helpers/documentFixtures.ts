/**
 * Deterministic mixed-document fixtures for VRS-202 verification matrix.
 */

import type { RestorableDocumentDescriptor } from '../../src/shared/documentSessionSnapshot'
import type { DocumentRecoveryEntry } from '../../src/shared/documentSessionRecovery'
import type { SlideInfo } from '../../src/shared/types'

export const MIXED_SONG_RESOURCE_IDS = {
  savedA: 'fixture-song-a',
  savedB: 'fixture-song-b',
  unsavedToken: 'fixture-draft-token'
} as const

export const MIXED_DECK_RESOURCE_IDS = {
  native: 'fixture-deck-native',
  imported: 'fixture-deck-imported',
  missing: 'fixture-deck-missing'
} as const

export function nativeDeckFixture(overrides?: Partial<SlideInfo>): SlideInfo {
  const now = new Date('2024-06-01T12:00:00Z')
  return {
    id: MIXED_DECK_RESOURCE_IDS.native,
    title: 'Native Announcements',
    content: JSON.stringify({
      slides: [{ id: 'n1', text: 'Welcome' }],
      loop: true
    }),
    createdAt: now,
    updatedAt: now,
    ...overrides
  }
}

export function importedDeckFixture(overrides?: Partial<SlideInfo>): SlideInfo {
  const now = new Date('2024-06-01T12:00:00Z')
  return {
    id: MIXED_DECK_RESOURCE_IDS.imported,
    title: 'Imported Deck',
    content: JSON.stringify({
      format: 'proclaim',
      slides: [{ id: 'i1', text: 'Imported slide' }],
      loop: false
    }),
    createdAt: now,
    updatedAt: now,
    ...overrides
  }
}

export function mixedDocumentDescriptors(
  sessionIds: readonly [string, string, string, string]
): RestorableDocumentDescriptor[] {
  const [songSaved, songDraft, deckNative, deckImported] = sessionIds
  return [
    {
      schemaVersion: 1,
      sessionId: songSaved,
      kind: 'song',
      title: 'Song A',
      resourceRef: { kind: 'song', resourceId: MIXED_SONG_RESOURCE_IDS.savedA },
      updatedAt: 1
    },
    {
      schemaVersion: 1,
      sessionId: songDraft,
      kind: 'song',
      title: 'Untitled Song',
      resourceRef: { kind: 'song', unsavedToken: MIXED_SONG_RESOURCE_IDS.unsavedToken },
      updatedAt: 2
    },
    {
      schemaVersion: 1,
      sessionId: deckNative,
      kind: 'slide-deck',
      title: 'Native Announcements',
      resourceRef: { kind: 'slide-deck', resourceId: MIXED_DECK_RESOURCE_IDS.native },
      updatedAt: 3
    },
    {
      schemaVersion: 1,
      sessionId: deckImported,
      kind: 'slide-deck',
      title: 'Imported Deck',
      resourceRef: { kind: 'slide-deck', resourceId: MIXED_DECK_RESOURCE_IDS.imported },
      updatedAt: 4
    }
  ]
}

export function dirtySongRecoveryEntry(sessionId: string): DocumentRecoveryEntry {
  return {
    sessionId,
    kind: 'song',
    title: 'Draft Song',
    unsavedToken: MIXED_SONG_RESOURCE_IDS.unsavedToken,
    isDirty: true,
    draft: {
      kind: 'song',
      title: 'Draft Song',
      payload: JSON.stringify({
        title: 'Draft Song',
        artist: null,
        composer: null,
        lyrics: '[Verse 1]\nRecovered line',
        verseArrangement: null,
        isFavorite: false
      })
    }
  }
}
