# AI workflows, hosted delivery and catalogue rights

Discussion draft · 19 December 2026 · VRS-364. Ticket numbers refer to docs/tickets/vrs-NNN.md. A feature in the app may require a model, entitlement or an enabled setting. Completion of a ticket does not demonstrate accuracy at a venue.

## AI feature inventory

This is a product discussion snapshot. Linked tickets provide implementation history or follow-up work. Their individual status fields track delivery. Some workflows combine recognition or generation with conventional search and rules.

### Implemented or substantially implemented

| Feature | Current purpose | Related work |
| --- | --- | --- |
| Live transcription | Recognise speech from the selected input. | [VRS-135](tickets/vrs-135.md), [VRS-137](tickets/vrs-137.md), [VRS-139](tickets/vrs-139.md), [VRS-353](tickets/vrs-353.md) |
| Multilingual recognition | Use language-specific or multilingual speech packs. Coverage varies by profile. | [VRS-343](tickets/vrs-343.md), [VRS-353](tickets/vrs-353.md) |
| Transcript stabilisation | Reconcile revisions and utterance boundaries. | [VRS-138](tickets/vrs-138.md), [VRS-328](tickets/vrs-328.md), [VRS-329](tickets/vrs-329.md) |
| Transcript polishing | Apply guarded text corrections for display and retain the original evidence. | [VRS-328](tickets/vrs-328.md), [VRS-366](tickets/vrs-366.md) |
| Contextual vocabulary | Use service context to improve recognition of likely terms. | [VRS-140](tickets/vrs-140.md) |
| Semantic scripture search | Retrieve passages by meaning alongside lexical and reference search. | [VRS-129](tickets/vrs-129.md), [VRS-131](tickets/vrs-131.md), [VRS-132](tickets/vrs-132.md) |
| Live scripture suggestions | Match spoken references, quotations and paraphrases. | [VRS-142](tickets/vrs-142.md), [VRS-145](tickets/vrs-145.md), [VRS-354](tickets/vrs-354.md) |
| Scripture automation | Keep Preview selection and Live display subject to separate calibration and operator settings. | [VRS-216](tickets/vrs-216.md), [VRS-217](tickets/vrs-217.md) |
| Adaptive lyric following | Estimate position in the active song and suggest a slide. Automatic actions have separate gates. | [VRS-166](tickets/vrs-166.md), [VRS-168](tickets/vrs-168.md), [VRS-321](tickets/vrs-321.md), [VRS-352](tickets/vrs-352.md) |
| Recording-to-lyrics import | Prepare editable lyrics from captions, OCR or audio. | [VRS-337](tickets/vrs-337.md), [VRS-338](tickets/vrs-338.md), [VRS-339](tickets/vrs-339.md) |
| Lyric structure proposals | Propose sections and line groupings for review. | [VRS-211](tickets/vrs-211.md) |
| Projection coaching | Flag readability and slide-break issues while authoring. | [VRS-212](tickets/vrs-212.md) |
| Song anomaly detection | Flag inconsistent lyrics or possible version conflicts. | [VRS-213](tickets/vrs-213.md) |
| Song classification | Suggest themes and metadata for review. | [VRS-214](tickets/vrs-214.md) |
| Service understanding | Infer phases, topics and notable moments from service evidence. | [VRS-220](tickets/vrs-220.md), [VRS-223](tickets/vrs-223.md), [VRS-224](tickets/vrs-224.md) |
| Service notes | Prepare structured drafts for review. | [VRS-225](tickets/vrs-225.md), [VRS-226](tickets/vrs-226.md) |
| Speaker diarization | Separate speakers in recordings and review assignments. | [VRS-275](tickets/vrs-275.md), [VRS-276](tickets/vrs-276.md), [VRS-278](tickets/vrs-278.md) |
| Local archive intelligence | Search across retained services and inspect supporting evidence. | [VRS-270](tickets/vrs-270.md), [VRS-271](tickets/vrs-271.md) |
| Contextual help | Search the manual by typed or dictated question and navigate to named controls. | [VRS-341](tickets/vrs-341.md) |

Field evaluation remains especially important for sung lyrics, multilingual speech, polishing and speaker separation. A working path alone gives no assurance of accuracy or readiness for automatic presentation.

### Already planned or in review

