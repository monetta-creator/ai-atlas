-- 0093_cost_log_run_indexes.sql: the scan, tooling and intel consoles list
-- their last runs with each run's model spend, looked up in ai_cost_log by the
-- run id kept in metadata (metadata.scan_run and friends; pipeline_run_id is
-- FK'd to pipeline_runs, so these engines cannot use it). With no index each
-- run read the whole log: /scan spent 3.7 seconds on it (2026-12-20, 137k
-- rows). One small partial index per key, holding only the rows that carry it.
create index if not exists ai_cost_log_scan_run_idx
  on ai_cost_log ((metadata->>'scan_run')) where (metadata->>'scan_run') is not null;
create index if not exists ai_cost_log_tooling_run_idx
  on ai_cost_log ((metadata->>'tooling_run')) where (metadata->>'tooling_run') is not null;
create index if not exists ai_cost_log_intel_run_idx
  on ai_cost_log ((metadata->>'intel_run')) where (metadata->>'intel_run') is not null;
