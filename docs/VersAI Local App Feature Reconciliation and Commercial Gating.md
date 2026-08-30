# VersAI Local App Feature Reconciliation and Commercial Gating

**Status:** Planning draft
**Date:** 2026-08-17
**Scope:** Required desktop application changes from the proposed backlog, including the client side of future
hosted capabilities. Server implementation remains in the hosted-platform requirements document.

## 1. Reconciliation result

The pasted backlog is not represented completely by the current ticket set. Some items were expanded under new
numbers, some have partial foundations, and several have no current owner.

| Pasted requirement                 | Current coverage                                                                 | Planning result                                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Bible licensing/purchase portal    | No complete ticket; VRS-077 only mentions Bible packs                            | New local epic: translation catalogue, licence/entitlement flow, install and restore                     |
| Visual Bible import wizard/manual  | General import exists; no guided visual workflow                                 | New ticket(s) for format detection, validation, mapping, progress, recovery, and contextual help         |
| LoveWorld scraper                  | No local ticket and should not run in the app                                    | External scheduled ingestion service, legally gated                                                      |
| Monthly songbook updates           | VRS-008 is app updates only                                                      | Local managed-content catalogue/update client; server publisher is separate                              |
| Repair song export                 | VRS-039 specifies export, but shipped reliability must be verified               | Audit VRS-039 against current code; create a focused repair ticket only for demonstrated defects         |
| Editor-pane multi-selection        | VRS-104 covers scripture selection; media has partial multi-select               | New cross-editor selection and bulk-edit ticket; do not confuse it with scripture verse selection        |
| Automatic pagination               | VRS-120–124 cover measured fitting, pagination, navigation, and rules            | Retain, with display-editor corrections below                                                            |
| Advanced display-box customization | VRS-118–124 are substantial but incomplete                                       | Expand model/editor and add responsive/output validation tickets                                         |
| MIDI and DMX                       | No current ticket                                                                | New hardware-control epic with separate MIDI and DMX adapters after an event/action model                |
| Planning Center                    | No current ticket                                                                | New integration epic/client flow; hosted secret/token proxy decision later                               |
| SMPTE/LTC time code                | No current ticket                                                                | New synchronization epic; start with a backend/latency spike before implementation                       |
| CRDT collaboration                 | No current local client ticket                                                   | Cloud workspace client, offline sync, presence, comments/history, native slide collaboration             |
| Dynamic multi-role stage displays  | VRS-056 creates one stage/confidence output; templates add one confidence preset | New stage-layout and multi-stage-profile epic                                                            |
| Local WebSocket API                | Secure preload IPC is unrelated                                                  | New local automation API epic with permissions, discovery, versioning, and Companion/Stream Deck mapping |
| Native NDI                         | VRS-057 only prepares for it; VRS-084 prevents false status                      | New native broadcast-output epic and platform feasibility spike                                          |
| Multi-channel audio routing        | Media playback exists, no channel matrix                                         | New professional audio-routing epic and device/backend feasibility spike                                 |
| Graph-ready relational data        | AI architecture describes it; canonical scripture work covers only scripture     | New local event/provenance/entity-link foundation before archive/organization AI features                |

## 2. Advanced display customization audit

### What VRS-118–124 already cover well

- A typed template instead of hardcoded full-screen/lower-third enums.
- Percentage-based box position and size.
- Per-edge margins, alignment, typography, border, and background vocabulary.
- Per-content-type and per-output assignment.
- Shared compositor rendering for audience, stage, and stream.
- Measured auto-fit rather than character-count approximation.
- Overflow pagination, page metadata, preview navigation, and configurable split rules.
- Song, scripture, deck, and media-text adoption.
- Built-in template migration and persistence.

### Material gaps

The epic should not be called feature-complete until these are addressed:

1. **Direct manipulation.** VRS-119 rejects a drag-and-resize canvas. Exact position and size require a visual
   editor with drag, resize handles, numeric fields, keyboard nudging, and reset. This is display-template
   editing, not native slide-deck editing.
2. **Guides and constraints.** Add snapping, rulers or guides, safe-area overlays, center/edge alignment,
   optional aspect locking, and explicit bounds validation.
3. **Output-shape preview.** Preview at common 16:9, 16:10, 4:3, ultrawide, portrait, and custom output sizes.
   Define whether templates scale, crop, letterbox, or select an aspect-specific variant.
4. **Box styling boundaries.** Distinguish outer position, inner padding, and text margins. Add box fill colour,
   opacity, corner radius, and independent border properties; the current single template border is ambiguous.
