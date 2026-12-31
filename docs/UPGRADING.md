# Upgrading ThreadCells

## Windows updates

Finish active tasks and use **Stop ThreadCells** in Start. Back up the state folder and your projects, then verify the new installer and run it in the original folder. Open ThreadCells and check History and provider connections. If you need to roll back, restore the matching backup with the previous build. The steps below cover Linux.

## Linux

An upgrade is a controlled candidate promotion with a verified rollback, not an in-place overwrite of whatever files happen to be running.

For a [Quick setup](../QUICK_SETUP.md) installation, stop the server after the checks below. Keep the old checkout for rollback and use a new clone at the reviewed commit. Run `python3 scripts/quickstart.py` with the same account and state directory. Never run both versions against the same database. The staging and promotion commands below apply to managed hosts only.

## Before the upgrade

- Read the release notes and [Limitations](LIMITATIONS.md).
- Confirm current health and active/rollback build identities.
- Let critical provider/heavy operations reach a safe boundary.
- Inspect open workflows and delivered results.
- Create a consistent backup and run database integrity checks.
- Preserve the current candidate as rollback.

## Build and verify

From the intended source commit:

```bash
output="$PWD/threadcells-candidate/$(git rev-parse HEAD)"
python3 scripts/build_local_candidate.py --fetch --output "$output"
candidate=$(find "$output" -maxdepth 1 -type d -name 'threadcells-*-local' -print -quit)
python3 scripts/verify_local_candidate.py --candidate "$candidate"
```

Do not promote if the candidate identity differs from the reviewed commit or if docs/Web/build checks fail.

## Stage and promote

Use the canonical local deployment tooling to stage the candidate without changing the active pointer. Verify the staged files, then promote atomically and restart only ThreadCells services that consume the release.

Expected result: Settings → About, the Docs footer, and release metadata identify the same candidate revision.

## Post-upgrade checks

1. `curl -fsS http://127.0.0.1:9889/health`
2. Open Home and inspect capacity/disk status.
3. Open existing Agents/Flows and confirm durable relationships remain.
4. Compare provider readiness in Settings and Spawn.
5. Confirm operator authorization is configured and protected mutations remain locked until unlock.
6. Open Statistics and confirm a refresh/restart does not duplicate usage.
7. Open Docs routes and verify the packaged build identity.
8. Check terminal streaming/reconnect.
9. Verify the PWA manifest and service worker do not cache dynamic requests.
10. Open Settings → Telegram and confirm its safe configuration state; if native credentials were already configured, run the explicit connection and test-message checks.
11. For an open agent that crosses the promotion, confirm any control-connection reinitialization completes once and its same durable workflow continues without an owner wake or duplicate child/effect.

## Historical repairs

An upgrade may include a bounded data repair. Run it only when source evidence is deterministic, keep it idempotent, and record before/after counts. Missing provider telemetry must remain missing; never invent historical usage.

## Rollback

If acceptance fails materially:

1. preserve the failed candidate and relevant safe logs;
2. switch the canonical active pointer to the verified rollback candidate;
3. restart only required services;
4. verify the rollback build and core surfaces;
5. restore the pre-upgrade database only if schema/data compatibility requires it.

Do not use destructive Git reset or delete newer runtime evidence to simulate rollback.

An explicitly confirmed Full Cleanup is the exception to normal local-release retention: it removes all proven inactive releases, including the rollback selected during deployment, and leaves only the active immutable release. Do not run it during upgrade acceptance or while any agent is executing. After a successful Full Cleanup, restore rollback availability only by staging another verified immutable release; never reconstruct it from an unverified directory.

See [Local deployment](DEPLOYMENT.md) and [Backup and restore](BACKUP_AND_RESTORE.md).
