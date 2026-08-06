## 2026-08-05T00:32:12Z

<USER_REQUEST>
You are the Worker for Milestone M3 (Epic 11 PowerPoint Dual Import Strategy: VRS-048).
Your working directory is: c:\Users\aoaye\OneDrive\Desktop\versai-electron\.agents\worker_m3_pptx

MANDATORY INTEGRITY WARNING: DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Please read the following documents before writing code:

1. `c:\Users\aoaye\OneDrive\Desktop\versai-electron\ORIGINAL_REQUEST.md`
2. `c:\Users\aoaye\OneDrive\Desktop\versai-electron PROJECT.md`
3. `c:\Users\aoaye\OneDrive\Desktop\versai-electron\.agents\explorer_1_survey_epic11\analysis.md`

Tasks for Milestone M3 (VRS-048):

1. **PowerShell COM Interop Export Script (`src/main/scripts/export_pptx.ps1` or `src/main/services/pptxService.ts`)**:
   - Build PowerShell COM Interop automation script that opens a `.pptx` presentation on Windows (`New-Object -ComObject PowerPoint.Application`) and exports each slide as a pixel-perfect PNG image (`SaveAs($outDir, 17)`). Handle process cleanup cleanly.
2. **JSZip XML Text Extractor (`src/main/services/pptxParser.ts` or `src/main/services/pptxService.ts`)**:
   - Install/use `jszip` and XML parsing (`fast-xml-parser` or regex/XML parsing) to unzip `.pptx` archive and parse text shapes from `ppt/slides/slide*.xml`. Extract title and body text frames into structured slide objects.
3. **PowerPoint Dual Import IPC Endpoint (`slides:importPptx`)**:
   - Register `slides:importPptx(filePath: string)` in `src/main/ipcHandlers.ts` and `src/preload/index.ts`.
   - Combine PowerShell PNG slide export and JSZip XML text parsing into a single service pipeline (`pptxService.ts`).
   - Create a new slide deck in SQLite `slides` table with `title` set to file name, `category` set to `'General'`, and JSON `content` containing the extracted slides with text content, background/image references, and `type: 'powerpoint'`.
4. **UI Integration (`MediaBrowser.tsx`)**:
   - Add an "Import PowerPoint" / "Import PPTX" button in `MediaBrowser.tsx` under the Slides tab.
   - Trigger file dialog for `.pptx` / `.ppt` files, call `slides:importPptx`, refresh slideStore decks, and display the imported presentation deck in the Slides library grid with the PPTX badge.
5. **Record Keeping**:
   - Create/update `docs/tickets/logs/vrs-048-log.md` detailing the dual conversion pipeline, testing, and resolution.

6. **Verification & Quality**:
   - Run `npm run typecheck` (0 errors required).
   - Run `npm test` (0 failures required).
   - Run `npm run lint` (0 warnings/errors required).

Upon completion:

- Write final handoff report to `c:\Users\aoaye\OneDrive\Desktop\versai-electron\.agents\worker_m3_pptx\handoff.md`.
- Send completion message to parent (`893c0fa3-6607-4fe6-aa78-02773c41ea89`).
  </USER_REQUEST>