5. **Typography expected by professional operators.** Add italic, underline where useful, text transform,
   outline/stroke, configurable shadow, vertical alignment separate from horizontal alignment, paragraph/section
   spacing, and fallback-font behavior.
6. **Multiple semantic regions.** Scripture reference and body are modelled, but song title/section labels,
   speaker/name straps, current/next stage content, clocks, notes, and media-overlay captions need named regions
   or stage widgets rather than delimiter-based text.
7. **Layering and visibility.** Define z-order among background, box fill, media, text regions, and overlays;
   allow regions to be hidden per output.
8. **Template portability.** Export/import, duplicate across outputs, compatibility/version migration, and later
   location/org sharing are absent.
9. **Editing safety.** Unsaved state, undo/redo, validation, accessible minimum contrast warnings, and recovery
   from deleted fonts/assets are not specified.
10. **Performance verification.** Add resize/font-load/media-background stress tests so editing a template cannot
    disturb live output or trigger measurement every frame.

### Recommended ticket correction

- Expand VRS-118's data model for separate horizontal/vertical alignment, inner padding, independent region
  styling, semantic regions, layering, aspect policy, and compatibility metadata.
- Rewrite VRS-119 around a visual drag/resize editor plus synchronized numeric inspector. Remove the rejection
  of direct manipulation.
- Add a ticket after VRS-119 for aspect variants, safe areas, guides, snapping, and multi-resolution validation.
- Keep VRS-120–124 focused on measurement and pagination.
- Put stage-specific widgets and multiple stage profiles in their own epic; do not overload the general text
  template model with every confidence-monitor feature.
- Add template import/export and cloud-sharing client work alongside the future sync epic.

## 3. Proposed local application epics

These labels are retained as a reconciliation map; numbered epic references below are authoritative where present.

### Local Epic A — Bible acquisition, licensing, and guided import

- Browse compatible free, owned, and purchasable translations.
- Explain licence, territory, device, organization, and offline-use constraints before installation.
- Purchase/link/restore entitlements without making live scripture dependent on a network request.
- Download, verify, install atomically, repair, update, and uninstall translation packages.
- Guided import with format detection, canon/book mapping, validation report, duplicate handling, resumable
  progress, rollback, and visual help.
- Preserve an advanced manual-import path for unsupported but structurally valid sources.

**Ticketed 2026-08-30:** Local Epic A is **Epic 41 — Scripture Acquisition, Licensing & Guided Import**
as VRS-245–250. Website checkout and hosted entitlement issuance remain outside the desktop repository.

### Local Epic B — Managed content and update client

- Poll small signed manifests for app, songbook/content, Bible, template, and model updates on separate channels.
- Display “update available,” provenance, version, size, changes, and licence implications.
- Support organization policy: automatic, notify-and-approve, pinned version, and disabled.
- Download resumably, verify checksums/signatures, install atomically, roll back, and retain the currently usable
  content if an update fails.
- Never check, download, or install in a way that disrupts an active service.

**Ticketed 2026-08-30:** Local Epic B is **Epic 40 — Managed Content Catalogue, Downloads & Updates**
as VRS-238–244. Hosted publishing/CDN and legally gated songbook ingestion remain separate services.

### Local Epic C — Professional editor interactions and native slide authoring

- Consistent explorer-style selection: click, Ctrl/Cmd-click, Shift-click, Ctrl/Cmd+Shift-click, keyboard range
  extension, select all, and persistent visible anchor/cursor.
- Bulk move, duplicate, delete, tag, style, template assignment, and agenda insertion with one undo transaction.
- Native slide creation from blank, theme, duplicate, or imported slide.
- Element canvas for text, images, shapes, video placeholders, alignment, grouping, locking, ordering, copy/paste,
  undo/redo, and keyboard manipulation.
- Structured rich text within a text element, including mixed bold, italic, underline, strikethrough, font family,
  size, weight, text colour, highlight colour, character spacing, superscript/subscript where useful, and inline
  links that remain inactive on presentation outputs.
- Text-element styling including fill/background colour and opacity, padding, border, corner radius, outline/stroke,
  shadow, horizontal and vertical alignment, line height, paragraph spacing, and bulleted/numbered lists.
- Markdown-style typing and paste shortcuts for common structures such as emphasis, strong emphasis, headings,
  quotes, and lists, converted into the structured rich-text model rather than stored as Markdown source.
- Selection-aware formatting with predictable collapsed-cursor, partial-range, whole-paragraph, whole-element,
  and multi-element behavior; mixed selections show an indeterminate toolbar state.