| Feature | Remaining scope | Tickets |
| --- | --- | --- |
| Semantic song search | Find library songs by meaning. | [VRS-073](tickets/vrs-073.md) |
| Hosted AI providers | Define consent and provider contracts and pilot hosted transcription. | [VRS-150](tickets/vrs-150.md), [VRS-330](tickets/vrs-330.md) |
| Multilingual scripture understanding | Reconcile existing speech packs with language-specific parsing, cross-language retrieval and evaluation. | [VRS-203](tickets/vrs-203.md), [VRS-204](tickets/vrs-204.md), [VRS-205](tickets/vrs-205.md), [VRS-206](tickets/vrs-206.md), [VRS-207](tickets/vrs-207.md), [VRS-208](tickets/vrs-208.md) |
| Speaker recognition and adaptation | Enrol consenting speakers and evaluate reviewed adaptation. | [VRS-280](tickets/vrs-280.md), [VRS-281](tickets/vrs-281.md), [VRS-282](tickets/vrs-282.md) |
| Ministry knowledge graph | Link archived evidence and explore cross-service patterns. | [VRS-283](tickets/vrs-283.md), [VRS-284](tickets/vrs-284.md), [VRS-285](tickets/vrs-285.md), [VRS-286](tickets/vrs-286.md), [VRS-287](tickets/vrs-287.md), [VRS-288](tickets/vrs-288.md), [VRS-289](tickets/vrs-289.md) |
| Evidence-linked ministry assistant | Answer questions with citations and support reviewed Bible study. | [VRS-290](tickets/vrs-290.md), [VRS-291](tickets/vrs-291.md), [VRS-292](tickets/vrs-292.md), [VRS-293](tickets/vrs-293.md), [VRS-294](tickets/vrs-294.md), [VRS-295](tickets/vrs-295.md), [VRS-296](tickets/vrs-296.md), [VRS-297](tickets/vrs-297.md) |
| Intelligent recording search and clip generation | Find moments, trim, review and export clips. | [VRS-298](tickets/vrs-298.md), [VRS-299](tickets/vrs-299.md), [VRS-300](tickets/vrs-300.md), [VRS-301](tickets/vrs-301.md), [VRS-302](tickets/vrs-302.md), [VRS-303](tickets/vrs-303.md), [VRS-304](tickets/vrs-304.md) |
| Predictive presentation cues | Rank possible next actions and evaluate timing and safety. | [VRS-305](tickets/vrs-305.md), [VRS-306](tickets/vrs-306.md), [VRS-307](tickets/vrs-307.md), [VRS-308](tickets/vrs-308.md), [VRS-309](tickets/vrs-309.md), [VRS-310](tickets/vrs-310.md), [VRS-311](tickets/vrs-311.md), [VRS-312](tickets/vrs-312.md) |
| Church-specific vocabulary | Let an operator maintain terms and aliases. | [VRS-346](tickets/vrs-346.md) |
| Scripture follow-along and history | Keep passage history and follow a reading. | [VRS-347](tickets/vrs-347.md) |
| Contextual voice commands | Interpret spoken directions against the active content. | [VRS-348](tickets/vrs-348.md), [VRS-361](tickets/vrs-361.md), [VRS-367](tickets/vrs-367.md) |
| Continuous speech improvements | Resolve timing, revision and readiness issues. The first two tickets are in review. | [VRS-355](tickets/vrs-355.md), [VRS-356](tickets/vrs-356.md), [VRS-360](tickets/vrs-360.md) |
| Suggestion ranking and ambiguity handling | Review card timing, history and grouped matches. Calibrate ties separately. | [VRS-357](tickets/vrs-357.md), [VRS-358](tickets/vrs-358.md), [VRS-359](tickets/vrs-359.md), [VRS-363](tickets/vrs-363.md) |

### Additional features to brainstorm

The four candidates for the first discussion are **intelligent rehearsal, live translation, song recognition and production assistance**. These are proposals with testable criteria. No delivery order or release commitment has been agreed.

