# VersAI Hosted Platform, Collaboration, and Distribution Requirements

**Status:** Planning draft  
**Date:** 2026-08-17  
**Purpose:** Define the hosted systems VersAI will eventually require without mixing their server-side
implementation into the current desktop backlog.

## 1. Product boundary

VersAI remains a local-first desktop application. A church must be able to prepare and run a service after
sign-in or network loss when all required content is already on the device. Hosted services add distribution,
remote storage, collaboration, organization administration, and optional remote AI; they must not become a
hidden dependency in the live presentation path.

The future hosted platform is not one monolithic feature. It consists of independently deployable capabilities:

1. public website and documentation;
2. release and managed-content distribution;
3. identity, organizations, membership, and authorization;
4. durable remote storage and synchronization;
5. real-time collaborative editing;
6. remote AI sessions and asynchronous AI jobs;
7. operational, security, privacy, and support controls.

The LoveWorld scraper is deliberately outside the desktop application and outside its release process. If it
is pursued, it should be a small scheduled ingestion service that publishes a validated, versioned content
artifact. The app consumes only the signed manifest and artifact API.

## 2. Architectural principles

- **Local-first:** local SQLite and local assets remain usable without the service.
- **No network on the live critical path:** loss of connectivity cannot stop slide navigation or outputs.
- **Explicit cloud state:** the UI distinguishes local-only, syncing, synced, offline, conflicted, and failed.
- **Stable identities:** synchronizable entities use UUIDs and organization scoping from creation.
- **Server-authoritative access:** clients may work offline, but the server enforces tenancy and permissions.
- **Content and binaries are separate:** relational metadata and collaboration state do not carry large media
  blobs; assets live in object storage and are addressed by immutable hash.
- **Versioned contracts:** desktop releases, website, content pipeline, synchronization, and AI endpoints can
  evolve independently through versioned APIs and capability negotiation.
- **Privacy by design:** remote audio, transcripts, recordings, and AI-derived data require explicit purpose,
  retention, region, and deletion rules.
- **Observable and recoverable:** every hosted subsystem has health signals, audit events, backups, restore
  procedures, and idempotent retry behavior.

## 3. Proposed product epics

These are scope groups, not ticket numbers. Number them only after the current VRS-151 backlog is reconciled.

### Epic A — Public website, documentation, and download experience

Deliver a customer-facing home for product explanation, supported platforms, system requirements, downloads,
release notes, getting-started documentation, troubleshooting, legal/privacy pages, and support contact.

Requirements:

- platform-aware stable and preview download links;
- checksum and code-signing information;
- versioned documentation with redirects for renamed features;
- release notes linked to desktop versions;
- status and incident links for hosted features;
- accessible, indexable documentation and a searchable help surface;
- analytics limited to a documented privacy policy and consent requirements.

This epic does not own app-update transport, authentication, billing, or the content catalogue.

### Epic B — Release and managed-content distribution

Provide one secure distribution plane for desktop releases and separately versioned content packages such as
approved songbooks, Bible packages, model artifacts, and optional template packs.

Requirements:

- immutable artifacts in object storage behind a CDN;
- signed manifests containing artifact id, semantic/content version, compatibility range, size, checksum,
  publication time, channel, and revocation state;
- stable and preview release channels;
- conditional requests and small manifest polling rather than redownloading catalogues;
- resumable downloads, integrity verification, atomic installation, rollback, and disk-space preflight;
- update notifications that never interrupt a live service;
- entitlement and territory fields where licensed content requires them;
- kill/revocation mechanism for unsafe or legally withdrawn artifacts;
- download telemetry that does not expose church content.

Desktop VRS-008 is only the client-side update foundation. It should eventually consume this service but must
remain separable from managed songbook updates.

#### Scheduled songbook ingestion

A scraper/importer, if legally permitted, runs as a scheduled function or small service:

```text
source fetch -> normalize -> deduplicate -> ambiguity review -> validate -> package -> sign -> publish manifest
```

It must retain provenance, source URL, retrieval time, normalization version, and a review state. Ambiguous
same-title songs must be quarantined for review rather than silently merged. Publication must be atomic: the
desktop app never consumes partially scraped content.

Open legal prerequisite: confirm the right to scrape, redistribute, cache, and update LoveWorld lyrics. Until
that is resolved, plan the generic managed-content protocol but do not name an automatically downloadable
LoveWorld catalogue as a committed product feature.

### Epic C — Identity, organizations, and access control

Create the tenancy boundary required by all remote features.

Requirements:

- optional account for local-only operation; account required only when hosted features are enabled;
- users, organizations, locations/campuses, memberships, invitations, and service accounts;
- roles initially covering organization owner, administrator, content editor, service operator, viewer, and
  billing/support administration, with resource-level checks where needed;
