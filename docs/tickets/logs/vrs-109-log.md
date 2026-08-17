# VRS-109 — Add normalized and search text with language-aware segmentation

**Ticket:** VRS-109  
**Epic:** 24 — Canonical Scripture Model  
**Branch:** `vrs-109`

## Design Review

**Verdict:** Proceed (additive derived columns; shared segmenter in `src/shared`)

### Blast radius

| Area                                            | Impact                                                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `src/shared/textSegmenter.ts`                   | New — `Intl.Segmenter` wrapper                                                             |
| `src/shared/textNormalization.ts`               | New — pure normalisation functions                                                         |
| `src/db/schema.ts`                              | `normalized_text`, `search_text` on `bible_verses`; `language_tag` on `bible_translations` |
| `src/db/migrations/0012_verse_derived_text.sql` | ALTER bible tables                                                                         |
| `src/db/migrateVerseText.ts`                    | Batched/resumable derivation (VRS-108 pattern)                                             |
| `src/main/verseTextDerivationDriver.ts`         | Post-`renderer-ready` background loop                                                      |
| `src/main/bibleIO.ts`                           | `languageTag` on `ParsedBible`; BCP 47 from import metadata                                |
| `src/db/repositories/bibleRepository.ts`        | Persist `languageTag`; reset derivation progress on reinstall                              |

**Unchanged:** `bible_verses.text` (raw authoritative); `searchVerses` LIKE path until VRS-129; no FTS index in this ticket.

### Duplication check

Reuses batched runner pattern from `migrateCanonicalVerses.ts` (settings progress, rowid cursor, transactions) — not a second ad-hoc migration mechanism.

### Interface proposal

- `normalizeVerseText(raw)`, `toSearchText(normalized)` — pure, testable
- `segmentSentences(text, languageTag?)`, `segmentWords(text, languageTag?)` — shared segmenter with locale fallback
- `deriveTranslation(translationId, batchSize)`, `rederiveVerseText(translationId)`, `getDerivationStatus()`
- Settings key: `verse_text_derivation:<translationId>`

### Edge cases

- `language_tag` null when importer provides no BCP 47 tag (never default to `'en'`)
- Raw `text` never updated by derivation
- Re-derivation after normalisation bug fix via `rederiveVerseText`
- `Intl.Segmenter` unavailable (older Node) — documented regex fallback for sentences/words

### Test plan

- Unit: normalisation (quotes, accents, dashes, verse artifacts); segmentation (Ephesians 1:3–14, multi-sentence verse); derivation preserves raw text; rederive restores corrupted columns; language_tag null without metadata

---

## Implementation Summary

Delivered VRS-109 on branch `vrs-109`:

1. **Shared modules** — `textNormalization.ts` (`normalizeVerseText`, `toSearchText`); `textSegmenter.ts` (`segmentSentences`, `segmentWords` via `Intl.Segmenter` with locale fallback).
2. **Schema** — `normalized_text`, `search_text` on `bible_verses`; nullable `language_tag` on `bible_translations`.
3. **Migration** `0012_verse_derived_text.sql`.
4. **Derivation** — `migrateVerseText.ts` with batched/resumable `deriveTranslation`, `rederiveVerseText`, `getDerivationStatus`.
5. **Driver** — `verseTextDerivationDriver.ts` after `renderer-ready`; schedules after bible install.
6. **Importer** — `ParsedBible.languageTag` from `xml:lang`; display `language` via `Intl.DisplayNames`; USFM leaves tag null.
7. **Tests** — 11 new cases across normalisation, segmenter, derivation, and bibleIO metadata.

### Quality gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 423/423 passed

### Next in Epic 24

- **VRS-110** — versification differences from `verse_map_exceptions`
- **VRS-129** — FTS5 index over `search_text`
