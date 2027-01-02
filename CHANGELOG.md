# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.3-beta](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.3-beta) - 2027-01-02

### Changed

- Choose a project folder with the Windows folder picker or enter the path manually.
- Choose a model and reasoning level when creating a flow. The available levels depend on the provider and model. Existing flows keep their original provider routing.
- Flows check the registered project before launch. For Git projects, commit or stash local changes first. A moved or removed project stops the launch.
- See live terminals and agents awaiting recovery separately in the Windows menu. Stopping or restarting closes terminals. Cancel to let work finish. Interrupted tasks do not resume automatically.
- Try Google Antigravity CLI (preview). Install agy, sign in and check the connection to load account models. Actions that need manual permission are declined. See the provider guide for limitations.
- Start a session or open provider settings directly from empty Statistics.

## [1.2.2-beta](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.2-beta) - 2027-01-02

### Added

- Follow the first task on Home, try an example prompt or download the one-page guide in [English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-en.pdf) or [Russian](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-ru.pdf).
- Connect cloud models or local servers through Model API. ThreadCells checks tool calling before saving a connection.
- Create a profile from a role, add instructions and save a provider, model and supported reasoning level. Use the UX/UI designer for a design review or interface implementation.
- Choose disk thresholds by percentage used or GiB free. Open application files, data and logs from Windows desktop settings.

### Changed

- The model picker uses local CLI configuration, cached models and supported aliases. A model's availability depends on the account.
- Projects have their own Settings tab. The designer keeps the `frontend` ID, and existing runs keep their original profile revision.
- Settings no longer require a separate operator password. Keep ThreadCells on loopback and use an SSH tunnel for remote access. Windows still asks for confirmation before sensitive actions.

## [1.2.1-beta] - 2027-01-01

### Windows and workspace

- Open the Windows workspace in its own WebView2 window. Keep agents running in the tray, restart the local server or quit from one menu.
- Check **Settings → About** for a newer release. Follow the GitHub link to download it when ready.
- Search providers, find connected tools first and choose different models for development and review. Start with the simplified built-in profiles.
- Scan compact agent rows, check blocked tasks in Queue and open History for the saved result. Review disk usage in Maintenance on Windows or Linux.
- Run **Uninstall.exe** in the installation folder. By default it keeps your data. Select and confirm deletion to erase local history, settings and managed worktrees, including unsaved changes. External projects and separate backups remain.

## [1.1.0-beta] - 2026-12-31

### Added

- A native Windows x64 preview with a per-user installer, seven installer languages, Start menu shortcuts and ConPTY terminals.
- One connection panel for Codex, Claude Code, DeepSeek Harness and the built-in DeepSeek API client.
- Separate provider and model choices for the supervisor, developer and reviewer. History retains the selected model for each run.
- Direct Windows and Linux downloads, checksum links and a machine-readable download index for automation.

### Changed

- Claude Code uses interactive trust and approval prompts. Its user configuration stays under the account owner's control.
- DeepSeek agents use workspace tools and role-specific handoffs. Only authorized writers can edit files.
- CI exercises a mixed-provider review with the actual Harness SDK and local model responses on Windows and Linux.

### Fixed

- Reopening a Windows terminal no longer submits old display queries to the active prompt.
- Workspace and process checks on Windows preserve session ownership across shutdown and restart.
- Updated WebSocket, YAML, MCP and archive dependencies in the relevant lockfiles.

## [1.0.0-beta] - 2026-12-30

### Changed

- Make `mypy` mandatory in Code Quality and the provider workflows. Check unannotated function bodies and remove module-specific error suppressions.
- Describe database columns with SQLAlchemy mapped types and explicit nullability, preserving the SQLite schema.
- Publish beta distribution bundles under `latest-beta` while retaining the alpha channel.

### Fixed

- Validate launch grant fields and custom tool lists before passing them to a provider.
- Compare non-ASCII launch and recovery paths consistently and report queued messages accurately in headless launches.
- Handle optional fields in terminal and handoff results and check the response shape before reporting successful delivery.

## [0.8.0-alpha] - 2026-12-30