| Feature | Operator benefit | Proposal |
| --- | --- | --- |
| Intelligent rehearsal | Step through a plan offline to catch missing assets, broken links, unreadable slides, unavailable translations and input problems. | [VRS-369](tickets/vrs-369.md) |
| Live translation | Let an operator preview translated speech and route different caption languages to separate audience feeds. Keep the original transcript intact. | [VRS-370](tickets/vrs-370.md) |
| Song recognition | Identify a song from live worship when no song is selected. Offer matching library versions and hand off to the existing tracker after confirmation. | [VRS-371](tickets/vrs-371.md) |
| Production assistant | Monitor active inputs and outputs during a service. Warn the operator about sustained silence, clipping, disconnected microphones, stalled video and unhealthy outputs. | [VRS-372](tickets/vrs-372.md) |
| Sermon preparation assistant | Turn an outline or sermon notes into ordered slides with reviewable scripture references and a link back to each source passage in the notes. | [VRS-373](tickets/vrs-373.md) |
| Intelligent service planning | Suggest an editable sequence of songs, readings and media before a service using the topic, available resources and permitted prior plans. | [VRS-374](tickets/vrs-374.md) |
| Musical intelligence | Estimate key, tempo, chord progressions, repeated sections and instrumental breaks from a permitted recording for review in the song editor. | [VRS-375](tickets/vrs-375.md) |
| Adaptive slide timing | Learn when an operator prefers a cue relative to sung or spoken words. Adjust suggestion timing only after opt-in. | [VRS-376](tickets/vrs-376.md) |
| Church-specific learning | Use approved corrections to suggest names, local expressions, recurring references and preferences for a church. Let a reviewer decide what becomes active. | [VRS-377](tickets/vrs-377.md) |
| Accessibility assistant | Flag low contrast, small projected text, excessive reading speed and caption accessibility problems on the intended output before presentation. | [VRS-378](tickets/vrs-378.md) |
| Media intelligence | Search the media library by what appears in images and video frames. Suggest backgrounds suited to the slide content and text layout. | [VRS-379](tickets/vrs-379.md) |
| Post-service publishing | Prepare chapters, summaries, devotionals, study guides, highlights and social posts from a completed service for editorial review. | [VRS-380](tickets/vrs-380.md) |
| Ministry continuity | Connect related sermons, recurring themes and earlier teachings over time. Surface questions that may still need follow-up across authorised archives. | [VRS-381](tickets/vrs-381.md) |

The first rehearsal can check a plan without opening devices. Production monitoring needs real signals during a run. Translation generates new language feeds, while multilingual recognition preserves the words spoken. Song recognition finds the song before the tracker can follow it. Evaluate each capability separately so a failure in one remains visible.

## Operator journey

| Moment | Already present | Backlog and gaps |
| --- | --- | --- |
| Prepare songs | Review structure, slide breaks, anomalies and themes (209–215). Import lyrics from media, compare references, captions, OCR or audio with the performance (337–339). | Semantic song discovery (073). Keep unavailable actions discoverable with a short explanation, model size and a route to enable them. Preserve the original and require review. |
| Find scripture | Manual lexical and semantic retrieval, explicit references, live citation and quotation matching, previous cards, translation choice, Preview and Agenda (127–132, 145–146, 216–217, 316–317). | Card timing and grouped alternatives are under review (354–359). Calibrate loose matches and ties (363). Test reference accuracy per language and translation. |
| Listen | Live capture, stabilization, context, optional display polish, streaming and pause-based modes, diagnostics (134–140, 228, 328–329, 343, 351–353). | Service recordings for calibration (331), custom vocabulary (346), sustained speech and actual startup readiness (355–356, 360). Multilingual routing exists despite 203–208 remaining open. Localized reference parsing, code-switch evaluation and cross-language retrieval still need separate acceptance. |
| Follow worship | Active song, alignment, recovery, operator re-anchor and gated automation (163–171, 313, 318, 320–321, 352). | Show the predicted next line next to the active slide, mark uncertain repeats and let the operator correct position in one action. Evaluate whole songs with reprises and long breaks. |
| Review and search | Service timeline, planned versus actual, topics, evidence-linked moments, draft notes, local hybrid archive search, speaker separation and assignment (218–227, 267–279). | Consented recognition (280–282), relationship graph and patterns (283–289), cited ministry assistant and Bible study (290–297), media search, clips and export (298–304). |
| Navigate | Indexed operator manual and editable help dictation (341). | Passage history, follow-along, contextual voice navigation and translation switching (347–348, 361). Predictive cross-content cues (305–312). A spoken instruction must never silently escalate the operator’s output authority. |

**Suggested placement.** Put preparation actions beside content. During a service, put the active listening indicator and stop action in reach even with Transcript closed. Keep recent speech, errors, language and input in Transcript. Open Suggestions from Transcript or Workspace to dock the same cards separately. Closing the panel restores the inline cards. Surface lyrics within the active song. Put full text, corrections, speakers and notes in Review. Keep Archive for cross-service questions. Preview, Add to Agenda and Go Live should retain their normal meanings and shortcuts everywhere.

**Current dependencies.** Transcription and service recording share an input and service timeline. Each has its own start and stop controls and retention preference. Hiding Transcript leaves capture running. Recording can keep the microphone open when transcription stops. Suggestions, lyric cues and audio timecode still need a separate review of pause behaviour. Refine transcript text is independent of speech mode. It can keep a local text model loaded during a service. Qwen editor tools depend on per-task approval in the structured-generation manifest. Keep the original transcript available for retrieval and cue evidence.

