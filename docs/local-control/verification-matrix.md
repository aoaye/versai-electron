# Local Control — verification matrix (VRS-233)

Record results when validating Companion + Stream Deck (via Companion).  
**Native Stream Deck plugin:** not provided — mark N/A.

| #   | Scenario                                            | Expected                                                  | Result (date / initials) | Notes                                           |
| --- | --------------------------------------------------- | --------------------------------------------------------- | ------------------------ | ----------------------------------------------- |
| 1   | Loopback enable + health/discovery                  | Health public; commands denied until auth                 |                          | Automated in CI fixtures                        |
| 2   | Pair full control → Take/Next/Prev/Clear/Black/Logo | `command_result` ok (protocol); buttons map to stable IDs |                          | Live store mutation may be `accepted_not_wired` |
| 3   | Agenda select item/section without target           | Unavailable / `unavailable_target`; no fallback           |                          |                                                 |
| 4   | Timer start/stop with timer target                  | Protocol accept when scoped                               |                          |                                                 |
| 5   | Output status feedback variable                     | Updates from snapshot/`feedback.output_mode`              |                          |                                                 |
| 6   | Reconnect / gap                                     | Re-subscribe + snapshot; no command storm                 |                          | Automated fixture                               |
| 7   | Read-only pair                                      | Subscribe ok; take denied                                 |                          |                                                 |
| 8   | LAN ack + enable                                    | Addresses + firewall text shown; bind `0.0.0.0`           |                          |                                                 |
| 9   | Disable LAN                                         | Returns to loopback; presentation outputs unaffected      |                          |                                                 |
| 10  | Revoke client                                       | WS drops; re-auth fails                                   |                          |                                                 |
| 11  | Removed mapping migration                           | Reports removed; no silent remap                          |                          | Unit tested                                     |
| 12  | Stream Deck via Companion presets                   | Reference profile loads; hardware press mirrors Companion |                          | Manual / hardware                               |
| 13  | Native Elgato plugin claim                          | **None shipped**                                          | N/A                      | Do not mark Pass for a native plugin            |

## Packaged app protocol fixtures

CI / `npm test` runs:

- Manifest drift vs production-control registry
- Mapping migration
- Companion-style WS client: pair → subscribe → command → reconnect snapshot without feedback-loop commands

Fill hardware rows (12+) before release sign-off. Packaged Win/mac/Linux six-hour
marathon and cross-platform fault matrices remain **VRS-326** — see
[professional-outputs verification matrix](../professional-outputs/verification-matrix.md)
(honest DEFER until operator records). VRS-237 closes Epic 39 operator management with
unit/virtual-clock evidence (dry-run isolation, import review, preflight subsystem
severities, sticky capability freeze) — not packaged marathon hours.
