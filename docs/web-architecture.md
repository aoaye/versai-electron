# VersAI web architecture for review

**Proposal · 19 December 2026** · [Full requirements](VersAI%20Hosted%20Platform,%20Collaboration,%20and%20Distribution%20Requirements.md) · [Hosted AI and content rights](ai-workflows-and-hosted-catalogue.md#hosted-architecture-for-discussion) · [Desktop service plans](service-plan-architecture.md)

## What works when the network fails?

A prepared service runs from a local revision and verified files. Only the operator's device can take a cue live. Local use requires no account. A connection adds shared preparation, distribution, archives and optional remote processing. If the connection drops, the operator continues manually, remote features report the interruption and draft edits queue locally. Never silently switch processing location, replay remote commands or replace the running revision after reconnecting.

## Repository proposal

Request one private GitHub repository, `aoaye/versai-platform`, with `main` as its default branch. Keep [versai-electron](https://github.com/aoaye/versai-electron) independently releasable. The desktop repository owns the paired LAN remote, its command protocol and the offline player. Cloud availability must never determine whether a remote can control a local service.

| Platform path        | Ownership                                                                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/site`          | Marketing, public documentation and download pages. Publish static assets to a CDN from a private repository.                                                                       |
| `apps/portal`        | Account, billing, organisation, plan editor, shared library and archive UI.                                                                                                         |
| `services/api`       | Application modules, persistence, authorisation, billing events and signed transfer grants.                                                                                         |
| `services/realtime`  | Collaboration sessions and remote audio streams with separate quotas and execution pools.                                                                                           |
| `workers/`           | Asynchronous media, catalogue, archive and inference jobs. Keep model assets outside Git.                                                                                           |
| `packages/contracts` | Versioned OpenAPI and event schemas, compatibility fixtures and generated client releases. Electron pins a released version. Test older desktop clients before changing a contract. |
| `packages/ui`        | Browser design tokens and components. Never import desktop internals into a public build.                                                                                           |
| `infra/`             | Environment configuration and deployment definitions. Keep credentials outside Git.                                                                                                 |

Build and deploy changed apps independently. Run all dependent checks on contract changes. Limit each deployment identity to its target environment. Split a repository if a supplier needs restricted source access, the infrastructure requires separate read permissions, or an SDK goes public. A folder boundary alone cannot restrict repository read access.

## Proposed deployment

Start with one application backend divided by domain, one transactional database, object storage and a durable job queue. Scale streaming sessions and background workers independently. A public visitor should be able to read documentation and download an installer during an account outage.

```mermaid
flowchart LR
  Visitor --> CDN[Public site, manual and signed releases]
  Portal[Web portal] --> API[Application API]
  Portal --> Checkout[Hosted checkout]
  Checkout -->|Verified billing events| API
  Desktop[Desktop drafts and offline queue] <-->|Changes and approvals| API
  API --> DB[(Accounts, organisations, memberships, entitlements and revisions)]
  API -->|Scoped transfer grants| Assets[(Private assets, packs and archives)]
  Desktop <-->|Resumable transfers| Assets
  API --> Jobs[Durable queue]
  Jobs --> Workers[Import, archive and AI workers]
  Workers --> Assets
  Workers --> API
  API -->|Short-lived session grants| Gateway[Realtime gateway]
  Desktop <-->|Collaboration or opt-in audio| Gateway
  Gateway --> API
  Gateway --> Inference[Speech and suggestion workers]
  Desktop -->|Operator selects a verified revision| Local[Local plan and media]
  Local --> Live[Operator-controlled outputs]
```

Arrows represent logical data flow. The client presents a grant when requesting a private object. Public release hosting and private customer files have separate access rules.

## Ownership and first workflows

| Domain                     | Source of truth and behaviour                                                                                                                                                                                                                                                                            |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and organisations | Browser sign-in returns the desktop to an approved organisation and location. The API checks membership on every scoped operation. Audit administrative cross-location access. Revoke devices and isolate local caches by account.                                                                       |
| Billing and access         | The website owns checkout and account management. Process duplicate and out-of-order provider events idempotently. Issue signed, time-bounded offline grants. Preserve core projection and freeze active-run capabilities as defined in Epic 34.                                                         |
| Downloads                  | Separate app, content and model channels. Clients verify manifests, download to staging, check integrity, activate atomically and retain a rollback path. Gate each edition and permitted use. Do not copy restricted packs into shareable service files.                                                |
| Shared preparation         | A location owns shared plans and assets. Persist accepted changes with revision checks. Use an offline queue with stable operation IDs. A conflict preserves both drafts for review. Presence is temporary. Introduce collaborative text editing after ordered plan changes and reconnect work reliably. |
| Live service               | Freeze a resolved local revision and its dependencies. Show incoming edits as proposals. Take a new revision only on explicit operator approval. Service events record what actually happened.                                                                                                           |
| Remote AI                  | Check consent, allowance and language before opening a short-lived session. Stream timestamped audio and return sequenced partials, finals and suggestions. A clean client without model weights must work. Cancel expired work and prevent stale results changing Live.                                 |
| Archives                   | Upload recordings and transcripts only under an explicit retention policy. Index by tenant and location, enforce access on search and playback, and propagate deletion to derived clips and indexes.                                                                                                     |

## Example review scenario

A pastor changes the closing song at home while the venue computer is offline. The computer resumes from its last acknowledged revision and downloads the new media into staging. If the local team edited the same cue, show both versions. If an asset or entitlement is missing, keep the current service playable and identify the unresolved cue. If the service has begun, approval updates the draft only until the operator explicitly switches the running content.

## Product decisions and recommendations

### What counts as a library?

Keep a local workspace private by default. Importing a file there never uploads it. A member can explicitly publish selected resources to a shared location. Inside an explicitly shared workspace, show the destination before import and inherit the organisation's permissions, approval and retention rules. An administrator can set defaults for shared workspaces without silently publishing a member's private files.

| Content                                       | What synchronises                                                                                           | What uses the storage allowance                                                                                                                         |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Songs, readings, plans and notes              | Selected records, arrangements, revisions, references and tags                                              | Include ordinary structured records in the subscription. Count attached files separately.                                                               |
| Images, video, audio, decks, fonts and themes | Approved imports, originals, custom presets and reusable design resources                                   | Count unique stored files within the organisation, including retained versions. Explain restrictions before uploading.                                  |
| Vendor content and managed packs              | Authorised identifiers, edition and availability                                                            | Download eligible content from the catalogue. Do not copy restricted books into the organisation bucket or bill every church for the same managed file. |
| Service archives                              | Separately published recordings, transcripts, chapters, notes and clips                                     | Count retained uploaded recordings and published derivatives. Make retention and deleting old versions explicit.                                        |
| Local working data                            | No automatic sync of caches, drafts outside shared workspaces, credentials, recovery files or model weights | No charge against hosted storage.                                                                                                                       |

Mirror the permitted catalogue metadata to each device. Pin complete upcoming services before going offline, let operators pin more folders or an entire location, and evict only recoverable, unpinned cache files. Display **Available on this device** separately from **Stored by the organisation**. A larger cloud subscription cannot fix a full venue disk. If a service cannot fit, identify the affected cues before rehearsal.

### Subscription proposal

Subscription is the working model for hosted services. Preserve account-free local presentation. Avoid per-volunteer charging. Offer monthly and annual billing with a pooled organisation allowance and optional site limits.

- **Local** includes offline preparation, projection, portable handoffs and a paired LAN remote. Decide desktop purchase terms separately.
- **Team** includes one location, collaboration, shared library, archives, storage and an allowance of hosted processing. Invite volunteers without a seat charge.
- **Organisation** adds multiple sites, delegated administration, centrally distributed themes and content, audit history, retention controls, organisation-wide search and evidence-linked knowledge graphs.
- Sell extra storage in recurring blocks and additional hosted processing as explicit top-ups. Keep automatic purchases off by default. Show remaining hours by service type, a spend cap and alerts at 80% and 95%. Reserve enough allowance for a scheduled run before it begins. Protect navigation, playback, export and existing recordings if quota is reached. Never silently delete material or switch processing location.

**Illustrative sizing, not prices.** Four two-hour services per month at 128 kb/s audio use about 0.46 GB per month. At 5 Mb/s video the same eight hours use 18 GB. A year is roughly 5.5 GB or 216 GB respectively, before copies, clips and overhead. Model a 25 GB Team allowance and 100 GB add-ons against actual storage, delivery, backups, support and inference costs before publishing quantities or prices. Track delivered audio minutes separately from offline archive jobs. Do not meter retries twice.

### Browser and remote control

The **local remote** is a distinct mobile web interface, served by the desktop over the LAN. Work offline. Pair by QR code and operator approval, begin with read-only Stage and speaker notes, then allow narrowly scoped navigation. Show the controlled device, permissions and current connection. Disconnect and revoke from the desktop. Drop stale commands after reconnect. Signing into a cloud account or editing a plan grants no live authority. Internet remote control requires a separate design decision.

The **hosted portal** covers public downloads, accounts, billing, membership, collaborative plans, shared media, themes and approved distribution. Add organisation archives, permission-filtered search, collections and knowledge graphs after access, provenance and deletion work across locations. Keep browser projection outside the first release.

### Global launch and privacy

Design for worldwide use with English as the first interface language. Externalise strings, use locale-aware dates, currencies and time zones, support Unicode and test right-to-left layouts. Confirm available locales and provider coverage before promising a market a particular service.

Apply a high common privacy baseline. Keep processing local by default, collect minimal metadata, separate permission to record from permission to upload or reuse, provide retention controls, export and deletion, and restrict derived indexes and graphs to the source audience. Default to no training on customer content. Use explicit shared-space indicators and configure recurring policies once where permitted. Escalate a proposed change that would add repeated live prompts, disable offline playback or materially increase latency.

An initial EU region is a cost assumption. Review actual processing locations, subprocessors, international transfers, children's data and sensitive religious information market by market before enabling hosted processing. A single strict preset cannot guarantee worldwide compliance. See the [EDPB guidance on international transfers](https://www.edpb.europa.eu/sme-data-protection-guide/international-data-transfers_en).

## Delivery and evidence

1. Publish the site, manual, checksummed installers and signed update manifests. Exercise a failed update and rollback.
2. Add sign-in, a location, a device grant and test billing. Verify revoked access, account switching and duplicate payment events.
3. Exercise two vertical slices independently. Move one service with linked assets between two devices and run it disconnected. Stream one opted-in microphone session from a model-free device to a preview-only suggestion and interrupt the network.
4. Add concurrent editing, history, publishing and archive search. Simulate conflicting edits, missing assets and permission changes during a service. Confirm no change to projected content.

The existing desktop tickets [239–250](tickets/vrs-239.md), [251–257](tickets/vrs-251.md) and [258–266](tickets/vrs-258.md) cover distribution, external planning and the cloud client. Server APIs, infrastructure, operating budgets and rollout decisions still need review.