- short-lived access tokens, refresh/session revocation, secure device registration, and optional SSO later;
- organization switching without cross-tenant cache leakage;
- auditable membership and permission changes;
- account export, organization export, deletion, and ownership-transfer procedures.

Authorization must be applied on every API, WebSocket subscription, object download, and AI session. Hiding a
control in the desktop UI is not authorization.

### Epic D — Cloud workspace and remote storage

Store durable organization content while preserving local offline copies.

Initial synchronized resources should be explicitly chosen from service plans, songs, native slides/templates,
settings, tags, comments, and media metadata. Large media binaries are opt-in and use object storage.

Requirements:

- organization-scoped resource identifiers and schema versions;
- local outbox/inbox with idempotency keys, cursors, retries, and tombstones;
- per-resource version or causal metadata and deterministic merge rules;
- bootstrap snapshot plus incremental changes;
- resumable, content-addressed asset upload/download with deduplication;
- quota reporting and actionable failures;
- remote deletion semantics, retention, trash/restore, and legal holds if later required;
- backup, point-in-time recovery, export, and disaster-recovery objectives;
- schema migration compatibility across supported desktop versions.

“Sync everything in SQLite” is not an acceptable contract. Each synchronized aggregate needs an explicit
ownership, visibility, merge, deletion, and compatibility policy.

### Epic E — Real-time collaborative preparation

Provide Google-Docs-style multi-user editing for preparation workflows. The first collaborative aggregate
should be the service plan/agenda; expanding to songs, slides, templates, and notes follows only after that
model is proven.

Requirements:

- real-time bidirectional session transport, normally WebSocket;
- CRDT or another convergence model for ordered agenda items and collaboratively edited fields;
- server-persisted operation log and periodic snapshots;
- reconnect and offline edit reconciliation without last-write-wins data loss;
- live presence, user identity, cursor/selection where meaningful, and “who is editing” signals;
- comments, mentions, resolved threads, and durable change history;
- named version checkpoints and restore without erasing audit history;
- permission changes and removal taking effect in active sessions;
- bounded document/session size, backpressure, rate limits, and abuse controls;
- tests for reordering, concurrent insertion/deletion, rename collisions, reconnect, stale clients, and duplicate
  delivery.

Real-time collaboration is a preparation feature, not a distributed live-control feature. Exactly one device
should own each live output session unless a later, separately safety-reviewed handover protocol is introduced.

### Epic F — Desktop cloud integration and offline UX

Keep client concerns separate from the server epics while giving users a coherent workflow.

Requirements:

- sign-in, organization/location selection, and device naming;
- local-only and cloud-backed project creation;
- sync status, pending changes, conflict/recovery surfaces, and manual retry;
- safe open behavior when cloud content is unavailable;
- asset availability indicators and “make available offline” controls;
- no forced sign-in at startup for existing local users;
- local cache isolation between organizations and secure credential storage;
- feature/capability negotiation with older server and desktop versions;
- export/detach a cloud project into a complete local project.

### Epic G — Remote AI gateway and streaming sessions

Turn VRS-150’s client-side provider contract into a production hosted capability for streamed transcription,
live suggestions, and later AI features described in the AI architecture documents.

Requirements:

- authenticated, organization-scoped streaming sessions;
- transport for audio chunks, transcript hypotheses/commits, context updates, suggestion updates, errors, and
  usage events;
- the same normalized domain events as local providers so UI behavior does not fork;
- provider abstraction and routing by language, region, model capability, latency, and policy;
- explicit consent and persistent remote-mode indication;
- configurable audio/transcript retention, including a no-retention live-processing mode;
- reconnect/resume rules and an explicit failure mode; never silently switch local to remote or remote to a
  different provider;
- tenant quotas, concurrency limits, cost controls, cancellation, and usage reporting;
- latency, accuracy, and availability service objectives measured separately;
- redaction and support-access controls for sensitive transcripts;
- asynchronous job API for post-service transcription, summarization, indexing, and other non-live AI work.

Remote AI must not share its lifecycle with collaboration sockets merely because both use WebSockets. They
have different scaling, privacy, failure, and retention characteristics.

### Epic H — Hosted operations, security, privacy, and administration

Make the other server epics operable rather than treating production concerns as ticket footnotes.

Requirements:

- infrastructure environments, secrets management, migrations, and deployment rollback;
- structured logs, metrics, traces, alerting, status page, and incident process;
- rate limiting, input validation, malware scanning for uploads, dependency/container scanning, and routine
  access review;
