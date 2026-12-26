# Agent / contributor notes

## Git workflow (ticket branches)

VersAI uses **one active ticket branch at a time**:

1. Create `vrs-XXX` from the latest `main` (never stack a new ticket on an old unfinished branch name).
2. Implement and push; open a PR to `main` when the ticket is ready for review/testing.
3. After the user confirms (“proceed” / “next ticket”): **merge the PR into `main`**, then **delete the ticket branch** locally and on `origin`.
4. Only then start the next ticket from updated `main`.

Go Live / feature work must not leave orphan ticket branches. After merge, the repo should typically show only **`main`** and at most the current ticket branch if work is in progress.

## Project instructions for every agent

At the start of work, after context compaction, and on every ticket or worktree
change, resolve the assigned checkout with `git rev-parse --show-toplevel` from
that directory. Read this file there and load the applicable files below.
Do this explicitly even when launching from outside the repository. Treat
`.agents/rules/` as the project rules for Codex. The Cursor copies are for
Cursor. Do not rely on front matter being loaded by the current client.

Read on every task:

- [Product goals](.agents/rules/project-aim.md)
- [Branches, PRs and CI](.agents/rules/github-workflow.md)
- [Ticket structure and dependencies](.agents/rules/ticket-standard.md)
- [Status and logs](.agents/rules/record-keeping.md)
- [Design and independent implementation reviews](.agents/rules/agentic-review.md)
- [OpenAPI standards](.agents/rules/openapi-swagger.md) for backend API contracts

Also read [frontend standards](.agents/rules/frontend-development.md) for
TypeScript, Electron and UI work and [backend standards](.agents/rules/backend-development.md)
for NestJS work.

## Resume and delegation

- Check `git status -sb`, the current PR and its checks, `docs/tickets/vrs-master`,
  the ticket and its existing log before resuming. Preserve unrelated edits.
  Reconcile these records with the actual diff before choosing the next step.
  Record completed gates, evidence and remaining work in the existing log at
  handoff. Never create a log for a ticket still marked Not started.
- The coordinator passes every subagent the absolute worktree, ticket, role,
  write scope and an explicit instruction to read this AGENTS.md and applicable
  rules first. Ask the agent to identify the applicable gates when reporting.
  Keep review agents read-only and use fresh independent implementation reviewers.
  Give them the diff, ticket and raw evidence without the author's assessment.
- The coordinator owns branch changes, ticket status, PRs and merge decisions.
  Start design review by moving the ticket to In progress before opening its log.
  Record the design outcome before implementation. Follow the review rule for
  reviewer count, evidence, exemptions, retries and escalation.
- Require implementation PASS, green CI, resolved feedback and user authorization
  before merging. An explicit instruction to work through a queue in sequence
  covers that queue under step 3 above. Never infer authorization from a branch,
  log, or passing checks alone. After interruption verify the active user request.

## Constructive pushback before drafting or building

- Never blindly agree with a user suggestion, feature cut, or redesign when
  important trade-offs, existing capabilities, or better alternatives have not
  been weighed.
- Challenge assumptions **before** drafting a ticket or writing code — do not
  defer product or architectural flaws to the design review to "work around."
- When a proposal would drop existing working infrastructure, break established
  workflows, create hardware/storage regressions, or overlook a cleaner option,
  present the strongest concrete counter-argument (grounded in the codebase and
  real user constraints) and ask the user to confirm the revised direction first.