- Named text and colour styles so churches can update recurring typography without manually restyling every slide.
- Contrast/readability warnings that inform but do not block an operator during a live service.
- Multi-user-ready stable slide and element ids from the beginning.
- Clear separation: native slide canvas edits one authored slide; display template editor defines reusable output
  regions and responsive presentation rules.

### Local Epic D — Complete display templates, responsive fitting, and pagination

- Correct VRS-118–124 using the audit above.
- Preserve identical preview/live rendering through the shared compositor.
- Allow output- and content-specific assignment without unexpected changes to existing projects.
- Keep every local template creation/editing/rendering tool Core Free; future paid organization
  publishing must not gate local use.

**Ticketed 2026-08-18:** Local Epics C and D are now unified as **Epic 26 — Advanced Authoring &
Display Design**. Native authoring is VRS-152–VRS-158; display templates and generated pagination are
the revised VRS-118–VRS-124 plus VRS-159; VRS-160 is the epic-level verification gate.

### Local Epic E — Multi-role stage and confidence workflows

- Multiple simultaneous Stage/Aux profiles and windows.
- Widget/region model for current slide, next slide, next section, chords, speaker notes, clock, countdown,
  elapsed service time, messages, and current scripture.
- Per-profile visibility and styling, independent of audience layout.
- Operator-controlled temporary messages and countdown start/pause/reset.
- Predictable degradation if a display disconnects; no automatic reassignment to the audience screen.

**Ticketed 2026-08-18:** Local Epic E is included in **Epic 33 — Professional Stage, Broadcast &
Synchronized Media** as VRS-176–177. The canonical chord model/editor is VRS-172–173; the musician
chord widget is the explicit post-v1 follow-up VRS-183.

### Local Epic F — Local automation and external control API

- Versioned localhost WebSocket API and optional HTTP discovery/health endpoint.
- Disabled by default or explicitly enabled per trusted local network/device.
- Pairing/token authentication, origin/network binding, rate limits, connection list, revoke, audit log, and a
  read-only mode.
- Commands for preview, take/live, navigation, clear/black/logo, agenda/item/section selection, countdown, and
  output status; subscriptions for state changes.
- Stable ids, idempotent commands, capability discovery, and structured errors.
- Companion/Stream Deck reference mapping and documentation.

**Ticketed 2026-08-30:** Local Epic F and the MIDI/lighting/time-controlled portions of Local Epic G are
**Epic 39 — Local Control & Production Automation** as VRS-230–237.

### Local Epic G — Production hardware and synchronization

Build a shared action/cue/event model first, then independent adapters:

- MIDI input/output, learn mode, device reconnect, mapping profiles, feedback, and loop prevention;
- DMX/Art-Net/sACN cues, universes/channels, test mode, safety confirmation, and deterministic trigger timing;
- SMPTE/LTC/MTC time-code input, frame-rate/drop-frame handling, offset, chase/freewheel, drift monitoring, and
  a read-only diagnostic mode before time-controlled playback;
- Planning Center authentication, plan selection, import preview, item/song matching, ambiguity resolution,
  refresh, and provenance without overwriting local edits silently.

Hardware failures must never block manual slide operation.

**Fully allocated 2026-08-30:** The authoritative clock and read-only LTC/MTC correlation are VRS-174–175 in
Epic 33. Time-controlled playback and MIDI/DMX action mapping are Epic 39 (VRS-230–237). Planning Center and the
provider-neutral planning boundary are **Epic 42 — Planning Center & External Planning Integrations**
(VRS-251–257).

### Local Epic H — Broadcast and professional audio outputs

- Feasibility spike for supported-platform NDI SDK/licensing, packaging size, CPU/GPU load, alpha/key-fill,
  discovery, frame pacing, colour space, and fallback.
- Native NDI output profiles only after the spike establishes supported platforms and performance budgets.
- Multi-track media inspection, channel naming, device/channel matrix, main/click/cue routing, saved profiles,
  device-loss behavior, resampling, latency measurement, test tones, and safe fallback.
- Pre-service diagnostics for unavailable devices, incompatible sample rates, and excessive output load.

**Ticketed 2026-08-18:** Local Epic H is included in Epic 33 as VRS-178–182. NDI is benchmarked on
Windows, macOS, and Linux before any platform is deferred. Audio v1 preserves all channels from one
selected input device and routes through one physical multichannel output interface.

### Local Epic I — Cloud workspace, collaboration, and organization UX

