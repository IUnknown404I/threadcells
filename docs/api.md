# ThreadCells HTTP API

The default base URL is `http://127.0.0.1:9889`. The ordinary API has no general user-authentication boundary in this preview, so keep it on loopback. Interactive OpenAPI documentation is served at `/api/docs`; `/docs` is the packaged product-documentation reader.

## Compatibility resources

- `GET /health` reports runtime health.
- `GET /agents/providers` projects installed adapter preflight and capability data into the legacy provider list.
- `GET /agents/profiles` projects the canonical profile registry into the legacy discovery shape used by Create Session.
- `/projects`, `/sessions`, `/terminals`, `/flows`, and `/delegation-results` retain the existing lifecycle APIs.
- `GET /settings/orchestration-capacity` returns persisted limits, live use, availability, certainty, and draining for resident supervisors/owners, provider executions, delegated Work contexts, and heavy executions.
- `PUT /settings/orchestration-capacity` validates exact integer/non-boolean ranges and accepts an optional `disk_policy` with `mode` (`used_percent` or `free_gib`), `warning`, `danger` and `critical`.

OpenAPI is the authoritative request/response reference for these compatibility routes.

### Usage statistics

`GET /usage/statistics` refreshes bounded durable provider telemetry before returning its latest stored projection. It includes `global`, `terminals`, `sessions`, `projects`, `providers`, and `profiles`. Every aggregate reports the observation count plus nullable `input_tokens`, `cached_input_tokens`, `cache_write_input_tokens`, `output_tokens`, `reasoning_output_tokens`, and `total_tokens`. The cache-write field is retained as an optional compatibility field, but no current adapter declares it as a meaningful supported metric and the default UI omits it. A null metric means the provider did not report it; consumers must not interpret null as zero. The response is provider telemetry, not a billing statement.

## Versioned control-plane API

### Providers

- `GET /api/v1/providers`
- `POST /api/v1/providers/validate`
- `POST /api/v1/providers/import` (local access)
- `GET /api/v1/providers/{config_id}/export`
- `POST /api/v1/providers/{config_id}/preflight`
- `GET /api/v1/providers/ai-prompt`

Validation/import bodies use `{"document": {...}}`; imports may also include `duplicate_builtin`. Failures use JSON-pointer issues with `pointer`, `code`, and `message`. Exports are declarative and secret-free.

### Profiles

- `GET /api/v1/profiles?include_disabled=false`
- `POST /api/v1/profiles/validate`
- `POST /api/v1/profiles/import` (local access)
- `GET /api/v1/profiles/{profile_id}`
- `GET /api/v1/profiles/{profile_id}/export`
- `GET /api/v1/profiles/{profile_id}/preview`
- `PATCH /api/v1/profiles/{profile_id}` to enable/disable a custom or referenced profile
- `GET /api/v1/profiles/ai-prompt`

Built-ins are immutable. `duplicate_builtin` creates a custom ID rather than shadowing the built-in. Preview returns the resolved immutable launch inputs without starting a provider.

### Housekeeping

`GET /api/v1/housekeeping/storage` returns volume totals and logical file sizes by category under the application data directory. Check `partial` before displaying totals. The scan stops at 250,000 entries.

Windows exposes only the `frequent` maintenance mode. Its policy covers `logs`, `ephemeral` and `worktrees`. Scheduling uses `enabled` (on/off) and `frequent` (default 6h). When `desktop_confirmation` is true, the local desktop asks for native consent for settings changes and manual deletion. Full Cleanup is Linux-only.

`GET /api/v1/housekeeping/history` returns a bounded cursor page (`limit` 1–20 and optional `before_id`) of persisted non-preview runs. It performs no total count or unbounded scan.

`POST /api/v1/workflow-effects/{effect_id}/retire-indeterminate` requires local access and an exact workflow, turn, root-terminal, effect-kind scope plus explicit confirmation. It records `unknown_preserved` and stops future execution without replaying the effect.

- `GET /api/v1/housekeeping` returns class policy and effective schedules.
- `PUT /api/v1/housekeeping` validates and persists an audited configuration (local access).
- `GET /api/v1/housekeeping/plan?mode=frequent` returns an immutable dry-run plan.
- `POST /api/v1/housekeeping/run` requires the inspected dry-run `expected_plan_id`, rebuilds the plan under the housekeeping lock, and fails closed if the candidate set changed before execution (local access).
- `GET /api/v1/housekeeping/full-cleanup/plan` returns the protected Full Cleanup preview plus a server-generated operation ID.
- `POST /api/v1/housekeeping/full-cleanup/run` admits that exact operation/plan once; its progress and terminal report remain durable after browser or service disconnects (local access).
- `GET /api/v1/housekeeping/full-cleanup/operations/latest` and `GET /api/v1/housekeeping/full-cleanup/operations/{operation_id}` return bounded, non-secret operation state for reconnecting clients.
- `GET /api/v1/telegram` returns installation-global enabled/destination and safe token/configuration states, never the bot token.
- `PUT /api/v1/telegram` replaces non-secret settings and optionally the write-only bot token (local access).
- `POST /api/v1/telegram/check` validates the configured bot credential without sending a message (local access).
- `POST /api/v1/telegram/test` explicitly sends one test message to the configured destination (local access).
- `GET /api/v1/housekeeping/report` returns the latest atomic status/report.

The equivalent CLI flow is `cao-housekeeping --dry-run --json` followed by `cao-housekeeping --plan-id <plan_id>`. The explicit `--scheduled` path is reserved for installed timers and builds its due plan inside the same locked operation.

### Public artifacts

- `GET /schemas/v1` lists packaged schemas.
- `GET /schemas/v1/{name}` returns `profile`, `provider-config`, `adapter-manifest`, or `capabilities`.
- `GET /examples/v1/{name}` returns safe profile/provider examples.

## Local access

Use a trusted local account. Changes require no operator password. Protected local CLI requests send `X-ThreadCells-Client: cli` without a browser Origin. This header identifies a client, it does not authenticate users. Any process on the host can act as the user. Keep the service on loopback. Browser writes require the same origin. For a private authenticated HTTPS reverse proxy, list exact HTTPS origins using `THREADCELLS_TRUSTED_PROXY_ORIGINS` and preserve the local upstream Host. Never expose this service to a shared or public network without external access control.

## Model connections

`POST /api/v1/provider-connections/models` checks and saves a named connection. Supply `name`, `vendor`, `model` and a write-only `api_key` for cloud providers. Local connections also need a loopback `endpoint` and may omit the key. The check requires a tool call. Launch with provider `model_api` and the returned ID as the model. `DELETE /api/v1/provider-connections/models/{id}` removes a saved connection.

## CLI parity

The `threadcells` command (with compatible `cao` aliases) provides:

```text
threadcells profiles list|validate|import|export|example|schema
threadcells providers list|validate|import|export|example|schema
```

Imports call the same services as the UI/API. The CLI reads only explicit `.json` documents, and emits redacted JSON.
