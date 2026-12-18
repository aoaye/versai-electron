# VersAI Local Control — Operator guide

Local Control lets Bitfocus Companion (and Stream Deck buttons driven by Companion) talk to VersAI over a versioned WebSocket API on this machine.

**There is no native Elgato Stream Deck plugin in VersAI.** Use Companion → Stream Deck.

## Quick start (loopback)

1. Open **Settings → Local Control**.
2. Enable the local control API (binds to `127.0.0.1:18981` by default).
3. Click **Pair full control** (or **Pair read-only** for observation only) and note the code.
4. In Companion, install the module from `integrations/companion` (run `npm install` there first; Companion loads `companion/manifest.json`). Connect to `127.0.0.1` / `18981` with the pairing code.
5. Import [`integrations/companion/profiles/versai-reference-v1.json`](../../integrations/companion/profiles/versai-reference-v1.json) or use module presets onto a Stream Deck page in Companion.

Public HTTP endpoints (no auth): `GET /health`, `GET /discovery`. Commands, queries, and subscriptions require pairing + auth.

## Paired LAN

1. Review bind addresses and firewall guidance in Settings → Local Control → LAN exposure.
2. Click **Confirm addresses & enable LAN** (acknowledgement is required; LAN will not enable without it).
3. Pair from Companion on another machine using the VersAI host LAN IP and pairing code.
4. Prefer loopback when Companion runs on the same computer as VersAI.
5. **Disable LAN** when finished — local presentation outputs are unaffected.

## Read-only access

**Pair read-only** grants the `observe` scope only. Companion can subscribe to feedback/variables (output mode, live/preview IDs) but control actions (`live.take`, timers, …) are denied. Use this for status-only Stream Deck pages.

## Revocation

- **Revoke** a single client or **Revoke all** in Settings → Local Control.
- Live WebSocket sessions for revoked clients are dropped immediately.
- Companion must re-pair (new code) to regain access. Rotate tokens if a device is lost.

## Troubleshooting

| Symptom                              | Check                                                                                                                               |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Connection refused                   | Local Control enabled? Correct host/port? Firewall blocking LAN?                                                                    |
| `auth_required` / `auth_denied`      | Pair again; token may be revoked or expired.                                                                                        |
| `Missing scope …`                    | Client was paired read-only; re-pair with full control.                                                                             |
| Button shows unavailable             | Action needs a target (agenda item, timer, …) and none is configured — VersAI will **not** fire a fallback command.                 |
| Feedback stuck after reconnect       | Companion must re-subscribe and apply the snapshot; never drive buttons from the last press.                                        |
| Commands accepted but Live unchanged | Check that the operator window is open, a target is selected and the paired client has control permission. Check the returned command result. |

More detail: [troubleshooting.md](./troubleshooting.md). Hardware checklist: [verification-matrix.md](./verification-matrix.md).
