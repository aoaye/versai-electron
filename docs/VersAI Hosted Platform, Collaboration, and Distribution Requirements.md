# VersAI Hosted Platform, Collaboration, and Distribution Requirements

**Status:** Planning draft  
**Date:** 2026-08-20
**Purpose:** Define the hosted systems VersAI will eventually require without mixing their server-side
implementation into the current desktop backlog.

## 1. Product boundary

VersAI remains a local-first desktop application. A church must be able to prepare and run a service after sign-in
or network loss when all required content is already on the device. Hosted services add accounts and billing,
distribution, remote storage, collaboration, organization administration, and optional remote AI; they must not
become a hidden dependency in the live presentation path.

The future hosted platform is not one monolithic feature. It consists of independently deployable capabilities:

1. public website and documentation;
2. release and managed-content distribution;
3. identity, organizations, membership, and authorization;
4. durable remote storage and synchronization;
5. real-time collaborative editing;
6. remote AI sessions and asynchronous AI jobs;
7. customer billing, subscriptions, metering, and signed entitlement issuance;
8. operational, security, privacy, and support controls.

The LoveWorld scraper is deliberately outside the desktop application and outside its release process. If it
is pursued, it should be a small scheduled ingestion service that publishes a validated, versioned content
artifact. The app consumes only the signed manifest and artifact API.

## 2. Architectural principles

- **Local-first:** local SQLite and local assets remain usable without the service.
- **No network on the live critical path:** loss of connectivity cannot stop slide navigation or outputs.
- **Explicit cloud state:** the UI distinguishes local-only, syncing, synced, offline, conflicted, and failed.
- **Stable identities:** synchronizable entities use UUIDs and organization scoping from creation.
- **Server-authoritative access:** clients may work offline, but the server enforces tenancy and permissions.
- **Website-authoritative commerce:** checkout, payment methods, invoices, cancellation, and subscription management
  live on the customer website; the desktop never handles card details or becomes the billing source of truth.
- **Content and binaries are separate:** relational metadata and collaboration state do not carry large media
  blobs; assets live in object storage and are addressed by immutable hash.
- **Versioned contracts:** desktop releases, website, content pipeline, synchronization, and AI endpoints can
  evolve independently through versioned APIs and capability negotiation.
- **Privacy by design:** remote audio, transcripts, recordings, and AI-derived data require explicit purpose,
  retention, region, and deletion rules.
- **Observable and recoverable:** every hosted subsystem has health signals, audit events, backups, restore
  procedures, and idempotent retry behavior.

## 3. Proposed product epics

These are hosted scope groups, not desktop ticket numbers. Number server implementation work only in the repository
that will own the services, after the decision records in Section 8 are resolved.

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

- browsable, searchable catalogues with package descriptions, provenance, licence/territory requirements,
  compatibility, versions, sizes, and release notes;
- immutable artifacts in object storage behind a CDN;
- signed manifests containing artifact id, semantic/content version, compatibility range, size, checksum,
  publication time, channel, and revocation state;
- stable and preview release channels;
- conditional requests and small manifest polling rather than redownloading catalogues;
- explicit manual download/install for every available package, including a direct authenticated website download
  when the desktop client is unavailable;
- resumable downloads, integrity verification, atomic installation, rollback, and disk-space preflight;
- update notifications that never interrupt a live service;
- separate per-package/per-channel update policies: manual only, notify and approve, automatic, pinned version, or
  disabled; organization policy may constrain but must be visible to the affected location;
- entitlement and territory fields where licensed content requires them;
- short-lived authorized download URLs and server-side entitlement checks for restricted artifacts;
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
- browser-based desktop sign-in using Authorization Code with PKCE or a similarly secure public-client flow; the
  desktop never receives a website password or payment credential;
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
- location-scoped libraries automatically mirrored to authorized devices at that church, subject to visible storage,
  bandwidth, offline-availability, and administrator policy;
- organization administrators can discover and access every location's synchronized data, while non-admin access
  remains explicitly granted; every cross-location administrative access is visible and audited;
- organization administrators can publish a governed resource version to selected locations or the whole
  organization with provenance, target set, update policy, effective time, and withdrawal state;
- published resources define whether a location must consume the managed version, may override selected fields, or
  may fork an independent local copy; unresolved conflicts never silently replace local work;