### Added

- Home links directly to agents waiting for a decision. The activity ring compares active agents with all agents in the workspace.
- Session and agent cards show recorded times, workspace occupancy and the current writer. Select a writer to locate the agent or inspect its history.
- Forward a saved result to another available agent in the same session. The Inbox opens an editable draft and keeps the original result intact.

### Changed

- Expand a session from its header, project, date or status summary. New sessions open automatically when the server returns a stable session ID.
- History shows the result above technical details, keeps its position across tabs and links to results awaiting confirmation.
- Updated the setup guide, first-task instructions and demonstration media. The project website supports keyboard navigation in the mobile menu and zooming into a selected part of a screenshot.

### Fixed

- Preserve delivery and acknowledgement state when a receiver responds before the sender returns or a queued message is retried.
- Recheck the assignment, workspace and process identity before closing a finished worker after an early handoff acknowledgement.
- Resolve the installed MCP command across login shells, provide a terminal type for browser sessions and send Inbox text in the request body.

## [0.7.0-alpha] - 2026-12-30

### Added

- Check prerequisites, build, verify and start a checkout with `python3 scripts/quickstart.py`. The launcher can reuse a verified installation for the same commit.
- Search interaction history by text and type, load earlier entries and inspect individual results from a session or agent.

### Changed

- Reworked the home screen, session actions, Inbox, usage statistics and settings for small screens and keyboard navigation.
- Refreshed the website, translated setup guides and product recordings using isolated example data.

### Fixed

- Keep pending sends and draft edits separate, ask before discarding unsent messages and bind deletion confirmations to the selected session.
- Use named weekdays in new weekly flow presets. Reject invalid or duplicate flows without overwriting saved definitions.

### Security

