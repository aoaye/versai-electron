# VRS-441

## Design Review

Independent review traced native saves, Save and close, conversion and the unused store writer. Use one validated compare-and-update operation returning the persisted row. SQLite stores seconds. Advance the revision on each content write even in the same second, preserve it for favorite changes, and reject missing or stale baselines. Remove synthetic revisions and the redundant store writer. Cover real SQLite, editor conflict retention and repeated desktop saves. Two fresh reviews including IPC security, local gates and green CI are required.