- encryption in transit and at rest with documented key-management boundaries;
- tenant-aware support console with time-bounded, audited impersonation or data access;
- data inventory, subprocessors, retention schedules, export/deletion workflows, and regional requirements;
- billing/entitlement integration only after packaging is decided;
- load, soak, failover, backup-restore, and tenant-isolation tests.

## 4. Suggested delivery sequence

The smallest coherent hosted path is:

1. decide identity, tenancy, and initial synchronized-resource boundaries;
2. define versioned API, event, and artifact contracts;
3. ship public website/downloads and generic release/content manifests;
4. build identity/organization foundations;
5. build durable service-plan storage and offline synchronization;
6. add real-time service-plan collaboration on the same durable model;
7. add broader library/assets synchronization;
8. productionize the remote AI gateway independently;
9. add advanced history, comments, organization knowledge, and administration.

The website and generic artifact distribution can begin before collaboration. Collaboration must not begin as
a peer-to-peer-only experiment if durable remote collaboration is the agreed product outcome.

## 5. Decisions recommended now

1. **Keep local-only operation account-free.** Require authentication only for hosted features.
2. **Use a hosted relay and durable store for collaboration.** Local LAN discovery may be a later convenience,
   not the canonical collaboration architecture.
3. **Start collaboration with service plans.** Do not attempt every library and binary asset in v1.
4. **Use CRDTs selectively.** Ordered agenda structures and rich collaborative text may benefit; immutable
   binaries, permissions, billing, and catalogue metadata should use conventional transactional APIs.
5. **Separate update channels.** Application releases, managed content, and AI models have different manifests,
   approvals, and rollback behavior even if they share storage/CDN infrastructure.
6. **Keep scraping generic and legally gated.** Build the ingestion/publishing contract before committing to a
   particular copyrighted source.
7. **Keep remote AI optional and explicit.** Local AI remains available where hardware and language support it.
8. **Keep live-output authority on one device.** Remote collaborators prepare content; they do not race the live
   operator.

## 6. Product decisions required before tickets are numbered

### Collaboration and storage

- Is the first shared unit an entire organization library, a location library, or an individual project?
- Which resources are in collaboration v1: agenda structure only, agenda plus notes, or native slide editing?
- Are comments and named history required in v1, or immediately after convergent editing?
- Should media binaries sync automatically, on demand, or never in the first release?
- What is the offline edit window and how long must tombstones/history be retained?
- Is self-hosting a product requirement, a future option, or explicitly unsupported?

### Identity and commercial model

- Can a user belong to multiple organizations and locations at launch?
- Which roles are required, and may operators edit shared libraries?
- Is hosted service included, subscription-based, usage-based, or undecided?
- Are SSO, domain claiming, and SCIM launch requirements or enterprise follow-ups?

### Managed songbook and downloads

- Does VersAI have permission to redistribute the target songbook, or may it only help users import it?
- Are updates automatic, notify-and-approve, or controlled by an organization administrator?
- Must admins pin a content version for all church devices?
- Which desktop platforms and release channels are supported first?

### Remote AI and data governance

- Which regions may process and store audio/transcripts?
- Is zero-retention live processing required?
- Who owns recordings, transcripts, derived embeddings, and organization knowledge?
- Can an organization administrator disable all remote AI organization-wide?
- What latency/availability target justifies remote live suggestions during a service?

## 7. Relationship to the current backlog

- Current VRS-097 is output-compositor work; it is not the pasted backlog’s advanced customization ticket.
- Current Epic 26 / VRS-118–124 already expands advanced display customization and pagination beyond the
  original VRS-096/VRS-097 descriptions.
- VRS-150 correctly limits itself to remote-provider client contracts and consent UX. Production remote AI is
  Epic G above.
- VRS-008 is too small to represent a production release service; it remains a desktop foundation ticket.
- No current ticket set provides durable Google-Docs-style collaboration or organization-wide storage.
- The pasted LoveWorld scraper/update tickets should not be restored as desktop tickets. Their generic client
  consumer belongs under Epic B/F; the legally gated ingestion job belongs in the hosted/service backlog.
- The local relational/graph-ready AI data model is compatible with future organization sync only if stable
  UUIDs, visibility, provenance, and synchronization metadata are introduced before cloud rollout.

## 8. Ticket-writing gate

Before creating implementation tickets, produce four short decision records:

1. tenancy and role model;
2. synchronized resource matrix (owner, visibility, merge, delete, asset policy);
3. collaboration document model and live-output ownership rule;
4. remote-data retention, region, and consent policy.

After those decisions, split each epic into contract/design, server implementation, desktop integration,
operational readiness, and end-to-end verification tickets. Server tickets should live in the repository that
will actually own the service; this desktop repository should retain only shared contracts and client work.