- Updated `docutils` to 0.23.2 for [GHSA-c3cf-rq9c-2hg9](https://github.com/advisories/GHSA-c3cf-rq9c-2hg9) and [GHSA-v94f-35v7-v735](https://github.com/advisories/GHSA-v94f-35v7-v735).

## [0.6.0-alpha] - 2026-12-13

### Security

- Update the public website's development dependencies `cross-spawn` and `minimatch` to address [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) and [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w).
- Update the development dependency `ws` in the Web console and public website to address [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).

## [0.5.0-alpha] - 2026-11-29

### Fixed

- Preserve canonical assignment results across follow-ups, retries, restarts, and replacement parent workflows.
- Route managed workers to the active API and preserve the admitted terminal identity during launch.
- Retire completed reviewers after their 15-minute reuse window. Route a later focused rereview to one replacement reviewer.
- Restore packaged profile authority and preserve reasoning levels in Codex plan mode. Run the Framer preflight in a read-only sandbox.
- Preserve literal MCP connector arguments and environment values when launching Codex.
- Update locked Python and npm dependencies to address reported vulnerabilities.

## [0.4.2-alpha] - 2026-09-19

### Changed

- Use the installed frequent Housekeeping tick as the canonical RED/CRITICAL disk-pressure poller while preserving the independent weekly retention schedule.
- Reuse one canonical root-disk projection for capacity reporting, pressure admission, and post-run evidence.

### Fixed

- Revalidate automatic disk pressure after Heavy-slot and Housekeeping-singleton admission so cleared pressure produces a recorded zero-work result instead of stale cleanup.
- Skip periodic frequency receipts for a promoted pressure run and execute only the exact freshly planned pressure candidate set.

### Safety

- Keep automatic pressure recovery inside the existing Heavy and Housekeeping fences, with protected/unknown resources, overlap accounting, retention policy, and execute-time identity checks unchanged.
- Keep Full Cleanup separate, explicitly confirmed, and blocked unless authoritative lifecycle truth proves the system idle.

## [0.4.1-alpha] - 2026-09-18

### Added

- Add an allowlist-only diagnostic copy/download summary with version, revision, UI state, and explicit reason/correlation identifiers ([#15](https://github.com/IUnknown404I/threadcells/issues/15)).
- Add bounded, paginated Housekeeping run history with full success, partial, and failed reports ([#16](https://github.com/IUnknown404I/threadcells/issues/16)).
- Add a scoped owner-authenticated retirement path for indeterminate effects that preserves the unknown external outcome without replay.

### Changed

- Use the normal authenticated operator session for recovery takeover instead of collecting a second recovery password ([#108](https://github.com/IUnknown404I/threadcells/issues/108)).
- Explain protected Session workspaces as either proven successor-owned resources or unverified resources that require explicit non-destructive preservation.

### Fixed

- Allow a completed recovery predecessor to converge after its successor retires, while preserving the successor-owned branch and work-context history.
- Allow receipt-only Sessions with missing legacy cleanup provenance to remove history only after an explicit preservation confirmation; physical workspaces and refs remain untouched and recorded in the tombstone.

### Safety

- Revalidate exact workflow/effect/turn/terminal scope, active provider authority, workspace generation, and Git identity at each privileged transition.
- Keep diagnostic data, Housekeeping retention, and history queries bounded by construction.

## [0.4.0-alpha] - 2026-09-16

### Added

- Add durable task-interaction history and a readable current/history view for accepted inputs, results, delivery, and acknowledgement.
- Add restart-safe Full Cleanup operation receipts, progress, exact-plan recovery, and truthful completed, failed, or indeterminate outcomes.
- Add public-site guidance for the intended operator, supported host baseline, provider compatibility, and alpha trust boundaries.

### Changed

- Keep queued workflow input, provider reconnect, compaction continuation, exact-revision review, result delivery, and parent continuation bound to durable turn/effect authority.
- Make Home, Agents, Current, History, Full Output, timezone presentation, and responsive action controls follow the same backend lifecycle truth.
- Refresh the public landing structure, release copy, dependency baselines, and real-product media for the current UI.

### Fixed

- Allow eligible completed/replaced recovery Sessions to be deleted idempotently while preserving successor worktrees, writer leases, and continuation context; unresolved recovery authority still blocks deletion.
- Keep the six primary Agents actions in one stable right-aligned row, with History, Inbox, and Output readable on desktop and Terminal, Finish, and Delete consistently icon-only.
- Preserve historical indeterminate effect and handoff residue behind an explicit owner gate without replaying sends or inventing acknowledgements.
- Inventory protected backups and tool roots without treating unknown ownership as reclaimable; report estimates, actual outcomes, skips, failures, timing, and post-run disk state separately ([#83](https://github.com/IUnknown404I/threadcells/issues/83), [#84](https://github.com/IUnknown404I/threadcells/issues/84), [#109](https://github.com/IUnknown404I/threadcells/issues/109)).
- Prevent protected-inventory formatter failures on structured details and bind bounded privileged snapshots to exact trusted configuration.

### Safety

- Preserve exactly-once workflow/effect fences across restart and reconnect, including explicit owner-gate and indeterminate-delivery states.
- Keep destructive cleanup plan-first, all-idle, root-helper bounded, and fail-closed for active, unreadable, changed, or ambiguous resources.
- Update affected Web and public-site dependencies to versions that clear the release-time npm advisories.

## [0.3.4-alpha] - 2026-09-02

### Added

- Add explicit owner-authorized supervisor recovery takeover with durable claims, old-writer fencing, same-work-context preservation, and restart-safe successor admission ([#95](https://github.com/IUnknown404I/threadcells/issues/95)).
- Allow independent supervisor Sessions in one Project, with an isolated managed worktree, branch, work context, and writer lease for every new writable supervisor—including the first ([#97](https://github.com/IUnknown404I/threadcells/issues/97)).

### Changed

- Treat the registered Project root as canonical Git/source authority rather than the normal writable supervisor directory.
- Preserve active legacy shared-root Sessions in place while using isolated managed worktrees for new Project-backed writable Sessions.

### Fixed

- Preserve canonical Session lifetime identity through child admission instead of matching ambiguous historical names ([#85](https://github.com/IUnknown404I/threadcells/issues/85)).
- Reconcile finalized and acknowledged child results into restart-safe retirement, including quiescent completed provider states ([#82](https://github.com/IUnknown404I/threadcells/issues/82)).
- Represent provider content-unavailable outcomes without retaining, reconstructing, or automatically retrying blocked provider content ([#89](https://github.com/IUnknown404I/threadcells/issues/89)).
- Make queued canonical workflow work durably wake or reconnect providers and inject FIFO input exactly once, including rolling-upgrade and false-Ready boundaries ([#92](https://github.com/IUnknown404I/threadcells/issues/92)).

### Safety

- Keep one active writer generation per writable work context, reject ordinary same-worktree acquisition, and preserve operation-level locks for exclusive deployment and destructive actions.
- Fence a replaced supervisor before its recovery successor becomes writable; the old terminal remains auditable as `recovery_fenced`.

## [0.3.3-alpha] - 2026-08-27

### Added

- Localize the authenticated Web UI in English and opt-in Russian with one typed catalog, safe English fallback, Russian plural rules, and a shared global language selector.
- Render authenticated English and Russian Docs from the same manifest-governed Markdown corpus used by the seven-locale public site.

### Changed

- Adopt semantic-version alpha releases such as `v0.3.3-alpha`, with the build-tooling equivalent `0.3.3a0`, instead of incrementing a numeric suffix after `alpha`.
- Normalize localized Docs and README authorities under locale-owned `docs/<locale>/` trees while keeping root `README.md` and manifest sources canonical English.
- Localize first-party navigation, settings, Housekeeping, Inbox chrome, workflow statuses, and product-safe errors without changing API values, reason codes, IDs, prompts, provider output, or durable user/result content.

### Safety

- Keep English as the deterministic default without browser-language detection; changing locale remains a presentation-only browser preference with no backend, workflow, provider, or runtime side effect.

## [0.3.0-alpha.2] - 2026-08-26

### Fixed

- Make Workflow Composer input durable and idempotent, preserve payloads for restart recovery, and report admitted, queued, duplicate, and recovery states truthfully in the API and Web UI.
- Resume owner-gated workflows from the exact accepted Composer turn, promote queued owner successors across transport-retry races, and keep resource-policy deferrals out of the transport-failure budget.
- Carry owner-gate recovery and stale-sidecar reconnect provenance through the exact synthetic continuation so disk-only RED and runtime replacement cannot strand accepted resident work.
- Atomically fence workflow turns, Inbox transport, provider execution, and writer authority when a terminal exits; reject new executable input to Exited terminals and reconcile stale historical authority without deleting audit evidence.
- Bind unexpected-runtime-exit notifications to the exact workflow cancelled by the atomic exit transition.
- Keep filesystem-intensive Housekeeping plans alive beyond the ordinary Web request timeout, show deterministic plan/preview progress and product-safe errors, and serialize read-only inventory under the canonical Housekeeping lock.
- Initialize the privileged Full Cleanup helper with the runtime account's canonical home and an explicit minimal capability bound for identity, ownership, permission, and signal operations before executing an owner-authorized plan.
- Bind the privileged Full Cleanup helper to the same root-provisioned operator verifier as the Web service and return a safe diagnostic ID for unexpected helper failures.
- Report manual release cleanup without release-admin authority as protected, delete unreadable approved log files without requiring read access, and recover exact interrupted Housekeeping quarantine residue.

### Safety

- Preserve the opposite lifecycle guarantees together: Ready resident terminals remain wakeable, while Exited terminals cannot regain executable authority or block Full Cleanup idle truth.

## [0.3.0-alpha.1] - 2026-08-25

### Added

- Add operator-authorized, all-idle Full Cleanup with active-only release retention, plan fingerprinting, execute-time revalidation, and truthful reports.
- Encode canonical supervisor/developer routing plus retry and escalation failure classes.

### Fixed

- Allow logical deletion of eligible completed sessions while retaining protected cleanup authority, with durable idempotent receipts and explicit lifecycle blockers.
- Preserve durable agent creation order across Home and Agents List/Grid views and refreshes.
- Make Flow removal and configured-directory removal match their actual persistence authority.

### Documentation

- Document Full Cleanup, lifecycle deletion, agent ordering, routing policy, and release behavior across all seven supported locales.

## [2.1.1] - 2026-04-28

### Added

- Add OpenCode CLI provider support (#193)

- add PyPI publish workflow and update pyproject.toml (#123)


### Fixed

- honour profile.provider when --provider flag is not given (#196)

- eliminate PROCESSING false-positives from compaction and /exit (#199)

- honor --yolo and profile.model at launch (#201)

- recognise Copilot v1.0.31+ status bar and breadcrumb as footer lines for idle detection (#184)

- fix the cliff github api timeout with env GITHUB_TOKEN for git cliff to pickup. Add retry mechanism in script (#212)


### Other

- Feat/publish cao to pypi (#209)

- bump postcss from 8.5.8 to 8.5.12 in /web (#208)

- switch to deploy key to bypass commit to main (#213)

## [2.1.0] - 2026-04-22

### Added

- Add support for skills (#145)

- Build support for external plugins (#172)

- add cao session command, HTTP API refactor, and kiro-cli fixes (#187)


### Documentation

- add managed skills to README, restore developer.md orch… (#170)

- cut 2.1.0 release notes (#195)

- correct 2.1.0 entry — remove unmerged feature, fix refs (#197)


### Fixed

- Bundle built WebUI assets within Python wheel (#169)

- prevent stale processing spinners from blocking inbox delivery (#104) (#106)

- structural PROCESSING detection immune to ❯ position race (#177)

- read GEMINI.md for Gemini skill catalog injection assertion (#180)

- gracefully handle missing agent profiles in CAO store (#186)

- handle Kiro CLI 2.0 Credits-before-separator layout (#188)

- honor profile.model at terminal creation (#189)

- position-aware 'Kiro is working' check prevents stale PROCESSING blocking handoffs (#185)

- prevent false-positive IDLE on shell prompt during startup (#190)

- only kill sessions this call created on cleanup (#191)


### Other

- bump pytest from 8.4.2 to 9.0.3 (#173)

- bump python-multipart from 0.0.22 to 0.0.26 (#175)

- bump authlib from 1.6.9 to 1.6.11 (#178)

- bump python-dotenv from 1.1.1 to 1.2.2 (#194)

## [2.0.2] - 2026-04-10

### Added

- Support agent-profile environment variable injection and loading (#156)

- add cao-provider skill for new CLI agent providers (#154)

- add full TUI mode support with --legacy-ui fallback (#159) (#163)


### Fixed

- improve Web UI terminal scroll and paste reliability (#162)


### Other

- Fix/providers endpoint missing entries (#158)

- bump vite from 6.4.1 to 6.4.2 in /web (#160)

- bump cryptography from 46.0.6 to 46.0.7 (#165)

## [2.0.1] - 2026-04-03

### Added

- add allowedTools — universal tool restriction across … (#125)


### Fixed

- add --legacy-ui flag for new Kiro CLI TUI compatibility (#138)

- add new TUI fallback patterns + fix #137 exception handling  (#140)

- replace WAITING_USER_ANSWER regex to prevent stale scrollback false positives (#142)

- honor child allowedTools=["*"] instead of inheriting parent restrictions (#141) (#144)

- clarify prompt, add --auto-approve, document TOOL_MAPPING (#146)


### Other

- bump cryptography from 46.0.5 to 46.0.6 (#135)

- bump pygments from 2.19.2 to 2.20.0 (#136)

- bump fastmcp from 2.14.5 to 3.2.0 (#139)

## [2.0.0] - 2026-03-26

### Added

- add Gemini CLI provider (#102)

- Support provider override in agent profiles for cross-provider workflows (#101)

- add Kimi CLI provider (#113)

- add copilot_cli provider (#82)

- add Web UI dashboard with configurable agent directories (#108)

- auto-inject sender terminal ID in assign and send_message (#98)


### Documentation

- add cross-provider example profiles and fix missing gemini_cli in README (#109)


### Fixed

- accept IDLE or COMPLETED during terminal init (#111)

- add extraction retry for TUI-based providers (Gemini CLI) (#117)

- add CodeQL SafeAccessCheck guard for path injection (#121)

- add DNS rebinding protection via Host header validation (#124)

- pin trivy-action to SHA instead of mutable master ref (#126)

- handle bypass permissions prompt on startup (#119) (#120)

- bump vite 5→6.4.1 and vitest 2→3.2.4 to fix esbuild vulner… (#129)


### Other

- Fixes the `400 Bad Request` error when launching agents in directories outside `~/`, such as `/Volumes/workplace` on macOS.  (#110)

- bump black from 25.9.0 to 26.3.1 (#114)

- bump pyjwt from 2.11.0 to 2.12.0 (#118)

- bump authlib from 1.6.7 to 1.6.9 (#122)

- bump requests from 2.32.5 to 2.33.0 (#130)

- Docs/update readme and changelog (#132)

- Docs/update readme and changelog (#133)

## [1.1.1] - 2026-03-09

### Fixed

- Fix regex to catch Claude Code Processing spinner (#92)

- Update failing Q CLI unit tests due to working directory validation (#94)

- Update Codex TUI footer detection for v0.111.0 (#99)


### Other

- bump authlib from 1.6.6 to 1.6.7 (#97)

## [1.1.0] - 2026-02-27

### Added

- add --dangerously-skip-permissions, --yolo flag, tmux paste fix, and dep upgrades (#76)

- rewrite Codex provider, framework improvements, security fix, and docs (#77)

- add CLI commands, shell safety fixes, agent profiles, and docs (#83)


### Fixed

- detect active permission prompts using line-based counting (#71)


### Other

- bump cryptography from 46.0.1 to 46.0.5 (#72)

- add comprehensive unit tests, E2E tests, and CI workflows (#81)

## [1.0.3] - 2026-02-09

### Fixed

- Synchronize status detection with response completion (#62)

- update IDLE_PROMPT_PATTERN_LOG to match actual kiro-cli ANSI output (#65)

- prevent permission prompt pattern from matching stale prompts (#69)


### Other

- replace chunked send_keys with paste-buffer for instant delivery (#67)

## [1.0.2] - 2026-02-05

### Added

- add dynamic working directory inheritance for spawned agents (#47)


### Fixed

- Handle CLI prompts with trailing text (#61)

## [1.0.1] - 2026-02-02

### Fixed

- release workflow version parsing (#60)


### Other

- bump authlib from 1.6.4 to 1.6.6 (#51)

- bump urllib3 from 2.5.0 to 2.6.3 (#52)

- Remove unused constants and enum values (#45)

- bump starlette from 0.48.0 to 0.49.1 (#53)

- bump werkzeug from 3.1.1 to 3.1.5 (#55)

- bump python-multipart from 0.0.20 to 0.0.22 (#58)

- Escape newlines in Claude Code multiline system prompts (#59)

## [1.0.0] - 2026-01-23

### Added

- async delegate (#3)

- add badge to deepwiki for weekly auto-refresh (#13)

- add Codex CLI provider (#39)

- add changelog and automated release workflow (#50)


### Changed

- rename 'delegate' to 'assign' throughout codebase (#10)


### Fixed

- Handle percentage in agent prompt pattern (#4)

- resolve code formatting issues in upstream main (#40)


### Other

- Initial commit

- Initial Launch (#1)

- Inbox Service (#2)

- tmux install script (#5)

- update README: orchestration modes (#6)

- Update README.md (#7)

- Update issue templates (#8)

- Document update with Mermaid process diagram (#9)

- Adding examples for assign (async parallel) (#11)

- update idle prompt pattern for Q CLI to use consistent color codes (#15)

- Add comprehensive test suite for Q CLI provider (#16)

- Add code formatting and type checking with Black, isort, and mypy (#20)

- Make Q CLI Prompt Pattern Matching ANSI color-agnostic (#18)

- Add explicit permissions to workflow

- Kiro CLI provider (#25)

- Add GET endpoint for inbox messages with status filtering (#30)

- Adding git to the install dependencies message (#28)

- Bump to v0.51.0, update method name (#31)

- accept optional U+03BB (λ) after % in kiro and q CLIs (#44)
