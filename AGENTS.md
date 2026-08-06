# Agent / contributor notes

## Git workflow (ticket branches)

VersAI uses **one active ticket branch at a time**:

1. Create `vrs-XXX` from the latest `main` (never stack a new ticket on an old unfinished branch name).
2. Implement and push; open a PR to `main` when the ticket is ready for review/testing.
3. After the user confirms (“proceed” / “next ticket”): **merge the PR into `main`**, then **delete the ticket branch** locally and on `origin`.
4. Only then start the next ticket from updated `main`.

Go Live / feature work must not leave orphan ticket branches. After merge, the repo should typically show only **`main`** and at most the current ticket branch if work is in progress.
