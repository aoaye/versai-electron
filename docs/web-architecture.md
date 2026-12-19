# VersAI web architecture for review

**Proposal · 19 December 2026** · [Full requirements](VersAI%20Hosted%20Platform,%20Collaboration,%20and%20Distribution%20Requirements.md) · [Hosted AI and content rights](ai-workflows-and-hosted-catalogue.md#hosted-architecture-for-discussion) · [Desktop service plans](service-plan-architecture.md)

## What works when the network fails?

A prepared service runs from a local revision and verified files. Only the operator's device can take a cue live. Local use requires no account. A connection adds shared preparation, distribution, archives and optional remote processing. If the connection drops, the operator continues manually, remote features report the interruption and draft edits queue locally. Never silently switch processing location, replay remote commands or replace the running revision after reconnecting.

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

## Decisions for review

1. **Sharing default.** Recommend local-only until a user explicitly publishes a plan to a location. Should all newly created plans in an organisational workspace be shared by default?
2. **Offline media.** Mirror location metadata and cache every dependency of upcoming services. Should a venue also mirror its entire library, subject to a storage budget?
3. **Residency and retention.** Start with one EU region as a planning assumption. Confirm target markets, retention periods, deletion commitments and any restrictions on third-party processing before choosing providers.
4. **Commercial model.** Decide whether hosted compute is metered per organisation or pooled by plan. Define offline grace periods and rights separately for each licensed catalogue.
5. **Product scope.** Start with account management and plan collaboration in the browser. Defer a full browser projection engine until a specific venue workflow requires it.

## Delivery and evidence

1. Publish the site, manual, checksummed installers and signed update manifests. Exercise a failed update and rollback.
2. Add sign-in, a location, a device grant and test billing. Verify revoked access, account switching and duplicate payment events.
3. Exercise two vertical slices independently. Move one service with linked assets between two devices and run it disconnected. Stream one opted-in microphone session from a model-free device to a preview-only suggestion and interrupt the network.
4. Add concurrent editing, history, publishing and archive search. Simulate conflicting edits, missing assets and permission changes during a service. Confirm no change to projected content.

The existing desktop tickets [239–250](tickets/vrs-239.md), [251–257](tickets/vrs-251.md) and [258–266](tickets/vrs-258.md) cover distribution, external planning and the cloud client. Server APIs, infrastructure, operating budgets and rollout decisions still need review.