- devices report mirror/download state and insufficient-disk failures without deleting the last usable local version;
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

Provide Google-Docs-style multi-user editing for preparation workflows. The first implementation milestone should be
the service plan/agenda, but full native-slide collaboration is a committed capability, followed by songs, templates,
and notes on the same durable synchronization foundation.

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
  delivery;
- native-slide tests for simultaneous element creation, rich-text edits, move/resize, layering, deletion, undo intent,
  selection/presence, asset references, and reconnection without flattening the structured slide model.

Real-time collaboration is a preparation feature, not a distributed live-control feature. Exactly one device
should own each live output session unless a later, separately safety-reviewed handover protocol is introduced.

### Epic F — Desktop cloud integration and offline UX

Keep client concerns separate from the server epics while giving users a coherent workflow.

Requirements:

- browser-based sign-in, organization/location selection, and device naming;
- local-only and cloud-backed project creation;
- sync status, pending changes, conflict/recovery surfaces, and manual retry;
- safe open behavior when cloud content is unavailable;
- asset availability indicators and “make available offline” controls;
- no forced sign-in at startup for existing local users;
- local cache isolation between organizations and secure credential storage;
- feature/capability negotiation with older server and desktop versions;
- signed entitlement refresh and offline status using the Epic 34 desktop contracts;
- website account, upgrade, billing, and subscription-management links opened through the safe external-navigation
  boundary rather than an embedded card/payment form;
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
- payment-webhook, entitlement-issuer, and usage-meter observability without storing payment credentials in VersAI;
- load, soak, failover, backup-restore, and tenant-isolation tests.

### Epic I — Customer accounts, billing, subscriptions, and entitlement issuance

Make the hosted account system the commercial source of truth while keeping payment collection out of the desktop
application. The customer website owns checkout and account management; the desktop consumes account context and
signed capability snapshots through the contracts defined by Epic 34.

Requirements:

- website account portal for profile, organizations/locations, invitations, registered devices, security sessions,
  subscription status, payment methods, invoices/receipts, plan changes, cancellation, and data-export/deletion links;
- hosted checkout through a PCI-compliant payment provider; card or bank details never pass through or persist in the
  desktop application or VersAI application database beyond provider-issued references and safe display metadata;
- products, prices, currencies, billing intervals, trials, coupons/credits, taxes, refunds, cancellation timing,
  dunning, and renewal policy represented explicitly rather than inferred from UI labels;
- subscription ownership at user/location/organization scope, including billing administrators and auditable transfer
  of billing responsibility;
- idempotent, authenticated payment webhooks and a durable subscription state machine covering trial, active,
  payment issue, grace, cancelled-at-period-end, expired, refunded, disputed, and administratively suspended states;
- a versioned server-side product catalogue mapping commercial products to the stable capability keys, limits, and
  allowances defined by VRS-184; desktop code never branches on payment-provider price IDs or plan names;
- signed, context-bound entitlement snapshots containing catalogue revision, grants/limits, account/organization/
  location/device subject, refresh/expiry/offline-valid-until times, and key identity, compatible with VRS-185/186;
- signing-key rotation, device registration/revocation, organization/location switching, old-client negotiation, and
  an audit trail for every material entitlement transition;
- authoritative remote-AI, storage, device, and concurrency usage meters with allowances, administrator budgets,
  alerts, and hard caps; usage records exclude prompts, transcripts, song/scripture text, file paths, and private
  content identifiers;
- authenticated website deep links from the desktop for upgrade/manage actions, returning refreshed entitlements
  through the normal provider flow rather than trusting query-string success flags;
- support/admin correction workflows with least privilege, reason capture, time bounds, audit, and customer-visible
  history where appropriate;
- reconciliation jobs and alerts for missed/duplicated/out-of-order webhooks, provider outages, entitlement drift,
  invoice/payment mismatch, and usage-meter lag.

The website/payment provider owns financial interaction; the VersAI account and entitlement services own product
access. A successful checkout is not itself authorization until the authenticated webhook/state transition produces a
new signed entitlement. Local-only Core use remains account-free.

## 4. Suggested delivery sequence

The smallest coherent hosted path is:

