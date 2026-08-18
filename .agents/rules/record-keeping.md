---
trigger: always_on
---

# Ticket Record Keeping

## Changelog Rules

- A `Not started` ticket must not have a file in `docs/tickets/logs`. Do not create placeholder or pending
  design-review logs while scoping the backlog.
- When design review begins, first move the ticket to `In progress`, then create
  `docs/tickets/logs/vrs-XXX-log.md` and write the `## Design Review` section.
- Keep the log while the ticket is `In progress`, `In review`, or `Complete`; its presence is the at-a-glance
  signal that work has started.
- After every ticket is completed, append a summary describing what was done.
- The summary should read like the temporary walkthrough docs produced for each completed instruction.
- Include any issues encountered and how they were resolved.
- The log file is **opened at the design review after the status transition**, not at ticket creation or
  completion: the review gate in
  `agentic-review.md` writes `## Design Review` into it before implementation starts, and appends a
  verdict for each implementation review iteration.
- The completion summary is therefore the **final section** of an existing log file rather than a new
  file, and must reflect the plan as implemented, including where it diverged from the ticket.
