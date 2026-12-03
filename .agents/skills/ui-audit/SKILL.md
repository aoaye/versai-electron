---
name: ui-audit
description: Run a systematic UI/UX audit across VersAI's Electron interface using the Playwright UI tour script, inspect captured screenshots and components, and generate scoped UI cleanup tickets.
---

# VersAI UI/UX Audit Skill

Use this skill when the user wants to audit VersAI's interface, identify disjointed flows or visual/UX friction, and turn findings into actionable UI cleanup tickets.

## Workflow

### 1. Capture the Current UI State
1. Ensure the Electron app is built:
   ```powershell
   npm run build
   ```
2. Run the Playwright UI tour script:
   ```powershell
   node scripts/ui-tour.mjs
   ```
3. Read `artifacts/ui-tour/manifest.json` to see which stages were captured, which were skipped, and whether any `consoleErrors` or `pageErrors` occurred.

### 2. Inspect Screenshots & Code
For each captured screenshot in `artifacts/ui-tour/*.png`:
1. Open the screenshot with `read_file` to visually inspect it.
2. Evaluate against VersAI's UI/UX standards (`.agents/rules/project-aim.md`):
   - **Hierarchy & Clarity:** Is the primary action obvious? Are labels and typography clear?
   - **Consistency:** Do spacing, buttons, dialogs, and panels match `shadcn/ui` and surrounding views?
   - **Flow & Friction:** Are there unnecessary clicks, disjointed transitions, or hidden controls?
   - **States:** Are empty, loading, and error states handled gracefully?
   - **Console/Runtime:** Were any `consoleErrors` or `pageErrors` logged during the tour?
3. Cross-reference any visual issue with its source component in `src/renderer/` to confirm the root cause.

### 3. Produce UI Cleanup Tickets
1. Group findings by **one concern per ticket** (following `.agents/rules/ticket-standard.md`).
2. Present a concise summary table of findings to the user first:
   - Stage / Screen
   - Issue & UX impact
   - Proposed ticket title
3. Once confirmed, create the tickets in `docs/tickets/ui-cleanup/ui-XX.md` (following the format in `docs/tickets/cleanup/`) and keep each ticket scoped to one UI/UX concern.