1. decide identity, tenancy, and initial synchronized-resource boundaries;
2. define versioned API, event, and artifact contracts;
3. ship public website/downloads and generic release/content manifests;
4. build identity/organization foundations;
5. build website billing, subscription state, product catalogue, and signed entitlement issuance;
6. build durable service-plan storage, automatic location mirroring, and offline synchronization;
7. add real-time service-plan collaboration on the same durable model, then native-slide collaboration;
8. add governed organization publishing and broader library/assets synchronization;
9. productionize the remote AI gateway independently;
10. add advanced history, comments, organization knowledge, and administration.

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
9. **Keep payments on the website.** The desktop signs in through the browser, consumes signed entitlements, and
   opens authenticated management links; it never collects payment credentials or treats checkout UI as authorization.
10. **Mirror at location scope and govern at organization scope.** Authorized church devices automatically mirror
    their location library; organization administrators alone receive organization-wide discovery/access and can
    publish governed resources to selected or all locations, with every administrative access audited.
11. **Commit to native-slide collaboration.** Service-plan collaboration may establish the transport and convergence
    model first, but structured native slides are part of the required Google-Docs-style outcome.
12. **Do not plan self-hosting.** The initial and currently intended product is the VersAI-hosted service; self-hosting
    is not a launch or near-term requirement.

## 6. Product decisions required before hosted tickets are numbered

### Collaboration and storage

- Is the first shared unit an entire organization library, a location library, or an individual project?
- Does the first collaboration release include native slides, or ship agenda/notes first with native slides as the
  next required milestone?
- Are comments and named history required in v1, or immediately after convergent editing?
- Should media binaries sync automatically, on demand, or never in the first release?
- What is the offline edit window and how long must tombstones/history be retained?

### Identity and commercial model

- Can a user belong to multiple organizations and locations at launch?
- Which roles are required, and may operators edit shared libraries?
- Is Production Pro independent, bundled into Cloud Team/Organization, or available both ways?
- Is Cloud Team priced per location, by storage band, or by organization base plus locations?
- Does a location or its parent organization own and pay for each subscription by default?
- Which launch currencies, tax regions, payment methods, refund policy, trial policy, and dunning/grace rules apply?
- Are SSO, domain claiming, and SCIM launch requirements or enterprise follow-ups?

### Managed songbook and downloads

- Does VersAI have permission to redistribute the target songbook, or may it only help users import it?
- Are updates automatic, notify-and-approve, or controlled by an organization administrator?
- Must admins pin a content version for all church devices?
- May locations override, fork, or only consume an organization-published songbook/content resource?
- Must every managed package also be downloadable manually from the website, or only packages compatible with the
  signed-in user's registered platforms?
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
- VRS-184–190 define the desktop capability/entitlement consumer and offline-live contract. Epic I above owns the
  synchronized account, website-payment, subscription, metering, and signed-issuer services it will eventually consume.
- VRS-238–250 define the generic managed-content and scripture acquisition clients; hosted catalogue publishing,
  downloads, payments, and rights remain Epic A/B/I responsibilities above.
- VRS-258–266 define the desktop sync/collaboration/mirroring/publishing client and conformance contracts; Epic C–F/H
  above still own the hosted identity, storage, collaboration, administration, and operational implementation.
- The pasted LoveWorld scraper/update tickets should not be restored as desktop tickets. Their generic client
  consumer belongs under Epic B/F; the legally gated ingestion job belongs in the hosted/service backlog.
- The local relational/graph-ready AI data model is compatible with future organization sync only if stable
  UUIDs, visibility, provenance, and synchronization metadata are introduced before cloud rollout.

## 8. Ticket-writing gate

Before creating hosted implementation tickets, produce six short decision records:

1. tenancy and role model;
2. synchronized resource matrix (owner, visibility, merge, delete, asset policy);
3. collaboration document model and live-output ownership rule;
4. remote-data retention, region, and consent policy;
5. billing ownership, subscription states, refund/dunning policy, and product-to-capability mapping;
6. managed-resource publication, override/fork, mirroring, pinning, and manual-download policy.

After those decisions, split each epic into contract/design, server implementation, desktop integration,
operational readiness, and end-to-end verification tickets. Server tickets should live in the repository that
will actually own the service; this desktop repository should retain only shared contracts and client work.
