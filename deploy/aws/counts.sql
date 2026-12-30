-- Run in psql on both sides of a paused migration. Outputs counts only.
SELECT format('SELECT %L AS relation, count(*) AS rows FROM %I.%I',
              schemaname || '.' || tablename, schemaname, tablename)
FROM pg_tables
WHERE schemaname='public' OR schemaname ~ '^jr_[a-z][a-z0-9_]*$'
ORDER BY schemaname COLLATE "C", tablename COLLATE "C"
\gexec
