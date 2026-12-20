---
trigger: always_on
---

# Agentic Review Gate

Every ticket passes through two mandatory automated reviews: a **design review**
before implementation begins, and an **implementation review** before the PR is
opened. A ticket is not done until the implementation review returns PASS.

## 1. Design review (before writing code)

Run a review agent against the ticket scope and the files it will touch. It must produce:

- The blast radius: every file/module the change will touch, and every existing
  caller of the interfaces being changed.
- Duplication check: does this logic already exist elsewhere? If the change would
  create a second copy of existing behaviour, the ticket must extract a shared
  interface instead.
- Interface proposal: the types, hooks, or modules to add or change, named explicitly.
- Edge cases and failure modes the ticket must handle.
- The test plan: what will be unit tested, component tested, and e2e tested.

When the review starts, change the ticket status from `Not started` to `In progress`, then create
`docs/tickets/logs/vrs-XXX-log.md` and record the outcome under `## Design Review` before implementation
starts. Never create a pending review log for a `Not started` ticket. If the review says the ticket is too
large or entangled, split the ticket before writing code.

## 2. Implementation review (before the PR)

Run a review agent against the full branch diff (`main...HEAD`, including
uncommitted work). It reviews seven dimensions and returns a verdict per dimension:

| Dimension    | What it checks                                                                                                                                                                                                                                                                                                                                           |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | Does this implementation consider the user experience? Are the front-end workflows seamless and intuitive from the user's perspective? Does it align with conventions in this product category? If a feature is completely novel is this the best way to introduce users to it?                                                                          |
| Correctness  | Does it do what the ticket says? Are the acceptance criteria met and verified, not assumed?                                                                                                                                                                                                                                                              |
| Edge cases   | Empty, missing, malformed, and boundary inputs. Missing files, absent translations, zero slides, disconnected displays, live-service interruption. Does the implementation behave predictably and desirably against every kind of user input? Are all possible states mapped and accounted for?                                                          |
| Performance  | No work added to the live/render path. No unbounded caches, leaked listeners, or per-frame allocation. Long lists stay virtualized. Is this solution optimal in terms of time and memory complexity?                                                                                                                                                     |
| Testing      | New behaviour has tests that import production modules. No copied snippets. Failure paths tested, not just happy paths.                                                                                                                                                                                                                                  |
| Architecture | Single responsibility, composition over prop chains, logic in hooks/services not JSX, shared types in `src/shared`. Privileged work stays in main. Does this implementation follow programming best practice?                                                                                                                                            |
| Consistency  | Uses existing primitives, stores, and utilities instead of new one-offs. Matches surrounding naming and idiom. Does not add a second way to do an existing thing. Should we be modifying an existing class or introducing an interface instead of creating a new independent component? Are we future-proof while still being cautious of YAGNI changes? |

Verdicts: **PASS**, **CHANGES_REQUIRED**, or **BLOCKED**.

## 3. The loop

`CHANGES_REQUIRED` sends the ticket back to implementation. Fix, then re-run the
full implementation review — not just the failed dimension, since fixes introduce
new risk. Repeat until PASS, **capped at 3 passes**. Record every iteration in
the ticket log with the verdict and what changed.

If errors or `CHANGES_REQUIRED` verdicts remain after **pass 3**, **break the
cycle and report to the user** with the remaining issues, what was tried in each
pass, and concrete options so the user can review before continuing. Do not start
a 4th fix/review pass without explicit user approval.

`BLOCKED` means the ticket cannot be completed as scoped. Escalate to the user
with the reason and options rather than working around it.

## 4. Evidence requirements

A review may not report PASS on assertion alone. Every claim must cite evidence:

- Quality gates: actual `npm run typecheck`, `npm run lint`, and `npm test` output.
- Correctness: the file and line implementing each acceptance criterion.
- Testing: the test names covering each new behaviour.

Reviews that cannot verify a claim must report it as unverified rather than
assuming it passes. "Looks correct" is not a verdict.

## 5. Verify the claim, not the description

The review checks that the shipped behaviour matches what the ticket, the log, and
the code comments say it does. A feature that is named after a capability it does
not have is a failure, not a pass — a component called `SplitPane` that cannot be
dragged, a "resizable" layout that only collapses, an option that is selectable in
settings but unhandled in the renderer.

Where the diff adds a user-facing capability, the review must identify the code
path that delivers it end to end. Where it cannot, the dimension is
`CHANGES_REQUIRED`, even if every test passes.

## 6. Reviewer independence

The implementation review runs in a **fresh agent instance** that did not write the
code. Its inputs are the ticket, the diff, and the codebase — not the implementer's
reasoning, summary, or self-assessment. An implementer reviewing its own work
inherits its own blind spots and tends to confirm intent rather than behaviour.

Available reviewers, in order of preference for the implementation review:

- `bugbot` — defect-first review of the branch diff.
- `security-review` — required when the diff touches IPC surface, the preload
  bridge, filesystem paths, SQL, or the `local-file://` protocol.
- A `generalPurpose` agent briefed with this rule — for the dimensions above that
  the specialised reviewers do not cover, notably UX and Consistency.

Run at least two independent reviewers for tickets that change shared interfaces,
output rendering, or the live presentation path.

## 7. Scope

Applies to every `vrs-XXX` ticket. Trivial changes (docs-only, comment fixes,
dependency version bumps with no code change) may skip the design review but
still require the implementation review.

Pure refactors carry an extra criterion: behaviour must be **provably unchanged**.
The review must confirm that tests covering the affected paths existed before the
change and still pass unmodified. If no such tests existed, writing them is part
of the ticket, not a follow-up.

Reviews are advisory to the user, never a substitute for user confirmation before
merge. The existing branch/PR/merge/delete workflow in `AGENTS.md` is unchanged.
