# Maintaining the operator manual

Edit `topics.json` through the product review process. Check each label, navigation path, and effect on Preview, Agenda, and Live against the desktop version being shipped. Bump the edition when changing published guidance. Run `node scripts/build-operator-manual.mjs` and commit the standalone page with its source. Verify synchronization with `node scripts/build-operator-manual.mjs --check`.

In-app search reads the bundled topic catalog. Navigation accepts only the actions in `operatorManual.ts`. Adding a workflow that navigates requires a reviewed action mapping and a test. Keep source code, service transcripts, user libraries and credentials outside the help catalog.

[Task-based usability audit and human trial protocol](usability-audit.md)

[First impressions and workspace design](design-review.md) · [Desktop operator workflow audit](workspace-audit.md)

To distribute the manual separately, copy `index.html`. It includes the instructions and search and opens directly from disk. Packaged desktop releases also include a copy under the resources directory as `operator-manual.html`.
