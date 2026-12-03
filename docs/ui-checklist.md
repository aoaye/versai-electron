# VersAI UI Cleanup & Polish Checklist

Tracks all UI tickets across **Wave 1** (`UI-01`–`UI-11`), **Wave 2** (`UI-22` Foundation + `UI-12`–`UI-27`), and UI-facing `CLN` / `AI` / theme updates.

---

## Wave 1 — Core Layout, Typography & Initial Cleanup (`Complete / Merged`)

- [x] **UI-01** — Standardize Typography Scale, UI Component Primitives & Bundled Fonts (`docs/tickets/ui-cleanup/ui-01.md`)
- [x] **UI-02** — Polish Dockview Theme, Drop-Target Visuals & Collapsible Panel Stacks (`docs/tickets/ui-cleanup/ui-02.md`)
- [x] **UI-03** — Reposition Live Toasts Above WorkspaceFooter & Consolidate Interrupted-Service Prompts (`docs/tickets/ui-cleanup/ui-03.md`)
- [x] **UI-04** — Make Scripture Explorer Width-Responsive with Adaptive Columns & Abbreviated Books (`docs/tickets/ui-cleanup/ui-04.md`)
- [x] **UI-05** — Compact Song Library Chrome to Maximize Visible Song Rows (`docs/tickets/ui-cleanup/ui-05.md`)
- [x] **UI-06** — Make Output Preview & Live Monitors Responsive When Outputs Drawer Expands (`docs/tickets/ui-cleanup/ui-06.md`)
- [x] **UI-07** — Redesign Display Template Editor into Visual Tabs & Graphical Controls (`docs/tickets/ui-cleanup/ui-07.md`)
- [x] **UI-08** — Streamline Service Lifecycle Entrypoints, Production Preflight & Service Review (`docs/tickets/ui-cleanup/ui-08.md`)
- [x] **UI-09** — Simplify Service Archive Search, Filters & Maintenance Controls (`docs/tickets/ui-cleanup/ui-09.md`)
- [x] **UI-10** — Clean Up Settings Hub Duplication, Developer Jargon & Global Search Legibility (`docs/tickets/ui-cleanup/ui-10.md`)
- [x] **UI-11** — Default New Project Save Directory to User Documents/VersAI (`docs/tickets/ui-cleanup/ui-11.md`)

---

## Theme & Foundation (`Merged`)

- [x] **chore/semantic-color-tokens** — Adaptive Success (`#2e7d32`), Warning (`#f57f17`), and Danger (`#c62828`) tokens in `theme.css` & `tailwind.config.js`
- [x] **UI-22** — Standardize Plug-and-Play UI Component Suite & Variant System (`Button`, `SplitButton`, `Input`, `SearchInput`, `Select`, `Dropdown`, `Popover`, `SegmentedControl`, `ToolbarGroup`, `Banner`, `Badge`, `InfoTooltip`, `docs/ui-primitives.md`)

---

## Wave 2 — Hands-On Polish (`UI-12` – `UI-27`)

### Top Chrome, Menus & Footer
- [x] **UI-12** — Standardize TitleBar Chrome, Spacing & Hover States *(Merged)*
- [x] **UI-13** — Consolidate Top Toolbar Rows & Unify Contextual Pill Grammar *(Merged)*
- [x] **UI-14** — Unify Service Split Button, Recording Sub-Control & Warning Banner Contrast *(Merged)*
- [x] **UI-15** — Standardize Dropdown & Popover Chrome & Trim Layout Descriptions *(Merged)*
- [x] **UI-16** — Redesign Countdown Timer Popover & Polish Top Toolbar Pill Transitions, SplitButton & Hover Shapes *(Merged)*

### Workspace Panes, Media Browser & Editors
- [x] **UI-17** — Dockview Tab Weight, Collapsed Sliver Fix, Central Resize Guardrails & Output Drawer Polish *(Merged)*
- [x] **UI-18** — Normalize Library Tabs & Improve Bible Book 2-Column Breakpoint *(Merged)*
- [x] **UI-19** — Compress Media Browser Vertical Chrome & Move Channel Topology Behind Advanced Mode *(Merged)*
- [x] **UI-21** — Redesign Song Editor Layout & Collapsible Stage Chord Controls *(Merged)*
- [x] **UI-26** — Collapse Semantic Search Filter Controls & Fix Faint Text Contrast in Scripture Search and Suggestion Strip *(Merged)*

### Settings, Preflight & Live Chrome Indicators
- [x] **UI-20** — Settings Info Tooltips, Uniform Settings Row Alignment, Scannable Production Preflight & Unified Service Start / Recording Consent Prompt *(Merged)*
- [x] **UI-23** — Polish Appearance & Outputs Settings, Output Aspect Ratio & Move Stage Messages to Live Workspace *(Merged)*
- [x] **UI-24** — Redesign Live Audio & AI Settings Page & Add Persistent Mic-Active Indicator *(Merged)*
- [ ] **UI-25** — Humanize Local Control & Automation Settings & Polish Shortcuts Header *(In review — `ui-25`)*
- [ ] **UI-27** — Polish Media Browser Chrome, Settings Layout & Copy, and Freeze Output Indicators (`docs/tickets/ui-cleanup/ui-27.md`)

---

## Related Cross-Cutting UI-Affecting Tickets

- [x] **CLN-16** — Fix Live/Preview Media Playback Sync & Single-Owner Audio Routing *(Merged)*
- [x] **CLN-17** — Fail-Fast FFmpeg Missing-Binary Guard (`ENOENT`) *(Merged)*
- [x] **CLN-18** — Unify Slide & Scripture Navigation Engine *(Merged)*
- [x] **CLN-19** — Unify Agenda & Media Browser File Ingestion *(Merged)*
- [x] **CLN-20** — Unify Service Session & Audio Recording Lifecycle *(Merged — Unblocked `UI-14`, `UI-20`)*
- [ ] **AI-09** — Redesign Service Review Overview, Hierarchy & Grouped Facts/Claims *(Blocked by: `UI-19`)*
- [ ] **AI-10** — Simplify Service Review Speakers Tab & Gate Diarization Editing Under Advanced Mode *(Blocked by: `UI-19`)*
- [ ] **AI-11** — Humanize Service Archive & Compact Live Diagnostics *(Blocked by: `UI-19`)*
- [x] **AI-17** — Consolidate Live, Lyric & Timecode Diagnostics into Attachable Diagnostics Workspace Panel *(Merged)*
