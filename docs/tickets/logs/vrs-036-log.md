# VRS-036 — Implement Lyric Section Model: Completion Log

**Branch:** `vrs-036`  
**Merged to:** `main`

---

## What Was Done

### Approach

Rather than a separate `song_sections` DB table (original plan), a lightweight **inline `[bracket]` marker syntax** was implemented in the flat lyrics textarea. This required zero schema changes and keeps the editor feeling like a plain text editor — familiar to users migrating from ProPresenter, OpenLP, or similar tools.

### 1. Shared Types (`src/shared/types.ts`)

- Added `SongSectionType` union: `'verse' | 'chorus' | 'bridge' | 'tag' | 'outro'`
- Added `ParsedSection` interface: `{ type, label, content, index }`

### 2. Lyrics Parser Utility (`src/renderer/src/utils/lyricsParser.ts`)

Three pure, independently testable functions:

- **`parseLyricsIntoSections(lyrics)`** — scans line-by-line for `[type]` markers (regex `/^\[(\w+)\]$/i`), counts per-type occurrences for auto-numbering (Verse 1, Verse 2…), and collects content between markers.
- **`deriveArrangementString(sections)`** — produces a compact arrangement string (e.g. `"V1 C2 V3 C4"`) written to `songs.verse_arrangement` on every save.
- **`stripSectionMarkers(lyrics)`** — removes all `[type]` lines before slide-splitting for presentation, so markers never appear on screen.

### 3. Unit Tests (`tests/unit/utils/lyricsParser.test.ts`)

17 tests, all passing. Covers: empty input, plain text fallback, single/multiple markers, case-insensitivity, all five types, content trimming, unknown token fallback, index assignment, pre-marker content ignored, arrangement string generation, and marker stripping.

### 4. SongEditor (`src/renderer/src/components/workspace/SongEditor.tsx`)

Full rewrite with:

- **`[` bracket command palette** — triggers when `[` is typed at the start of a line. Shows a floating listbox (positioned above the textarea) with all five section types as colour-coded options. Arrow key navigation, Enter/Tab to insert, Escape to dismiss without inserting. Typing after `[` filters the list in real time.
- **Live arrangement pill row** — displays below the textarea, updates on every keystroke. Each parsed section becomes a colour-coded monospace token (V1 · C2 · V3…). When no sections are tagged, a muted hint is shown.
- **"How to use" button** — replaces the old Info icon tooltip, opens the help modal.
- **`verseArrangement` derived on save** — `deriveArrangementString()` is called in the submit handler; the result replaces the old passthrough value.

### 5. Help Modal (`src/renderer/src/components/workspace/SongEditorHelpModal.tsx`)

Full modal (rendered via React portal) covering four features:

1. Slide splitting (blank lines)
2. Section tags (colour-coded chips for all five types)
3. Auto-numbering
4. Live arrangement display (example pill row)

Closes on Escape or backdrop click. Framer Motion enter/exit animations.

### 6. App.tsx — Marker Stripping (`src/renderer/src/App.tsx`)

- Imported `stripSectionMarkers` from the new utility.
- Applied it before the `lyrics.split(/\n\s*\n+/)` call at all three slide-generation sites: `handlePreviewLibrarySong`, `handleAddSongToFlow`, `handleLiveLibrarySong`.
- Ensures `[verse]`, `[chorus]` etc. never appear as slide content on the live output.

---

## Issues Encountered

- Two unit tests had incorrect expectations: the `stripSectionMarkers` blank-line test expected an exact string that didn't account for the filter-then-join behaviour; the arrangement shortcode test was initially correct but had a comment mismatch. Both fixed before final commit.

## Files Changed

| File                                                            | Change                                          |
| --------------------------------------------------------------- | ----------------------------------------------- |
| `src/shared/types.ts`                                           | Added `SongSectionType`, `ParsedSection`        |
| `src/renderer/src/utils/lyricsParser.ts`                        | **NEW** — parser utility                        |
| `tests/unit/utils/lyricsParser.test.ts`                         | **NEW** — 17 unit tests                         |
| `src/renderer/src/components/workspace/SongEditor.tsx`          | Full rewrite — palette, pill, help button       |
| `src/renderer/src/components/workspace/SongEditorHelpModal.tsx` | **NEW** — help modal                            |
| `src/renderer/src/App.tsx`                                      | Strip markers before slide generation (3 sites) |
