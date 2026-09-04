# Epic 44 packaged platform records (VRS-274)

Operator-recorded platform evidence lives under this directory. **CI never
fabricates packaged Windows / macOS / Linux PASS.** Records under `local/` are
`.gitignore`d so operators never accidentally commit device-specific evidence
into the repo.

## When to record

Record a packaged OS after you:

1. Build the packaged installer for the target OS.
2. Install it on a fresh device.
3. Run the archive workspace checklist (see `../EVALUATION.md` — Epic 44 section).
4. Confirm every checklist item passes.

## Record shape

Each record is JSON matching `Epic44PlatformRecordShape` in
`src/shared/serviceArchive/archiveEpic44Gates/types.ts`:

```json
{
  "schemaVersion": 1,
  "os": "linux",
  "recordedAt": "2026-09-04T12:00:00.000Z",
  "operator": "operator-handle",
  "buildVersion": "1.0.0",
  "runtime": "electron-30",
  "checklist": {
    "ftsSearchWorks": true,
    "exactMatrixWorksInWorkspace": true,
    "lexicalFallbackWhenSemanticUnavailable": true,
    "archiveWorkspaceOpens": true,
    "maintenanceActionsWork": true
  },
  "notes": "Recorded on Ubuntu 24.04 packaged AppImage."
}
```

## Recording via CLI

```bash
npm run benchmark:archive-epic44:record-packaged -- \
  --record-packaged linux --operator "operator-handle" \
  --build 1.0.0 --runtime electron-30
```

The CLI writes a record template to `epic44-platforms/local/<os>.record.v1.json`.
Edit the checklist booleans + notes for what you actually verified before running
`benchmark:archive-epic44:gates` — the aggregator only promotes DEFER→PASS when
every checklist item is `true`.

## Refusing fabricated PASS

The Epic 44 gate refuses to PASS a packaged OS gate unless a valid record
exists **and** `checklist.*` all report true. Missing records stay DEFER and
CI exits 0. Records that fail the checklist are BLOCKED and CI exits 1.
