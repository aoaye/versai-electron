# VersAI Local Control — Bitfocus Companion module

**Module id:** `versai-local-control`  
**Protocol:** VersAI local-control WebSocket (default `ws://127.0.0.1:18981/ws`)  
**Stream Deck:** Use Bitfocus Companion presets on a Stream Deck. **This repository does not ship a native Elgato Stream Deck plugin.**

## Install in Companion

1. Enable **Local Control** in VersAI Settings → Local Control (loopback by default).
2. Start a pairing session (full control or read-only) and note the code.
3. In this folder run `npm install` (pulls `@companion-module/base` + `ws`).
4. In Companion: **Settings → Developer → Modules** (or Modules path) and add / select this `integrations/companion` folder. Companion reads `companion/manifest.json`.
5. Add a connection: host `127.0.0.1`, port `18981`, paste the pairing code (or a stored token after first pair).
6. Import `profiles/versai-reference-v1.json` or drag module presets onto a Stream Deck page.

## Operator docs

See [`docs/local-control/README.md`](../../docs/local-control/README.md) for loopback, LAN pairing, read-only mode, revocation, and troubleshooting.

## Development notes

- Action IDs equal production-control command IDs (`live.take`, …).
- Feedbacks bind to `feedback.*` events and update variables from **authoritative snapshots/events only**.
- Missing targets return `unavailable_target` and do not fall back to another command.
- Status presets are feedback-only (no Take on press).
