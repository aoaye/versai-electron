---
trigger: always_on
---

# Ticket Record Keeping

## Changelog Rules

- After every ticket is completed, create a summary in `docs/tickets/logs` describing what was done.
- The summary should read like the temporary walkthrough docs produced for each completed instruction.
- Include any issues encountered and how they were resolved.
- The log file is **opened at the design review**, not at completion: the review gate in
  `agentic-review.md` writes `## Design Review` into it before implementation starts, and appends a
  verdict for each implementation review iteration.
- The completion summary is therefore the **final section** of an existing log file rather than a new
  file, and must reflect the plan as implemented, including where it diverged from the ticket.