- Optional sign-in; local-only use stays account-free.
- Organization and location switcher with strict cache separation.
- Location-scoped libraries automatically mirrored to devices at that church/location.
- Organization admins can discover and access every location's data; access is visible and audited.
- Offline outbox/inbox, sync status, conflict/recovery UI, storage/quota feedback, and project detach/export.
- Real-time agenda, notes, and native slide collaboration with presence, comments, history, and restore.
- One device remains authoritative for live outputs; collaborators cannot accidentally take control.

**Ticketed 2026-08-30:** Local Epic I is **Epic 43 — Cloud Workspace, Synchronization & Collaboration
Client** as VRS-258–266. It contains desktop/provider contracts and conformance fixtures only; hosted implementation
remains governed by the hosted-platform requirements and its decision records.

### Local Epic J — Local event history and graph-ready foundations

- Stable UUIDs for synchronizable entities.
- Append-only factual service events for displayed slides, songs, scriptures, media, operator actions, timings,
  speakers, transcript references, and recording references.
- Relational entity/link tables with provenance, confidence, visibility, source, and timestamps.
- Derived AI interpretations remain regenerable and separate from factual events.
- Retention, export, delete, rebuild, and schema-version contracts.
- No dedicated graph database in the desktop app unless measured workloads later justify it.

**Partially ticketed:** VRS-161 owns factual service runs/events and Epic 38 (VRS-218–227) owns retained transcript
evidence, interpreted timelines, reviewed notes, retention, and service review. Speaker identity/adaptation and the
searchable cross-service archive/organization-knowledge layer remain later epics.

### Local Epic K — Plans, entitlements, and feature gating

- Typed capability catalogue and entitlement snapshot, not scattered `isPro` conditionals.
- Secure local cache with signature/expiry, offline grace, refresh, device registration, and clock-skew handling.
- Clear plan/limit UI, upgrade path, trial state, expired-payment state, and organization-admin visibility.
- Graceful project compatibility when a capability is unavailable.
- Usage metering for remote AI and cloud storage without sending private local content as telemetry.
- Test matrix for fresh install, offline launch, grace expiry, subscription change, revoked device, organization
  switch, server outage, and old desktop versions.

**Ticketed 2026-08-20:** Local Epic K is now **Epic 34 — Capabilities, Entitlements & Live-Safe Feature
Gating** as VRS-184–190. It establishes stable capability contracts, isolated providers, signed offline leases,
owning-layer enforcement, run-scoped safety, plan/allowance UX, and epic-level verification. The desktop default
maximum offline grace is 60 days. Checkout, payment processing, and the hosted entitlement issuer remain server work.

## 4. Commercial model options

### Recommended hybrid model

Use different payment mechanics for products with different cost structures:

1. **Core desktop — free:** complete offline authoring and live presentation, including all native slide tools,
   rich text, the advanced display-template editor, pagination, local libraries, backup/restore, and ordinary
   audience/stage/stream windows. This is a real usable product, not a time-limited trial.
2. **Production Pro — recurring per location:** local AI and specialist production capabilities such as multiple
   simultaneous stage profiles, local automation API, NDI, MIDI/DMX, time code, Planning Center integration, and
   multichannel audio routing. Entitlements are cached for offline live use.
3. **Cloud Team — recurring per location:** synchronization, automatic location mirroring, remote storage,
   collaboration, comments, history, managed location libraries, permissions, and administrative controls. Include
   a generous number of users rather than charging each occasional volunteer.
4. **Organization — recurring organization base plus locations:** cross-location visibility, organization-wide
   policy, consolidated administration, audit/reporting, and publishing governed resources down to selected or all
   locations. Publishing produces a managed resource with version, provenance, target locations, update policy,
   and an explicit local override/fork rule.
5. **Remote AI — allowance plus capped usage:** hosted transcription, live suggestions, and asynchronous AI jobs
   have a monthly allowance attached to a paid cloud/production plan, with prepaid packs or metered overage. An
   organization admin can disable it and set hard spend caps.
6. **Licensed content:** separate purchase/pass-through entitlement where rights require it; do not bury Bible or
   songbook royalties inside an unrelated software tier.

Pure per-seat pricing is a poor default for churches because volunteer rosters are large and intermittent. Pure
one-time pricing is a poor fit for cloud storage and remote AI because those create continuing costs.

### Candidate capability allocation for discussion

