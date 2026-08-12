# VRS-048 — Implement PowerPoint Import Pipeline

**Ticket:** VRS-048  
**Epic:** 11 (Slides Module)  
**Status:** Complete (hardened 2026-08-07)  
**Opened:** (Epic 11 — original PowerPoint import pipeline)  
**Updated:** 2026-08-07  
**Branch / PR:** `fix/agenda-temp-imports` → [PR #20](https://github.com/aoaye/versai-electron/pull/20)

---

## Summary

Best-effort multi-stage PowerPoint (and related presentation) import: pixel-faithful slide rasters when possible, text extraction for search/convert, plus PDF/ODP paths. Post–Epic 17 work finished the incomplete VRS-048 pipeline so real church PPTX/PDF files import with visuals.

## Product model (clarified 2026-08-07)

- **Library** = permanent media / songs / slide decks.
- **Agenda** (renamed from Service Flow) = temporary order-of-service; one-off PPTX/PDF/ODP/media can attach to Agenda without cluttering the library.
- Imported PPTX display uses **static slide images** (no PowerPoint animations); VersAI owns transitions.
- Convert-to-native keeps the designed visual as a **background image** plus editable text.

## Visual import cascade (2026-08-07)

First stage that produces slide images wins; text-only is last resort. Toasts name the winning stage.

1. **PowerPoint COM** — per-slide `Slide.Export` PNG, then JPEG (`export_pptx.ps1`).
   - Fixed incorrect `SaveAs(..., 17)` (that is JPG, not PNG). Prefer format **18** / `Export(..., "PNG")`.
   - Fixed PowerShell parse error: use `${slideIndex}` when a colon follows the variable.
   - Unzip via copy-to-`.zip` + `ZipFile::ExtractToDirectory` (Expand-Archive rejects `.pptx`).
2. **LibreOffice** — `soffice` headless → PDF, then renderer **pdf.js** raster (`pendingPdfPath` completion).
3. **pptx-glimpse** — pure Node/WASM PNG render when Office tools unavailable.
4. **OOXML text-only** — hardened `presentationImport` parse (attribute-tolerant tags, missing `xfrm`, plain-text scrape).

Shared services: `pptxService.ts`, `libreOfficeConvert.ts`, `pptxImportLabels.ts`.

## PDF import (2026-08-07)

- Renderer uses **pdf.js legacy** build for Electron Chromium compatibility (`pdfImport.ts`).
- Safe buffer helper `src/shared/pdfBuffer.ts` for contextBridge-typed arrays.
- Library: `saveImportedPdf`; Agenda: `materializePdfForAgenda` (optional `importType` / `visualSource`).

## Agenda temporary imports (2026-08-07)

- IPC: `slides:parseForAgenda`, `slides:materializePdfForAgenda`, `slides:completePptxFromPdfPages`.
- Agenda **Add Presentation / Document…** imports PPTX/PPSX/PPT, PDF, ODP, lyrics/text as temporary items (not slides library).
- Library **Import PowerPoint** still persists a permanent deck via the same cascade.

## Convert / editor follow-ons (also logged under VRS-046)

- Convert-to-native retains PNG/path as background + editable text.
- Slide text color + Apply to all (background/graphic) in `SlideDeckEditor`.

## Preview = Live (also logged under VRS-047)

- Shared `SlideStageContent` + `slideText.tsx` so Preview, Live, and Audience use the same compositor.

## UI polish

- Slide Viewer grid: `auto-rows-max` + `min-h-0` so long decks scroll instead of stacking.

## Key files

| Area                | Path                                                          |
| ------------------- | ------------------------------------------------------------- |
| COM script          | `src/main/scripts/export_pptx.ps1`                            |
| Cascade             | `src/main/services/pptxService.ts`                            |
| LibreOffice         | `src/main/services/libreOfficeConvert.ts`                     |
| OOXML / PDF persist | `src/main/presentationImport.ts`                              |
| IPC                 | `src/main/ipcHandlers.ts`                                     |
| PDF raster          | `src/renderer/src/utils/pdfImport.ts`                         |
| Stage               | `src/renderer/src/components/workspace/SlideStageContent.tsx` |

## Commits (post–Epic 17)

- `345fbeb` — Agenda rename + temporary presentation imports
- `86b5019` — COM PNG wiring, PDF fix, text color, apply-to-all
- `e8912a6` — null image paths, pdf.js legacy, unify Preview/Live
- `9152bf4` — ZipFile unzip + scrollable slide grid
- `04dcea2` — COM → LibreOffice → pptx-glimpse cascade
- `c4e5d79` — PowerShell `${slideIndex}` parse fix

## Verification

- Import `Sunday ROR Alt.pptx` (or similar) via library or Agenda → toast shows **PowerPoint**; slide PNGs appear.
- Import PDF → pages rasterize via pdf.js.
- Without PowerPoint: LibreOffice (if installed) or pptx-glimpse; else text-only with clear toast.
- Unit: `pptxService`, `pptxImportLabels`, `presentationImport`, `pdfBuffer`, `challenger1_m3`, `slideStageContent`.
- `npm run typecheck` clean for related changes.

## Prior incomplete log

Supersedes `vrs-048-log(Incomplete).md` (OOXML/PDF scaffolding that was not production-ready). That file is retained only as historical context.

## Out of scope / known limits

- PowerPoint animations / transitions are not replayed.
- Full PNG fidelity prefers Microsoft PowerPoint on Windows; other stages are best-effort.
- Native freeform deck authoring remains separate from import (see VRS-046 product notes).