## Follow-up tickets

- [VRS-365](tickets/vrs-365.md) — Separate microphone consumers and make recording state explicit.
- [VRS-366](tickets/vrs-366.md) — Evaluate a small optional text model per task.
- [VRS-367](tickets/vrs-367.md) — Evaluate spoken directions across scripture and songs.
- [VRS-368](tickets/vrs-368.md) — Measure lyric alignment beyond speech recognition.
- [VRS-301](tickets/vrs-301.md) — Evaluate key moments for reviewed media clips.

## Experiments for rehearsal and review

- For VRS-347, VRS-348 and VRS-361, interpret speech against the active passage or song. Resolve direct references first. For varied instructions, test a small model choosing among legal next actions, including abstention. Compare “from the top” with a quoted instruction and “go on” with several plausible targets. Show an expiring suggestion and require operator confirmation.
- For VRS-352, compare transcript matching with phonetic alignment against known lyrics. Add operator position, section order, recurring audio patterns, tempo and chord changes one signal at a time. Measure correct cue time, false jumps and time to recover after a skip or repeat. A tracker can stay locked on the wrong slide.
- For VRS-224 and VRS-298 through VRS-304, compare timestamped operator marks, quotations, topic changes, audience response and speaker-relative energy. Include quiet moments and compare novelty only across archives the operator can access. Preserve context before and after each candidate. Require human review before clipping or publishing.

### Related evaluation work

- [VRS-309](tickets/vrs-309.md) — Explain uncertain cues with a short evidence excerpt and the competing match. Allow the system to abstain.
- [VRS-307](tickets/vrs-307.md) — With consent, keep reviewed operator corrections in a private evaluation set. Compare first correct cue time, wrong actions, recovery time, suggestion churn and CPU/RAM against the same replay. Keep user testing separate from scripted click counts.

## Hosted architecture for discussion

Build on the hosted platform requirements draft, VRS-150, 245–250, 258–266 and 330. Proposed first delivery is one application backend with explicit module boundaries, a separate real-time gateway, and independently scaled workers. Start with one region in the EU as a planning assumption. Confirm residency by customer.

```mermaid
flowchart TD
  Public[Marketing, docs and downloads] --> CDN[CDN and signed releases]
  Portal[Web account and organisation portal] --> API[Accounts, organisations, billing and entitlements]
  Desktop[Desktop with local presentation authority] --> API
  API --> DB[(Tenant-scoped relational data and audit)]
  API --> Packs[Rights checks and signed content manifests]
  Packs --> Objects[(Private versioned assets and archives)]
  Desktop <--> Sync[Offline change log and collaboration]
  Sync --> DB
  Desktop <-->|Session token, audio, transcript deltas and cues| Live[Realtime gateway]
  API -->|Issue scoped session| Live
  Live --> Inference[Speech, retrieval and lyric tracking workers]
  API --> Jobs[Durable queue]
  Jobs --> Batch[Authoring, indexing, speaker and review workers]
  Batch --> Objects
  Inference --> Rights[Rights-filtered retrieval]
  Batch --> Rights
  Rights --> DB
```

- **Remote only** must work on a clean installation with no inference weights. Make even bundled weights optional in a slim installer. Capture, timestamps, short reconnect buffer and presentation stay local. Run speech, embeddings, retrieval, generation, lyric alignment, OCR, speaker analysis and review remotely. Reuse local event schemas, sequence numbers and revision IDs. Drop stale results after reconnection. Indicate a gap if audio could not be recovered. Never silently upload from local mode or assume a fallback model is installed.
- **Operational boundaries** include short-lived scoped tokens, per-organisation consent, quotas, usage ledger, deletion and retention policies, signed billing webhooks, idempotent jobs and explicit audit records. Keep raw audio ephemeral unless archiving is enabled. Exclude private archives and licensed text from public search and shared caches. Authorize before retrieval, including vector search. The server may suggest, the active desktop owns presentation.
- **Sync** uses durable client outboxes, stable IDs, revision checks, tombstones and content hashes. Use real-time shared editing for drafts. Pin the running plan and assets until the operator explicitly applies revisions. Never merge collaborator cursor state or slide choices into Live.
- **First vertical slice** is sign-in, organisation selection, entitlement, remote-only audio to transcript and scripture suggestion, preview and manual take. Test network loss, consent withdrawal, duplicate messages, budget exhaustion and tenant separation. Then add background processing, distribution, sync and collaboration. Benchmark Deepgram and AWS on the same fixtures before choosing the hosted provider (330).

## Content licensing and procurement

