-- The guarded TypeScript finalizer rebuilds bible_verses only after canonical
-- coverage preflight succeeds. Drizzle records this no-op migration in its journal.
SELECT 1;
