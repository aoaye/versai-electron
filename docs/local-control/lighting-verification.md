# Lighting control verification matrix (VRS-235)

Production support is claimed **only** for adapters and platforms that pass sustained tests
documented here. Until then, UDP send is **blocked except loopback** hosts
(`127.0.0.1` / `localhost` / `::1`) so profiles and unit tests still work.

## Claimed for production (current)

| Protocol     | Platform | Arch | Evidence        | Notes                                                                       |
| ------------ | -------- | ---- | --------------- | --------------------------------------------------------------------------- |
| Art-Net      | —        | —    | **Not claimed** | Unit packet builders + service gates PASS; sustained NIC matrix outstanding |
| sACN (E1.31) | —        | —    | **Not claimed** | Same                                                                        |
| Direct DMX   | —        | —    | **Not claimed** | Adapter returns `dmx_unsupported`                                           |

## Explicitly not claimed

- All platforms for non-loopback Art-Net / sACN until a sustained row is recorded below
- Windows / macOS / Linux venue send
- USB/serial DMX
- RDM, fixture libraries, third-party HTP merge beyond sACN priority field
- Multi-NIC egress binding (`interfaceId` stored for VRS-237; not yet applied to sockets)

## Fixture coverage in CI (unit)

- Universe/channel validation + cross-protocol ambiguity reject
- Arm / Live test confirm gates
- Adapter failure records status without throwing into presentation
- Rate coalesce schedules a flush for the final buffer; flush dropped after disarm
- Non-loopback UDP denied while production unclaimed
- Profile migrate keeps looks; maxHz clamped to ≤40
- Arm rejected / cleared while disabled

## Required before expanding a venue claim

1. ≥1 hour ≤40 Hz/universe without blocking presentation
2. Timed fades across multiple refresh intervals
3. NIC unplug → fail-safe without Live crash
4. Reconnect does not auto-arm
5. Multi-interface bind selects configured egress
6. Flood of `lighting.apply_look` remains bounded

When a sustained run PASSes, add a row under **Claimed for production** and flip
`isLightingPlatformProductionClaimed` for that platform/arch only.

## Fail-safe

Default **release** (blackout) on adapter crash / send failure after recording actionable status.
Alternative **hold** is operator-selectable in Settings → Local Control → Lighting.
