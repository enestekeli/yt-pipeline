# Engine phases 0–6 — release checklist
The development branch contains runtime checkpoints/watchdogs, MCP durable delivery, Whisper reuse and binary audio transfer, ready-job scheduling, shared admission and conservative storage management. No model-quality change is intended.

## Release gate
- Review latest GitHub Actions status on PR #4. Do not treat a pushed commit as a passing run.
- Deploy only during an idle window. Preserve original channel data, .mcp journal and Python worker setup. Pull the intended production checkout; development worktree pulls alone do not update the production helper or extension. Restart helper/reload extension only once active work is finished. Existing Python script allowlist is checkout-specific.
- Keep the already installed external Desktop/tts watchdog. It is not in this Git repo.
- Observe normal production on the same machine. Use existing YTP_BASELINE=1 logs and the new engine release marker. Save a separate pre-upgrade log cohort or specify nonoverlapping ISO time windows. Old untagged logs may contain intermediate phases; do not mix these with phase 0.
- Compare: node tools/engine-benchmark.cjs OLD_LOG_DIR NEW_LOG_DIR . Optional --old-to ISO --new-from ISO --port 8765 --json. Only tagged final helper sessions enter the new cohort. RTF measures seconds of work per second of audio. Report sample sizes and matched workloads; no percentage claim on fewer than three observations. Alignment match is not listening quality.
- A 100-command synthetic journal stress scenario runs in CI and uses no real credits, provider calls or production files. It is NOT a 24-hour real multi-channel stress result.
- Actual release validation: observe normal complete videos across channels, check audio/subtitles/export and compare wall time; if practical, run a controlled restart only on a disposable job in an idle window. No forced failure of ongoing paid production.
- Rollback: stop the updated helper/extension in an idle window and return to the saved production version if needed. Preserve journal and outbox; do not replay uncertain paid operations. Old code ignores newer durable state and may have older cleanup behavior, so reconcile pending commands first.
