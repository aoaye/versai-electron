# Epic 33 packaged platform records (VRS-326)

Operator-recorded platform evidence lives under this directory. **CI never
fabricates packaged Windows / macOS / Linux PASS**, and never claims a real
three-OS six-hour packaged marathon from synthetic unit evidence alone.
Records under `local/` are `.gitignore`d so operators never accidentally commit
device-specific evidence into the repo.

## When to record

Record a packaged OS after you:

1. Build the packaged installer for the target OS (AppImage / dmg / exe).
2. Install it on a fresh device.
3. Run the professional-outputs checklist (Audience + Stage + NDI + audio +
   recording + timecode under load; staged faults; recovery).
4. Confirm every checklist item passes.

For sustained six-hour evidence, record
`local/sustained-six-hour.record.v1.json` after a wall-clock or operator-attested
soak — virtual ≥6h advances in unit tests do **not** promote this gate.

## Packaged OS record shape

Each OS record is JSON matching `Epic33PlatformRecordShape` in
`src/shared/epic33Verification/types.ts`:

```json
{
  "schemaVersion": 1,
  "os": "linux",
  "recordedAt": "2026-09-05T12:00:00.000Z",
  "operator": "operator-handle",
  "buildVersion": "1.0.0",
  "runtime": "electron-30",
  "checklist": {
    "audienceCoreUsable": true,
    "stageRoutesRecover": true,
    "ndiSendOrHonestUnavailable": true,
    "audioRoutingOrHonestUnavailable": true,
    "recordingPolicyHonored": true,
    "timecodeMappingConsistent": true
  },
  "notes": "Recorded on Ubuntu 24.04 packaged AppImage."
}
```

Write to `epic33-platforms/local/<os>.record.v1.json`.

## Six-hour record shape

```json
{
  "schemaVersion": 1,
  "recordedAt": "2026-09-05T12:00:00.000Z",
  "operator": "operator-handle",
  "buildVersion": "1.0.0",
  "runtime": "electron-30",
  "platform": "linux",
  "checklist": {
    "virtualOrWallSixHourCompleted": true,
    "coreRemainedUsable": true,
    "mappingConsistentAfterAdvance": true,
    "budgetsWithinThresholds": true
  },
  "notes": "Wall-clock soak on packaged AppImage."
}
```

## Refusing fabricated PASS

The Epic 33 gate refuses to PASS a packaged OS / six-hour gate unless a valid
record exists **and** every checklist item is strict boolean `true`. Missing
records stay DEFER and CI exits 0. Records that fail the checklist are BLOCKED
and CI exits 1. Claiming `evidenceDesignation: packaged-evaluation` without
records is refused.
