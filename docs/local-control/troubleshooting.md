# Local Control troubleshooting

## Loopback

- Default bind: `127.0.0.1:18981`.
- Confirm `GET http://127.0.0.1:18981/health` returns `ok: true` and `auth: "required"`.
- Discovery: `GET http://127.0.0.1:18981/discovery` — should list `pairing` in `features`.

## LAN

- `bindMode: lan` requires `lanExposureAcknowledgedAtMs` (Settings confirmation).
- Ensure the OS firewall allows inbound TCP on the chosen port from trusted devices only.
- If Companion cannot connect, verify the NIC address shown in Settings matches the Companion host field.

## Pairing

- Codes are short-lived and single-use. Start a new pairing session after expiry or successful redeem.
- Too many wrong codes while a pairing session is active temporarily locks pairing.
- After revoke, old tokens fail with `auth_denied`.

## Feedback and reconnect

1. On connect: `hello` → `pair`/`auth` → `subscribe` with `wantSnapshot: true`.
2. Apply snapshot values to variables/button styles.
3. On `gap` or reconnect: subscribe again and replace local state from the new snapshot.
4. **Never** send a command because a feedback value changed.

## Removed commands

Saved Companion mappings that reference removed registry IDs are reported as removed and are not silently remapped. Re-assign the button explicitly.