| Capability group                                               | Core Free | Production Pro | Cloud Team / Organization | Remote AI                  |
| -------------------------------------------------------------- | --------- | -------------- | ------------------------- | -------------------------- |
| Local songs, scripture, agenda, media, backup, audience output | Yes       | Yes            | Yes                       | Yes                        |
| Native slide editing and complete rich-text/visual tooling     | Yes       | Yes            | Collaborative             | —                          |
| Built-in display templates and playback                        | Yes       | Yes            | Yes                       | —                          |
| Create/edit advanced display templates                         | Yes       | Yes            | Yes                       | —                          |
| Multiple simultaneous stage profiles                           | —         | Yes            | Yes                       | —                          |
| Local semantic search/transcription where supported            | —         | Yes            | Yes                       | —                          |
| NDI, MIDI/DMX, time code, multichannel audio, local API        | —         | Yes            | Yes                       | —                          |
| Location sync, remote storage, collaboration, comments/history | —         | —              | Yes                       | —                          |
| Organization-wide access and governed publishing               | —         | —              | Organization              | —                          |
| Hosted transcription/suggestions and asynchronous AI           | —         | —              | Prerequisite              | Metered/included allowance |

This allocation is intentionally provisional. The capability architecture should not encode these rows; the
server-provided product catalogue maps plans to stable capabilities so packaging can change without rewriting
features.

## 5. Feature-gating rules

- **Never gate playback of already-created content.** If a plan lapses, existing templates, slides, media, and
  service plans must still render locally.
- **Never interrupt a live service.** Entitlements are resolved before a session. Expiry or refresh failure
  during a session takes effect only after the live session closes.
- **Gate creation or administration before rendering.** An expired user may view/export and run existing content;
  editing premium structures or starting a new premium remote session may be disabled.
- **Use capabilities, not plan names.** Examples: `display.templates.editAdvanced`,
  `outputs.stage.multiProfile`, `integration.ndi`, `cloud.collaboration.nativeSlides`, `ai.remote.stream`.
- **Enforce in the owning layer.** UI explains the gate, domain services enforce it, and the server independently
  authorizes cloud operations.
- **Provide an offline lease.** A signed entitlement snapshot should cover normal church internet outages with a
  clearly documented grace period.
- **Make downgrades reversible.** Preserve premium settings and data so renewal restores editing without loss.
- **Avoid dark patterns.** Show why a capability is unavailable, which plan enables it, and whether the block is
  plan, role, device limit, quota, region, or temporary connectivity.
- **Admins control paid consumption.** Remote AI and storage overages require budgets, alerts, and hard caps.
- **Keep emergency essentials ungated.** Clear, blackout, local navigation, local save/recovery, diagnostics, and
  export must remain available.

## 6. Decisions still needed before numbered tickets

Recorded decisions:

- Core is free and includes every native slide-authoring capability.
- Local AI belongs to Production Pro.
- Paid capabilities use recurring tiered subscriptions rather than a perpetual Desktop Pro licence.
- Organization administrators can publish governed resources to locations.
- The internal monotonic service clock remains authoritative when external time code is connected.
- Start Service is explicit, with a visible fallback on the first successful Live transition or an explicit
  recording/transcription start; Preview never creates a service run.
- Recording preserves every channel from one selected input device, may default on through organization policy,
  and always exposes an operator-visible per-run override and active indicator.
- NDI is attempted and benchmarked on Windows, macOS, and Linux before an evidence-based platform deferral.
- Professional audio v1 routes multiple channels through one physical multichannel interface; aggregating
  independently clocked devices is deferred.
- One ordinary Stage profile remains Core Free; multiple simultaneous role-specific profiles use Production Pro.
- Chord-aware song persistence, authoring, import/export, and transposition are Core Free. The chord Stage widget
  is explicitly deferred until that model is complete.
- The desktop entitlement cache uses a 60-day maximum offline grace by default; a signed policy may grant less but
  cannot silently extend beyond the client maximum.

Remaining decisions:

1. Is Production Pro an independent subscription, or included automatically with Cloud Team and Organization?
2. Is Cloud Team priced primarily per location, by storage band, or by a base organization fee plus locations?
3. When an organization publishes a resource, may a location override it, fork it, or only consume the
   organization-managed version?
4. What limits apply to automatic location mirroring when a workstation lacks disk capacity?
5. Which exact Linux distributions/architectures and production hardware form the minimum release certification
   matrix beyond the three-OS commitment?

## 7. Recommended planning order

1. Correct the display-template epic and define the native slide editor scope.
2. Audit VRS-039 export and current editor selection behavior against the running app.
3. Add local acquisition/update foundations and stable UUID/event foundations.
4. Implement the Epic 34 capability and offline-entitlement foundation before premium UI is scattered across features.
5. Plan multi-stage, local API, and hardware/broadcast epics behind measured feasibility spikes.
6. Define cloud shared-resource rules, then write client sync/collaboration tickets using the decisions already
   recorded.
7. Number tickets only after dependencies are reconciled with VRS-090–151.
