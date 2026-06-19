---
description: GitHub workflow, branch, pull request, and CI/CD rules for VersAI ticket work.
---

# GitHub Workflow and CI/CD

## Branching and Ticket Flow

- Create a dedicated branch for each ticket, using a clear ticket-based name.
- Keep work scoped to the ticket and commit only related changes on that branch.
- After a ticket is resolved, push the branch to GitHub before marking the ticket complete.
- Use descriptive commit messages that reference the ticket and summarize the intent.
- Rebase or merge the latest main branch regularly to avoid stale branches.

## Pull Request Process

- Open a pull request for every completed ticket branch.
- Summarize the ticket scope, implementation details, and testing performed.
- Link the PR to the ticket or issue when available.
- Do not merge until CI checks pass and any review feedback is addressed.
- Use PR reviews to catch regressions, clarity issues, and architecture inconsistencies.

## CI/CD Standards

- Ensure automated checks run on every push and PR.
- Include unit tests, linting, type checks, and build validation in CI.
- Treat CI failures as blocking; fix the issue before merging.
- Keep CI configuration and scripts up to date with the project stack.
- Prefer automated deployment pipelines for production or release builds.

## Release and Deployment

- Use CI/CD pipelines to build, test, and package releases consistently.
- Document any manual deployment or environment setup steps needed.
- Tag or annotate release commits when shipping production-ready versions.
- Monitor deployments and be ready to rollback or patch if issues arise.