A display licence, a content API subscription and permission to redistribute offline packages are different purchases. Treat each grant as specific to work, edition, language, territory and use. These are public price references in USD, not wholesale quotes.

| Route | Known cost and restrictions | Next step |
| --- | --- | --- |
| Direct public-domain and open texts | No royalty for eligible editions. Start with [WEB](https://ebible.org/be/FRT01.htm), [Yoruba](https://www.open.bible/bibles/yoruba-biblica-text-bible), [Hausa](https://downloads.open.bible/text/ha/haOSRK20/haOSRK20_PDF.pdf) and [Igbo](https://preview.open.bible/bibles/igbo-biblica-text-bible). | Check exact file, territory, trademark, attribution, share-alike and edition terms. Keep a source hash and notices. Review music, lyrics, arrangement and translations independently for [open hymns](https://openhymnal.org/OpenHymnalEaster2011.pdf). |
| [API.Bible commercial](https://care.api.bible/article/409-express-licensing-for-commercial-use) | [Pro starts at $29/month](https://care.api.bible/article/405-express-licensing-faqs), or $348/year before translation fees and overages. Prices depend on selected texts and unique monthly users. NIV excluded from commercial express licensing. | [Cache refresh required within 30 days](https://care.api.bible/article/401-caching-content). Obtain written terms for hosting full downloadable editions and vector indexing. Their AI rules distinguish matching user speech from supplying copyrighted text to LLMs. |
| Direct publisher | [Biblica](https://www.biblica.com/permissions/) requires a legal entity for full texts. Request NIV separately. Contact [Crossway](https://www.crossway.org/permissions/) for ESV. | Request wholesale terms. [ProPresenter charges $15 per computer per paid Bible](https://support.renewedvision.com/hc/en-us/articles/33122394289043-Bible-Translations-Available-for-ProPresenter), a retail comparator only. |
| Modern songs and hymnals | [SongSelect](https://ccli.com/us/w/songselect) supports church account integration. No verified public rate for a VersAI-hosted bulk catalogue. | Pursue authorised account linking and reporting, plus direct publisher agreements for church networks, LoveWorld repertoire and translated hymnals. Verify owners of lyrics, arrangements, chords and translations individually. |

### What VideoPsalm demonstrates

[VideoPsalm advertises over 3,000 translations](https://videopsalm.org/). Its [installation guide](https://myvideopsalm.weebly.com/how-to-get-bibles.html) describes an empty initial library, an in-app catalogue from which users import selected translations, and a separate route for external files. Its [published list](https://myvideopsalm.weebly.com/bibles.html) names NIV, ESV, NLT and WEB. The list quotes a smaller total than the homepage.

VideoPsalm [credits individual contributors](https://myvideopsalm.weebly.com/contributors.html) for Dutch and Portuguese translations. Its [terms of use (RTF)](https://videopsalm.weebly.com/uploads/7/5/8/9/7589672/license-en.rtf), linked from its [About page](https://myvideopsalm.weebly.com/about.html), describe encrypted local Bible storage, copyright notices on slides and copying one verse at a time. The terms discuss excerpt projection. They do not identify per-edition distribution agreements, supply partners or royalties. No conclusion about a publisher’s grant follows from the technical controls or from free user downloads.

Adopt the selective installation workflow. For every edition, verify the rights to serve a file, keep it offline, display it, search it and use it in models. [Biblica’s permissions](https://www.biblica.com/permissions/) restrict express licensing to qualifying noncommercial apps or websites without AI or ML features. Ask Biblica as a registered entity about NIV desktop packages and explicit AI rights, including local embeddings. Treat the [LTC projection licence described by VideoPsalm](https://videopsalm.weebly.com/droits-dauteur-et-licence-de-projection.html) as guidance on song lyrics.

**Quote request.** Ask each rights holder for 100, 1,000 and 10,000 active organisations, two devices per organisation, with separate monthly-user assumptions where needed. Request territory schedules for Ireland, UK, Nigeria, US and global delivery. Ask for setup cost, minimum guarantee, recoupability, royalties per device, user, organisation or download, annual renewals, transfers and audit obligations. Request separate grants for server storage, CDN delivery, offline retention and grace periods, display, streaming, backups, archives, search, embeddings, AI prompts, translation and exports. Ask for permitted notices, content updates and termination procedures. No publisher outreach or acquisition has occurred.

**Enforcement.** Store grants as versioned data. Authorise each operation, issue short-lived downloads and verify packages locally. Respect the agreed offline period and surface expiry before rehearsal. Keep content provenance, attribution and usage receipts. Where only display rights exist, search an authorised reference corpus and resolve the selected translation by reference without sending protected text to a model.
