import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, CaoApiError } from '../api'
import { BUILD_IDENTITY } from '../buildIdentity'
import { ControlPlaneSettings } from '../components/ControlPlaneSettings'
import { OperatorAccessCard } from '../components/OperatorAccess'

describe('Control-plane settings routes', () => {
  afterEach(() => vi.restoreAllMocks())

  const operatorStatus = (authenticated = false) => ({
    configured: true,
    authenticated,
    expires_in_seconds: authenticated ? 240 : 0,
    session_ttl_seconds: 300,
    verifier_reference: 'THREADCELLS_OPERATOR_VERIFIER_FILE',
  })

  const housekeepingSettings = () => ({
    schema_version: 1 as const,
    policy: {
      logs: { enabled: true, compress_after_minutes: 1440, retain_minutes: 10080 },
      attachments: { enabled: true, retain_minutes: 10080 },
      ephemeral: { enabled: true },
      browser_cache: { enabled: true, retain_minutes: 10080 },
      package_cache: { enabled: true },
      releases: { enabled: true, retain_count: 2, retain_minutes: 10080 },
      backups: { enabled: false },
    },
    schedule: { frequent: '6h', weekly: 'Sun 04:00 UTC', pressure: 'on_red' },
  })

  const housekeepingCapacity = () => ({
    resource_state: 'GREEN' as const,
    reasons: [],
    resident_supervisors: { active: 1, limit: 5, available: 4, certain: true },
    provider_executions: { active: 0, limit: 3, available: 3, certain: true },
    work_contexts: { active: 0, limit: 2, available: 2, certain: true },
    heavy_executions: { active: 0, limit: 1, available: 1, waiting: 0 },
    memory: { available_mib: 1024, swap_total_mib: 0, swap_free_mib: 0 },
    root_disk: { used_percent: 42, free_gib: 50 },
    memory_pressure: { some_avg10: 0, full_avg10: 0 },
    cpu_load: { one_minute: 0, cpu_count: 4 },
    housekeeping: null,
  })

  const inspectedPlan = (overrides: Record<string, unknown> = {}) => ({
    schema_version: 1,
    plan_id: 'b'.repeat(64),
    generated_at: 100,
    mode: 'frequent' as const,
    root: '/fixture',
    reclaimable_bytes: 100,
    class_summaries: { logs: { candidate_count: 1, actionable_count: 1, reclaimable_bytes: 100, preserved_count: 0, preserved_bytes: 0, protection_reasons: {} } },
    warnings: [],
    candidates: [{ canonical_identity: 'logs:item', category: 'logs', action: 'compress' as const, bytes: 100, estimated_reclaim_bytes: 100, retention_reason: 'older_than_policy', protection_reason: null, resource_kind: 'path' }],
    ...overrides,
  })

  const fullCleanupPlan = () => ({
    schema_version: 1,
    operation_id: 'e'.repeat(32),
    plan_id: 'f'.repeat(64),
    generated_at: 100,
    mode: 'full' as const,
    root: '/fixture',
    reclaimable_bytes: 1024,
    class_summaries: { logs: { candidate_count: 1, actionable_count: 1, reclaimable_bytes: 1024, preserved_count: 0, preserved_bytes: 0, protection_reasons: {} } },
    warnings: [],
    candidates: [{ canonical_identity: 'log:old', category: 'logs', action: 'delete' as const, bytes: 1024, estimated_reclaim_bytes: 1024, retention_reason: 'full_cleanup_closed_log', protection_reason: null }],
    idle_gate: { eligible: true, reason_code: null, blockers: [], ready_agents: 1, exited_agents: 1 },
    release_state: { metadata_certain: true, active_release: '/releases/active', active_release_candidates: ['/releases/active'], protected_non_active_releases: 0, active_only_expected: true, releases_to_delete: 0, rollback_releases_to_delete: 0, rollback_available: false },
  })

  function setupWindowsHousekeeping(desktop = true) {
    const settings = {
      schema_version: 1 as const, supported: true, platform: 'windows' as const, supports_full_cleanup: false,
      desktop_confirmation: desktop, schedule: { frequent: '6h', enabled: 'off' as const },
      policy: {
        logs: { enabled: true, retain_minutes: 10080 },
        ephemeral: { enabled: true, retain_minutes: 1440 },
        worktrees: { enabled: true, retain_minutes: 10080 },
      },
    }
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue({ ...operatorStatus(), configured: false })
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(settings)
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    vi.spyOn(api, 'getHousekeepingHistory').mockResolvedValue({ items: [], next_before_id: null })
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    const full = vi.spyOn(api, 'getLatestFullCleanupOperation').mockResolvedValue({ status: 'never_run' })
    const storage = vi.spyOn(api, 'getHousekeepingStorage').mockResolvedValue({
      total_bytes: 100 * 1024 ** 3, used_bytes: 60 * 1024 ** 3, free_bytes: 40 * 1024 ** 3,
      categories: [{ category: 'worktrees', count: 2, bytes: 1024 ** 3 }, { category: 'database', count: 1, bytes: 1024 ** 3 }],
      partial: true,
    })
    const candidates = [
      { canonical_identity: 'logs:stale', path: 'C:\\ThreadCells\\logs\\closed.log', category: 'logs', action: 'delete' as const,
        bytes: 100, estimated_reclaim_bytes: 100, retention_reason: 'older_than_10080_minutes', protection_reason: null },
      { canonical_identity: 'checkout:saved', path: 'C:\\ThreadCells\\worktrees\\Changes', category: 'worktrees', action: 'preserve' as const,
        bytes: 512, estimated_reclaim_bytes: 0, retention_reason: 'WORKTREE_DIRTY', protection_reason: 'WORKTREE_DIRTY' },
    ]
    const plan = { ...inspectedPlan(), candidates }
    const inspect = vi.spyOn(api, 'getHousekeepingPlan').mockResolvedValue(plan)
    const run = vi.spyOn(api, 'runHousekeeping').mockRejectedValue(new CaoApiError('Cancelled', 'Cancelled', 403, 'HOUSEKEEPING_CANCELLED'))
    const save = vi.spyOn(api, 'updateHousekeepingSettings').mockImplementation(async data => data)
    return { settings, plan, full, storage, inspect, run, save }
  }

  it('separates Windows disk usage from measured folders and hides Linux-only operations', async () => {
    const { full, storage } = setupWindowsHousekeeping()
    const view = render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    expect(await screen.findByText('40.00 GiB free')).toBeInTheDocument()
    expect(screen.getByText('60%')).toBeInTheDocument()
    expect(screen.getByText('2.00 GiB')).toBeInTheDocument()
    expect(screen.getByText(/Some folders could not be scanned/)).toBeInTheDocument()
    expect(screen.getByText(/WebView2/)).toBeInTheDocument()
    expect(screen.queryByText('Weekly maintenance')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Build Full Cleanup preview' })).toBeNull()
    expect(full).not.toHaveBeenCalled()
    const [firstSignal] = storage.mock.calls[0]
    fireEvent.click(screen.getByRole('button', { name: 'Refresh storage' }))
    await waitFor(() => expect(storage).toHaveBeenCalledTimes(2))
    expect(firstSignal?.aborted).toBe(true)
    view.unmount()
    expect(storage.mock.calls[1][0]?.aborted).toBe(true)
  })

  it('keeps filtering read-only, confirms the whole plan and handles a Windows cancellation', async () => {
    const { plan, run, inspect } = setupWindowsHousekeeping()
    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Preview files' }))
    await screen.findByText(plan.candidates[0].path)
    expect(inspect).toHaveBeenCalledWith('frequent', expect.any(AbortSignal))
    expect(screen.getByText('Local changes or untracked files remain')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'CHANGES' } })
    expect(screen.queryByText(plan.candidates[0].path)).toBeNull()
    expect(screen.getByText(plan.candidates[1].path)).toBeInTheDocument()
    expect(screen.getByText(/Cleanup still applies to the whole plan/)).toBeInTheDocument()
    const execute = screen.getByRole('button', { name: 'Run cleanup' })
    fireEvent.click(execute)
    const modal = within(screen.getByRole('dialog'))
    expect(modal.getByText('Delete')).toBeInTheDocument()
    expect(modal.getByText('Keep')).toBeInTheDocument()
    fireEvent.click(modal.getByRole('button', { name: 'Cancel' }))
    expect(run).not.toHaveBeenCalled()
    fireEvent.click(execute)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Run cleanup' }))
    expect(await screen.findByText(/Cancelled in Windows/)).toBeInTheDocument()
    expect(run).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledWith('frequent', false, plan.plan_id)
    expect(screen.getByText(plan.candidates[1].path)).toBeInTheDocument()
  })

  it('invalidates old previews while editing Windows rules, validates time units and discards unsaved changes', async () => {
    const { settings, plan, save, run } = setupWindowsHousekeeping()
    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    const preview = await screen.findByRole('button', { name: 'Preview files' })
    fireEvent.click(preview)
    await screen.findByText(plan.candidates[0].path)
    const auto = screen.getByRole('checkbox', { name: /Enable cleanup while/ })
    expect(auto).not.toBeChecked()
    fireEvent.click(auto)
    expect(screen.getByText(/without a separate preview/)).toBeInTheDocument()
    expect(screen.queryByText(plan.candidates[0].path)).toBeNull()
    expect(preview).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Run cleanup' })).toBeDisabled()
    const frequency = screen.getByLabelText('Frequent schedule value')
    for (const value of ['-2', '1.5']) {
      fireEvent.change(frequency, { target: { value } })
      expect(frequency).toHaveValue(Number(value))
      expect(frequency).toBeInvalid()
    }
    fireEvent.change(frequency, { target: { value: '2' } })
    fireEvent.click(screen.getByLabelText('Frequent schedule unit'))
    fireEvent.click(screen.getByRole('option', { name: 'minutes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save policy and schedule' }))
    expect(frequency).toHaveFocus()
    expect(save).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(screen.getByLabelText('Frequent schedule value')).toHaveValue(6)
    expect(screen.getByRole('checkbox', { name: /Enable cleanup while/ })).not.toBeChecked()
    expect(preview).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Run cleanup' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Worktrees Keep for'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Enable cleanup while/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Save policy and schedule' }))
    await screen.findByText('Cleanup policy and schedule saved')
    expect(save).toHaveBeenCalledWith({ ...settings, policy: { ...settings.policy, worktrees: { enabled: true, retain_minutes: 4320 } }, schedule: { frequent: '6h', enabled: 'on' } })
    expect(run).not.toHaveBeenCalled()
  })

  it('rejects a conflicting protected candidate even when Windows confirmation is available', async () => {
    const { inspect, plan, run } = setupWindowsHousekeeping()
    inspect.mockResolvedValue({ ...plan, candidates: [{ ...plan.candidates[0], protection_reason: 'WINDOWS_FILE_BUSY_OR_UNSAFE' }] })
    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Preview files' }))
    expect(await screen.findByText(/plan identity is invalid/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run cleanup' })).toBeDisabled()
    expect(run).not.toHaveBeenCalled()
  })

  it('preserves Windows previews without granting changes in a locked browser', async () => {
    const { plan } = setupWindowsHousekeeping(false)
    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Preview files' }))
    await screen.findByText(plan.candidates[0].path)
    expect(screen.getByRole('button', { name: 'Run cleanup' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save policy and schedule' })).toBeDisabled()
    expect(screen.getByLabelText('Worktrees Keep for')).toBeDisabled()
    expect(screen.queryByText(/Windows asks for confirmation/)).toBeNull()
  })

  it('limits preview rows and resets pagination when filtering by category or action', async () => {
    const { inspect, plan, run } = setupWindowsHousekeeping()
    const logs = Array.from({ length: 9 }, (_, i) => ({
      ...plan.candidates[0], canonical_identity: 'log:' + i, path: 'C:\\ThreadCells\\logs\\' + i + '.log',
    }))
    inspect.mockResolvedValue({ ...plan, candidates: [...logs, plan.candidates[1]] })
    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Preview files' }))
    const next = await screen.findByRole('button', { name: 'Next' })
    expect(screen.getByText('1–8 of 10')).toBeInTheDocument()
    expect(screen.queryByText(logs[8].path)).toBeNull()
    fireEvent.click(next)
    expect(screen.getByText(logs[8].path)).toBeInTheDocument()
    fireEvent.click(screen.getByText('All categories'))
    fireEvent.click(screen.getByRole('option', { name: 'Worktrees' }))
    expect(screen.getByText('1–1 of 1')).toBeInTheDocument()
    expect(screen.queryByText(logs[8].path)).toBeNull()
    fireEvent.click(screen.getByText('All actions'))
    fireEvent.click(screen.getByRole('option', { name: 'Delete' }))
    expect(screen.getByText('No items match these filters')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByText('1–8 of 10')).toBeInTheDocument()
    expect(run).not.toHaveBeenCalled()
  })

  it('paginates completed runs, translates outcomes and discloses truncated reports', async () => {
    setupWindowsHousekeeping()
    const row = {
      id: 5, started_at: '2026-08-20T10:00:00Z', completed_at: '2026-08-20T10:00:02Z',
      mode: 'frequent', outcome: 'completed_with_issues', duration_seconds: 2, freed_bytes: 1024,
      report: { history_truncated: true, final_status: 'completed_with_issues', freed_bytes: 1024 },
    }
    const history = vi.mocked(api.getHousekeepingHistory)
      .mockResolvedValueOnce({ items: [row], next_before_id: row.id })
      .mockResolvedValue({ items: [{ ...row, id: 4, outcome: 'skipped', freed_bytes: 0, report: { final_status: 'skipped' } }], next_before_id: null })
    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    const region = within(await screen.findByRole('region', { name: 'Run history' }))
    const summary = region.getByText(/Frequent · Completed with warnings/)
    fireEvent.click(summary)
    expect(region.getByText(/This report is shortened/)).toBeVisible()
    fireEvent.click(region.getByRole('button', { name: 'Load older runs' }))
    expect(await region.findByText(/Frequent · Skipped/)).toBeVisible()
    expect(history).toHaveBeenLastCalledWith(10, row.id)
    expect(region.queryByRole('button', { name: 'Load older runs' })).toBeNull()
    expect(summary).toBeVisible()
  })

  it('keeps Housekeeping penultimate and routes through the canonical settings navigation', async () => {
    const navigate = vi.fn()
    vi.spyOn(api, 'getProviderSettings').mockResolvedValue({
      api_version: '1.0',
      entry_point_group: 'threadcells.provider_adapters.v1',
      adapters: [],
      configurations: [],
      load_failures: [],
    })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus())
    render(<ControlPlaneSettings section="providers" navigate={navigate} />)

    const navigation = screen.getByRole('navigation', { name: 'Settings sections' })
    expect(navigation.querySelectorAll('a')).toHaveLength(6)
    expect(within(navigation).getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')])).toEqual([
      ['General', '/settings'],
      ['Profiles', '/settings/profiles'],
      ['Providers', '/settings/providers'],
      ['Housekeeping', '/settings/housekeeping'],
      ['Telegram', '/settings/telegram'],
      ['About', '/settings/about'],
    ])
    expect(screen.getByRole('link', { name: 'Providers' })).toHaveAttribute('aria-current', 'page')
    expect(await screen.findByRole('heading', { name: 'Provider Adapters' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Housekeeping' }))
    expect(navigate).toHaveBeenCalledWith('housekeeping')
  })

  it('separates built-in adapter availability from provider CLI readiness', async () => {
    vi.spyOn(api, 'getProviderSettings').mockResolvedValue({
      api_version: '1.0',
      entry_point_group: 'threadcells.provider_adapters.v1',
      adapters: [{
        adapter_id: 'claude_code',
        description: 'Claude Code CLI adapter.',
        plugin_api_version: '1.0',
        source: 'built-in',
        adapter_available: true,
        runtime: {
          installed: false,
          available: false,
          availability: 'NOT_INSTALLED',
          state: 'not_configured',
          authentication: 'unknown',
          version: null,
          reason_code: 'EXECUTABLE_NOT_FOUND',
        },
      }],
      configurations: [{
        config_id: 'builtin-claude',
        display_name: 'Claude Code',
        enabled: false,
        built_in: true,
        revision_id: 'provider-rev-1',
        revision_number: 1,
        fingerprint: 'fingerprint',
        document: { adapter_id: 'claude_code' },
        runtime: {
          installed: true,
          available: false,
          availability: 'UNKNOWN',
          state: 'disabled',
          authentication: 'unknown',
          version: null,
          reason_code: null,
        },
      }],
      load_failures: [],
    })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus())

    render(<ControlPlaneSettings section="providers" navigate={() => {}} />)

    expect(await screen.findByText('Built-in adapter')).toBeInTheDocument()
    expect(screen.getByText('Configuration disabled')).toBeInTheDocument()
    expect(screen.getByText(/Adapter code availability and provider CLI readiness are separate/)).toBeInTheDocument()
  })

  it('shows immutable profile revisions and resolved-preview controls', async () => {
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus())
    const profileIds = ['supervisor', 'developer', 'reviewer', 'architect', 'frontend', 'investigator']
    vi.spyOn(api, 'listRegistryProfiles').mockResolvedValue(profileIds.map((profileId, index) => ({
      profile_id: profileId,
      display_name: profileId,
      description: profileId,
      enabled: true,
      built_in: true,
      revision_id: `profile-rev-${index + 1}`,
      revision_number: 1,
      fingerprint: `fingerprint-${index + 1}`,
      document: { execution_mode: profileId === 'supervisor' ? 'orchestrator' : 'executor', provider_config_id: 'builtin-codex' },
    })))
    render(<ControlPlaneSettings section="profiles" navigate={() => {}} />)

    expect(await screen.findByRole('heading', { name: 'Supervisor' })).toBeInTheDocument()
    expect(screen.getByText('6 of 6')).toBeInTheDocument()
    expect(screen.getAllByText('Built-in · r1')).toHaveLength(6)
    expect(screen.getAllByRole('button', { name: 'Resolved preview' })).toHaveLength(6)
    expect(screen.getByText('Choose provider and model at launch')).toBeInTheDocument()
    expect(screen.queryByLabelText('Operator secret')).toBeNull()
    fireEvent.change(screen.getByLabelText('Search profiles'), { target: { value: 'Traces a bug' } })
    expect(screen.getByText('1 of 6')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Bug investigator' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: /Advanced import and validation/ }))
    expect(screen.getByLabelText('Operator secret')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Import revision' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'AI generation prompt' })).toBeInTheDocument()
  })

  it('runs the inspected disk-pressure plan through the UI and renders its report', async () => {
    const settings = {
      schema_version: 1 as const,
      policy: {
        logs: { enabled: true, compress_after_minutes: 1440, retain_minutes: 10080 },
        attachments: { enabled: true, retain_minutes: 10080 },
        ephemeral: { enabled: true },
        browser_cache: { enabled: true, retain_minutes: 10080 },
        package_cache: { enabled: true },
        releases: { enabled: true, retain_count: 2, retain_minutes: 10080 },
        backups: { enabled: false },
      },
      schedule: { frequent: '6h', weekly: 'Sun 04:00 UTC', pressure: 'on_red' },
    }
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(settings)
    const completedReport = {
      ok: true,
      mode: 'pressure',
      plan_id: 'a'.repeat(64),
      final_status: 'completed',
      freed_bytes: 100,
      disk_before: 1000,
      disk_after: 1100,
    }
    vi.spyOn(api, 'getHousekeepingReport')
      .mockResolvedValueOnce({ status: 'never_run' })
      .mockResolvedValue(completedReport)
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(true))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue({
      resource_state: 'RED', reasons: ['root_disk_red'], resident_supervisors: { active: 1, limit: 5, available: 4, certain: true }, provider_executions: { active: 0, limit: 3, available: 3, certain: true }, work_contexts: { active: 0, limit: 2, available: 2, certain: true }, heavy_executions: { active: 0, limit: 1, available: 1, waiting: 0 }, memory: { available_mib: 1024, swap_total_mib: 0, swap_free_mib: 0 }, root_disk: { state: 'RED', used_percent: 90, free_gib: 4 }, memory_pressure: { some_avg10: 0, full_avg10: 0 }, cpu_load: { one_minute: 0, cpu_count: 4 }, housekeeping: null,
    })
    const planId = 'a'.repeat(64)
    const plan = vi.spyOn(api, 'getHousekeepingPlan').mockResolvedValue({ schema_version: 1, plan_id: planId, generated_at: 100, mode: 'pressure', root: '/fixture', reclaimable_bytes: 100, class_summaries: { logs: { candidate_count: 1, actionable_count: 1, reclaimable_bytes: 100, preserved_count: 0, preserved_bytes: 0, protection_reasons: {} }, backups: { candidate_count: 1, actionable_count: 0, reclaimable_bytes: 0, preserved_count: 1, preserved_bytes: 4096, protection_reasons: { BACKUP_PROTECTED: 1 } } }, warnings: ['retirement_cleanup_claim_unknown:diagnostic-only'], candidates: [{ canonical_identity: 'logs:item', category: 'logs', action: 'compress', bytes: 100, estimated_reclaim_bytes: 100, retention_reason: 'older_than_policy', protection_reason: null, resource_kind: 'path' }, { canonical_identity: 'backup:protected', category: 'backups', action: 'preserve', bytes: 4096, estimated_reclaim_bytes: 0, retention_reason: 'protected_inventory', protection_reason: 'BACKUP_PROTECTED', resource_kind: 'inventory' }] })
    const run = vi.spyOn(api, 'runHousekeeping').mockResolvedValue(completedReport)

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    expect(await screen.findByRole('heading', { name: 'Housekeeping' })).toBeInTheDocument()
    expect(screen.getAllByText('Backups').length).toBeGreaterThan(0)
    expect(screen.getByText('Schedule')).toBeInTheDocument()
    expect(screen.getByText('Housekeeping has not run yet')).toBeInTheDocument()
    expect(screen.queryByText('retain_minutes')).not.toBeInTheDocument()
    expect(screen.queryByDisplayValue('10080')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Execute inspected plan safely' })).toBeDisabled()
    fireEvent.click(screen.getByLabelText('Cleanup class'))
    fireEvent.click(screen.getByRole('option', { name: 'Disk pressure' }))
    fireEvent.click(screen.getByRole('button', { name: 'Build dry-run plan' }))
    await waitFor(() => expect(plan).toHaveBeenCalledWith('pressure', expect.any(AbortSignal)))
    expect((await screen.findAllByText('100 B')).length).toBeGreaterThan(0)
    expect(screen.getByText('logs:item')).toBeInTheDocument()
    expect(within(screen.getByText('Protected / skipped').parentElement as HTMLElement).getByText('1')).toBeInTheDocument()
    expect(screen.getByText('Space retained')).toBeInTheDocument()
    expect(screen.getByText('Backups: 4.0 KiB')).toBeInTheDocument()
    expect(screen.getByText(/could not safely confirm an exclusive claim/)).toBeInTheDocument()
    expect(screen.getByText(/Diagnostic ID:/)).toHaveTextContent('diagnostic-only')
    expect(screen.queryByText(/retirement cleanup claim unknown/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Execute inspected plan safely' })).not.toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Execute inspected plan safely' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Run cleanup' }))
    await waitFor(() => expect(run).toHaveBeenCalledWith('pressure', false, planId))
    await waitFor(() => expect(within(screen.getByText('Reclaimed total').parentElement as HTMLElement).getByText('100 B')).toBeInTheDocument())
  })

  it('keeps one normal plan visibly loading through operator polling and prevents duplicates', async () => {
    const operatorPoll: { current: (() => void) | null } = { current: null }
    vi.spyOn(window, 'setInterval').mockImplementation(((handler: TimerHandler, timeout?: number) => {
      if (timeout === 15_000 && typeof handler === 'function') operatorPoll.current = handler as () => void
      return 1
    }) as typeof window.setInterval)
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    const operator = vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(true))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    let resolvePlan!: (value: ReturnType<typeof inspectedPlan>) => void
    const request = vi.spyOn(api, 'getHousekeepingPlan').mockImplementation(() => new Promise(resolve => { resolvePlan = resolve }))

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    await screen.findByRole('heading', { name: 'Housekeeping' })
    fireEvent.click(screen.getByRole('button', { name: 'Build dry-run plan' }))

    const building = screen.getByRole('button', { name: 'Building plan…' })
    expect(building).toBeDisabled()
    expect(building).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Scanning filesystem resources and safety authority. This may take a while.')
    expect(screen.getByRole('button', { name: 'Build Full Cleanup preview' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Execute inspected plan safely' })).toBeDisabled()
    fireEvent.click(building)
    expect(request).toHaveBeenCalledTimes(1)

    operatorPoll.current?.()
    await waitFor(() => expect(operator).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('button', { name: 'Building plan…' })).toBeDisabled()

    resolvePlan(inspectedPlan())
    expect(await screen.findByText('logs:item')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Build dry-run plan' })).not.toBeDisabled()
  })

  it('keeps one Full Cleanup preview visibly loading and execution fail-closed', async () => {
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(true))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    let resolvePlan!: (value: ReturnType<typeof fullCleanupPlan>) => void
    const request = vi.spyOn(api, 'getFullCleanupPlan').mockImplementation(() => new Promise(resolve => { resolvePlan = resolve }))

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    await screen.findByRole('heading', { name: 'Housekeeping' })
    fireEvent.click(screen.getByRole('button', { name: 'Build Full Cleanup preview' }))

    const building = screen.getByRole('button', { name: 'Building preview…' })
    expect(building).toBeDisabled()
    expect(building).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Scanning releases, worktrees, caches and protected resources. This may take a while.')
    expect(screen.getByRole('button', { name: 'Build dry-run plan' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete all proven-safe system files' })).toBeDisabled()
    fireEvent.click(building)
    expect(request).toHaveBeenCalledTimes(1)

    resolvePlan(fullCleanupPlan())
    expect(await screen.findByText('log:old')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Build Full Cleanup preview' })).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete all proven-safe system files' })).not.toBeDisabled()
  })

  it('shows product timeout copy and never the raw browser abort message', async () => {
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(true))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    vi.spyOn(api, 'getFullCleanupPlan').mockRejectedValue(new CaoApiError(
      'Preview took too long to build',
      'ThreadCells could not finish the filesystem inventory in time. No files were deleted. Try again.',
      408,
      'HOUSEKEEPING_PLAN_TIMEOUT',
    ))

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    await screen.findByRole('heading', { name: 'Housekeeping' })
    fireEvent.click(screen.getByRole('button', { name: 'Build Full Cleanup preview' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Preview took too long to build. ThreadCells could not finish the filesystem inventory in time. No files were deleted. Try again.')
    expect(alert).not.toHaveTextContent('signal is aborted without reason')
    expect(screen.getByRole('button', { name: 'Build Full Cleanup preview' })).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete all proven-safe system files' })).toBeDisabled()
  })

  it('aborts an in-flight plan on unmount without applying stale state', async () => {
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(true))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    let signal: AbortSignal | undefined
    vi.spyOn(api, 'getHousekeepingPlan').mockImplementation((_mode, requestSignal) => {
      signal = requestSignal
      return new Promise((_resolve, reject) => requestSignal?.addEventListener('abort', () => reject(new DOMException('Unmounted', 'AbortError')), { once: true }))
    })

    const view = render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    await screen.findByRole('heading', { name: 'Housekeeping' })
    fireEvent.click(screen.getByRole('button', { name: 'Build dry-run plan' }))
    expect(screen.getByRole('button', { name: 'Building plan…' })).toBeDisabled()

    view.unmount()
    expect(signal?.aborted).toBe(true)
  })

  it('previews and confirms Full Cleanup through the existing operator authority', async () => {
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(true))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    const planId = 'f'.repeat(64)
    const operationId = 'd'.repeat(32)
    vi.spyOn(api, 'getLatestFullCleanupOperation').mockResolvedValue({ status: 'never_run' })
    const preview = vi.spyOn(api, 'getFullCleanupPlan').mockResolvedValue({
      schema_version: 1,
      operation_id: operationId,
      plan_id: planId,
      generated_at: 100,
      mode: 'full',
      root: '/fixture',
      reclaimable_bytes: 4096,
      class_summaries: {
        releases: { candidate_count: 2, actionable_count: 1, reclaimable_bytes: 3072, preserved_count: 1, preserved_bytes: 1024, protection_reasons: { ACTIVE_RELEASE: 1 } },
        logs: { candidate_count: 1, actionable_count: 1, reclaimable_bytes: 1024, preserved_count: 0, preserved_bytes: 0, protection_reasons: {} },
      },
      warnings: [],
      candidates: [
        { canonical_identity: 'release:old', category: 'releases', action: 'delete', bytes: 3072, estimated_reclaim_bytes: 3072, retention_reason: 'full_cleanup_non_active_release', protection_reason: null },
        { canonical_identity: 'release:active', category: 'releases', action: 'preserve', bytes: 1024, estimated_reclaim_bytes: 0, retention_reason: 'protected', protection_reason: 'ACTIVE_RELEASE' },
        { canonical_identity: 'log:old', category: 'logs', action: 'delete', bytes: 1024, estimated_reclaim_bytes: 1024, retention_reason: 'full_cleanup_closed_log', protection_reason: null },
      ],
      idle_gate: { eligible: true, reason_code: null, blockers: [], ready_agents: 2, exited_agents: 1 },
      release_state: { metadata_certain: true, active_release: '/releases/active', active_release_candidates: ['/releases/active'], protected_non_active_releases: 0, active_only_expected: true, releases_to_delete: 1, rollback_releases_to_delete: 1, rollback_available: true },
    })
    const runResult = {
      ok: true, full_cleanup: true, reclaimable_bytes: 4096, planned_candidates: 2,
      freed_bytes: 4096, disk_before: 8192, disk_after: 12288,
      observed_disk_free_delta: 4096, rollback_available: false,
      active_release: '/releases/active', releases_removed: 1, worktrees_retired: 1,
      cache_pruned: 1, reproducible_caches_removed: 1, browser_revisions_removed: 0,
      ephemeral_resources_removed: 1, logs_deleted: 1,
      reclaimed_bytes_by_class: { releases: 3072, logs: 1024 },
      protected_resources: [{ canonical_identity: 'backups:/fixture/backups', category: 'backups', bytes: 8192, reason: 'BACKUP_PROTECTED' }],
      execution_skips: [{ candidate: 'release:raced', reason_code: 'CANDIDATE_CHANGED' }],
      execution_failures: [], warnings: [], completed_with_issues: true,
    }
    const run = vi.spyOn(api, 'runFullCleanup').mockResolvedValue(runResult)
    vi.spyOn(api, 'getFullCleanupOperation').mockResolvedValue({
      operation_id: operationId,
      plan_id: planId,
      state: 'completed_with_issues',
      report: runResult,
    })

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    await screen.findByRole('heading', { name: 'Housekeeping' })
    expect(screen.getByRole('heading', { name: 'Delete all system files (full cleanup)' })).toBeInTheDocument()
    expect(screen.getByText('Only the active local ThreadCells release will remain. Local rollback will be removed.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete all proven-safe system files' })).toBeDisabled()
    const dirtyWorktrees = screen.getByRole('checkbox', { name: /Remove inactive worktrees/ })
    expect(dirtyWorktrees).not.toBeChecked()
    fireEvent.click(dirtyWorktrees)

    fireEvent.click(screen.getByRole('button', { name: 'Build Full Cleanup preview' }))
    await waitFor(() => expect(preview).toHaveBeenCalledWith(expect.any(AbortSignal), true))
    expect(await screen.findByText('release:old')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete all proven-safe system files' })).not.toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete all proven-safe system files' }))

    const dialog = screen.getByRole('dialog', { name: 'Permanently run Full Cleanup?' })
    expect(dialog).toHaveTextContent('Local rollback will be unavailable afterward')
    expect(dialog).toHaveTextContent('Ready agents keep the state they need to continue')
    expect(within(dialog).queryByLabelText(/secret|password/i)).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Run permanent Full Cleanup' }))
    await waitFor(() => expect(run).toHaveBeenCalledWith(operationId, planId, true))
    expect(await screen.findByText('/releases/active')).toBeInTheDocument()
    expect(screen.getByText('Rollback: none')).toBeInTheDocument()
    expect(screen.getByText(/backups:\/fixture\/backups: BACKUP_PROTECTED · backups · 8.0 KiB/)).toBeInTheDocument()
    expect(screen.getByText(/release:raced: CANDIDATE_CHANGED/)).toBeInTheDocument()
  })

  it('restores and completes a durable Full Cleanup observation after reload', async () => {
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(false))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    const operationId = 'a'.repeat(32)
    const report = {
      ok: true,
      full_cleanup: true,
      freed_bytes: 42,
      started_at: '2026-08-20T10:00:01Z',
      completed_at: '2026-08-20T10:00:01.1Z',
      duration_seconds: 0.1,
    }
    const latest = vi.spyOn(api, 'getLatestFullCleanupOperation')
      .mockResolvedValueOnce({
        operation_id: operationId,
        plan_id: 'b'.repeat(64),
        state: 'running',
        progress: { sequence: 3, processed_candidates: 3 },
      })
      .mockResolvedValue({
        operation_id: operationId,
        plan_id: 'b'.repeat(64),
        state: 'completed',
        progress: { sequence: 4, processed_candidates: 4 },
        started_at: '2026-08-20T10:00:00Z',
        completed_at: '2026-08-20T10:00:02Z',
        report,
      })

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)

    expect(await screen.findByText(operationId)).toBeInTheDocument()
    await waitFor(() => expect(latest).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('completed')).toBeInTheDocument()
    expect(screen.getByText('Processed resources: 4')).toBeInTheDocument()
    expect(screen.getAllByText('2.0 seconds').length).toBeGreaterThan(0)
    expect(screen.queryByText('0.1 seconds')).not.toBeInTheDocument()
  })

  it('shows the authoritative Full Cleanup idle blocker', async () => {
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(true))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    vi.spyOn(api, 'getFullCleanupPlan').mockResolvedValue({
      schema_version: 1, operation_id: 'c'.repeat(32), plan_id: 'e'.repeat(64), generated_at: 100, mode: 'full', root: '/fixture', reclaimable_bytes: 100,
      class_summaries: {}, warnings: [],
      candidates: [{ canonical_identity: 'log:old', category: 'logs', action: 'delete', bytes: 100, estimated_reclaim_bytes: 100, retention_reason: 'full_cleanup_closed_log', protection_reason: null }],
      idle_gate: { eligible: false, reason_code: 'FULL_CLEANUP_NOT_IDLE', blockers: [{ terminal_id: 'agent-working', reason_code: 'AGENT_EXECUTION_NOT_IDLE' }], ready_agents: 0, exited_agents: 0 },
      release_state: { metadata_certain: true, active_release: '/releases/active', active_release_candidates: ['/releases/active'], protected_non_active_releases: 0, active_only_expected: true, releases_to_delete: 0, rollback_releases_to_delete: 0, rollback_available: false },
    })

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    await screen.findByRole('heading', { name: 'Housekeeping' })
    fireEvent.click(screen.getByRole('button', { name: 'Build Full Cleanup preview' }))

    expect(await screen.findByText(/Full Cleanup is blocked until every agent is Ready or Exited/)).toBeInTheDocument()
    expect(screen.getByText(/Agent agent-working: AGENT_EXECUTION_NOT_IDLE/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete all proven-safe system files' })).toBeDisabled()
  })

  it('explains why an otherwise executable inspected plan is disabled', async () => {
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(false))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    vi.spyOn(api, 'getHousekeepingPlan').mockResolvedValue(inspectedPlan())

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    await screen.findByRole('heading', { name: 'Housekeeping' })
    fireEvent.click(screen.getByRole('button', { name: 'Build dry-run plan' }))
    await screen.findByText('logs:item')

    const execute = screen.getByRole('button', { name: 'Execute inspected plan safely' })
    expect(execute).toBeDisabled()
    expect(execute).toHaveAttribute('aria-describedby', 'housekeeping-execute-reason')
    expect(screen.getByText('Unlock operator changes to execute this inspected plan')).toBeInTheDocument()
  })

  it('fails closed with a visible reason for invalid or empty plans', async () => {
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(true))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    const getPlan = vi.spyOn(api, 'getHousekeepingPlan')
      .mockResolvedValueOnce(inspectedPlan({ plan_id: 'not-an-authority' }) as never)
      .mockResolvedValueOnce(inspectedPlan({ reclaimable_bytes: 0, candidates: [] }))

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    await screen.findByRole('heading', { name: 'Housekeeping' })
    fireEvent.click(screen.getByRole('button', { name: 'Build dry-run plan' }))
    expect(await screen.findByText('The inspected plan identity is invalid. Build and inspect a fresh plan.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Execute inspected plan safely' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Build dry-run plan' }))
    expect(await screen.findByText('This inspected plan has no safe actionable candidates')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Execute inspected plan safely' })).toBeDisabled()
  })

  it('retires stale and busy execution authority until a fresh plan is inspected', async () => {
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(true))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    vi.spyOn(api, 'getHousekeepingPlan').mockResolvedValue(inspectedPlan())
    const run = vi.spyOn(api, 'runHousekeeping')
      .mockRejectedValueOnce(new CaoApiError('Housekeeping plan changed', 'Build a fresh plan.', 409, 'HOUSEKEEPING_PLAN_CHANGED'))
      .mockRejectedValueOnce(new CaoApiError('Housekeeping is already running', 'Wait.', 423, 'HOUSEKEEPING_BUSY'))

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    await screen.findByRole('heading', { name: 'Housekeeping' })
    fireEvent.click(screen.getByRole('button', { name: 'Build dry-run plan' }))
    await screen.findByText('logs:item')
    fireEvent.click(screen.getByRole('button', { name: 'Execute inspected plan safely' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Run cleanup' }))
    expect(await screen.findByText(/inspected plan is stale/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Execute inspected plan safely' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Build dry-run plan' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Execute inspected plan safely' })).not.toBeDisabled())
    fireEvent.click(screen.getByRole('button', { name: 'Execute inspected plan safely' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Run cleanup' }))
    expect(await screen.findByText(/Another Housekeeping operation owns the canonical lock/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Execute inspected plan safely' })).toBeDisabled()
  })

  it('keeps the exact inspected plan through operator-status polling', async () => {
    const operatorPoll: { current: (() => void) | null } = { current: null }
    vi.spyOn(window, 'setInterval').mockImplementation(((handler: TimerHandler, timeout?: number) => {
      if (timeout === 15_000 && typeof handler === 'function') operatorPoll.current = handler as () => void
      return 1
    }) as typeof window.setInterval)
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    const operator = vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(true))
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue(housekeepingCapacity())
    const plan = inspectedPlan()
    vi.spyOn(api, 'getHousekeepingPlan').mockResolvedValue(plan)
    const run = vi.spyOn(api, 'runHousekeeping').mockResolvedValue({ ok: true, plan_id: plan.plan_id })

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    await screen.findByRole('heading', { name: 'Housekeeping' })
    fireEvent.click(screen.getByRole('button', { name: 'Build dry-run plan' }))
    await screen.findByText('logs:item')
    operatorPoll.current?.()
    await waitFor(() => expect(operator).toHaveBeenCalledTimes(2))
    expect(screen.getByText('logs:item')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Execute inspected plan safely' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Run cleanup' }))
    await waitFor(() => expect(run).toHaveBeenCalledWith('frequent', false, plan.plan_id))
  })

  it('presents a real Housekeeping report as structured operational evidence', async () => {
    vi.spyOn(api, 'getHousekeepingSettings').mockResolvedValue({
      schema_version: 1,
      policy: {
        logs: { enabled: true, compress_after_minutes: 1440, retain_minutes: 10080 },
        attachments: { enabled: true, retain_minutes: 10080 },
        ephemeral: { enabled: true }, browser_cache: { enabled: true, retain_minutes: 10080 },
        package_cache: { enabled: true }, releases: { enabled: true, retain_count: 2, retain_minutes: 10080 },
        backups: { enabled: false },
      },
      schedule: { frequent: '6h', weekly: 'Sun 04:00 UTC', pressure: 'on_red' },
    })
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({
      ok: false, final_status: 'failed', started_at: '2026-08-20T10:00:00Z', completed_at: '2026-08-20T10:00:02.5Z',
      duration_seconds: 2.5, freed_bytes: 1536, logs_compressed: 2, logs_deleted: 1,
      reclaimed_bytes_by_class: { logs: 1024, package_cache: 512 }, observed_disk_free_delta: 2048,
      attachments_deleted: 0, ephemeral_resources_removed: 1, browser_revisions_removed: 0,
      cache_pruned: 1,
      protected_resources: [{ canonical_identity: 'logs:/protected/current.log', category: 'logs', bytes: 256, reason: 'OPEN_BY_RUNTIME' }],
      execution_skips: [{ candidate: 'logs:/changed.log', reason_code: 'BECAME_ACTIVE' }],
      execution_failures: [{ reason_code: 'FINGERPRINT_CHANGED' }], warnings: ['metadata_unknown'],
      post_disk_state: { state: 'YELLOW', used_percent: 72, free_bytes: 12 * 1024 ** 3, total_bytes: 40 * 1024 ** 3 },
    })
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus())
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue({
      resource_state: 'YELLOW', reasons: [], resident_supervisors: { active: 1, limit: 5, available: 4, certain: true }, provider_executions: { active: 0, limit: 3, available: 3, certain: true }, work_contexts: { active: 0, limit: 2, available: 2, certain: true }, heavy_executions: { active: 0, limit: 1, available: 1, waiting: 0 }, memory: { available_mib: 1024, swap_total_mib: 0, swap_free_mib: 0 }, root_disk: { used_percent: 72, free_gib: 12 }, memory_pressure: { some_avg10: 0, full_avg10: 0 }, cpu_load: { one_minute: 0, cpu_count: 4 }, housekeeping: null,
    })

    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)

    expect((await screen.findAllByText('Failed')).length).toBeGreaterThan(0)
    expect(screen.getByText('2.5 seconds')).toBeInTheDocument()
    expect(screen.getByText('1.5 KiB')).toBeInTheDocument()
    expect(screen.getByTitle('logs')).toHaveTextContent('Logs')
    expect(screen.getByTitle('package_cache')).toHaveTextContent('Package cache')
    expect(screen.getByText('1 protected resource')).toBeInTheDocument()
    expect(screen.getByText('Protected resources')).toBeInTheDocument()
    expect(screen.getByText('Safety skips during execution')).toBeInTheDocument()
    expect(screen.getByText('Diagnostic warnings')).toBeInTheDocument()
    expect(screen.getByText('Execution failures')).toBeInTheDocument()
    expect(screen.getByText(/logs:\/changed\.log: BECAME_ACTIVE/)).toBeInTheDocument()
    expect(screen.getByText('FINGERPRINT_CHANGED')).toBeInTheDocument()
    expect(screen.getByText('metadata_unknown')).toBeInTheDocument()
    expect(screen.getByText('Raw report')).toBeInTheDocument()
  })

  it('renders About as product identity rather than General settings', () => {
    render(<ControlPlaneSettings section="about" navigate={() => {}} />)

    expect(screen.getByRole('heading', { name: 'ThreadCells' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Why it exists' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Principles' })).toBeInTheDocument()
    expect(screen.getByText('Subaev Ruslan')).toBeInTheDocument()
    expect(screen.getByText('Licensed under Apache-2.0')).toBeInTheDocument()
    expect(screen.getByText(BUILD_IDENTITY.version)).toBeInTheDocument()
    expect(screen.getByText(BUILD_IDENTITY.revision)).toBeInTheDocument()
    expect(screen.queryByText('Orchestration Capacity')).not.toBeInTheDocument()
    expect(screen.queryByText('Projects')).not.toBeInTheDocument()
  })

  it('uses one short-lived operator unlock without retaining the secret', async () => {
    const getStatus = vi.spyOn(api, 'getOperatorSession')
      .mockResolvedValueOnce(operatorStatus(false))
      .mockResolvedValue(operatorStatus(true))
    const login = vi.spyOn(api, 'createOperatorSession').mockResolvedValue({ authenticated: true })
    vi.spyOn(api, 'getProviderSettings').mockResolvedValue({ api_version: '1.0', entry_point_group: 'threadcells.provider_adapters.v1', adapters: [], configurations: [], load_failures: [] })
    render(<ControlPlaneSettings section="providers" navigate={() => {}} />)

    const input = await screen.findByLabelText('Operator secret') as HTMLInputElement
    const unlock = screen.getByRole('button', { name: /Unlock operator changes/ })
    fireEvent.change(input, { target: { value: 'A7!q' } })
    expect(unlock).toBeDisabled()
    fireEvent.change(input, { target: { value: 'A7!qz' } })
    fireEvent.click(unlock)
    await waitFor(() => expect(login).toHaveBeenCalledWith('A7!qz'))
    expect(input.value).toBe('')
    expect(getStatus).toHaveBeenCalled()
    expect(await screen.findByText(/Unlocked for this browser/)).toBeInTheDocument()
  })

  it('keeps failed operator sign-ins visible without reflecting secrets or stale requests', async () => {
    let completePoll!: (status: ReturnType<typeof operatorStatus>) => void
    const get = vi.spyOn(api, 'getOperatorSession')
      .mockResolvedValueOnce(operatorStatus(false))
      .mockImplementationOnce(() => new Promise(resolve => { completePoll = resolve }))
      .mockResolvedValueOnce(operatorStatus(false))
      .mockResolvedValue(operatorStatus(true))
    const create = vi.spyOn(api, 'createOperatorSession')
      .mockRejectedValueOnce(new Error('server echoed a synthetic passphrase'))
      .mockResolvedValueOnce({ authenticated: true })
    vi.spyOn(api, 'getProviderSettings').mockResolvedValue({ api_version: '1', adapters: [], configurations: [], load_failures: [], entry_point_group: 'test' })
    render(<ControlPlaneSettings section="providers" navigate={() => {}} />)
    const field = await screen.findByLabelText('Operator secret')
    fireEvent(document, new Event('visibilitychange'))
    expect(get).toHaveBeenCalledTimes(2)
    fireEvent.change(field, { target: { value: 'synthetic passphrase' } })
    fireEvent.submit(field.closest('form')!)
    expect(await screen.findByRole('alert')).toHaveTextContent('Operator authentication failed')
    expect(field).toHaveValue('')
    expect(screen.queryByText(/synthetic passphrase/)).toBeNull()
    fireEvent.change(field, { target: { value: 'synthetic passphrase' } })
    fireEvent.submit(field.closest('form')!)
    await screen.findByRole('button', { name: 'Lock now' })
    await act(async () => { completePoll(operatorStatus(false)) })
    expect(create).toHaveBeenCalledTimes(2)
    expect(screen.queryByLabelText('Operator secret')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('distinguishes a status outage and missing session cookie from an unconfigured verifier', async () => {
    vi.spyOn(api, 'getOperatorSession').mockRejectedValueOnce(new Error('offline')).mockResolvedValue(operatorStatus(false))
    vi.spyOn(api, 'createOperatorSession').mockResolvedValue({ authenticated: true })
    vi.spyOn(api, 'getProviderSettings').mockResolvedValue({ api_version: '1', adapters: [], configurations: [], load_failures: [], entry_point_group: 'test' })
    render(<ControlPlaneSettings section="providers" navigate={() => {}} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Operator authorization status is unavailable')
    expect(screen.queryByText(/Not configured/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Check operator access again' }))
    const field = await screen.findByLabelText('Operator secret')
    fireEvent.change(field, { target: { value: 'synthetic passphrase' } })
    fireEvent.submit(field.closest('form')!)
    expect(await screen.findByRole('alert')).toHaveTextContent('cookie settings')
    expect(field).toHaveValue('')
  })

  it('retries registry loads and keeps malformed JSON local with an actionable message', async () => {
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus())
    vi.spyOn(api, 'listRegistryProfiles').mockRejectedValueOnce(new Error('offline')).mockResolvedValue([])
    const validate = vi.spyOn(api, 'validateProfile')
    render(<ControlPlaneSettings section="profiles" navigate={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    await screen.findByText(/No profiles found/)
    fireEvent.click(screen.getByRole('button', { name: /Advanced import and validation/ }))
    fireEvent.change(screen.getByLabelText('Profile JSON'), { target: { value: '["synthetic"]' } })
    fireEvent.click(screen.getByRole('button', { name: 'Validate' }))
    expect(await screen.findByRole('dialog', { name: 'Result' })).toHaveTextContent('Enter a valid JSON object')
    expect(validate).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('recovers a failed housekeeping load without inventing a healthy disk when metrics are missing', async () => {
    vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operatorStatus(true))
    vi.spyOn(api, 'getHousekeepingSettings').mockRejectedValueOnce(new Error('offline')).mockResolvedValue(housekeepingSettings())
    vi.spyOn(api, 'getHousekeepingReport').mockResolvedValue({ status: 'never_run' })
    vi.spyOn(api, 'getHousekeepingHistory').mockResolvedValue({ items: [], next_before_id: null })
    vi.spyOn(api, 'getOrchestrationCapacity').mockRejectedValue(new Error('offline'))
    const update = vi.spyOn(api, 'updateHousekeepingSettings').mockResolvedValue(housekeepingSettings())
    render(<ControlPlaneSettings section="housekeeping" navigate={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    const save = await screen.findByRole('button', { name: 'Save policy and schedule' })
    expect(screen.queryByText('GREEN')).toBeNull()
    fireEvent.click(save)
    await screen.findByText('Cleanup policy and schedule saved')
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('explains unconfigured and expired operator states without exposing credentials', () => {
    const access = {
      status: { ...operatorStatus(), configured: false },
      loading: false,
      busy: false,
      expired: false,
      error: '',
      unlock: vi.fn(async () => true),
      lock: vi.fn(async () => {}),
      refresh: vi.fn(async () => {}),
    }
    const { rerender } = render(<OperatorAccessCard access={access} />)

    expect(screen.getByText(/Not configured/)).toBeInTheDocument()
    expect(screen.getByText('THREADCELLS_OPERATOR_VERIFIER_FILE')).toBeInTheDocument()
    expect(screen.queryByLabelText('Operator secret')).not.toBeInTheDocument()

    rerender(<OperatorAccessCard access={{ ...access, status: operatorStatus(), expired: true }} />)
    expect(screen.getByText(/Authorization expired/)).toBeInTheDocument()
    expect(screen.getByLabelText('Operator secret')).toHaveAttribute('autocomplete', 'new-password')
    expect(screen.getByLabelText('Operator secret')).toHaveAttribute('minlength', '5')
  })

  it('distinguishes an invalid configured verifier without exposing its path', () => {
    const access = {
      status: { ...operatorStatus(), configured: false, configuration_state: 'invalid' as const },
      loading: false,
      busy: false,
      expired: false,
      error: '',
      unlock: vi.fn(async () => true),
      lock: vi.fn(async () => {}),
      refresh: vi.fn(async () => {}),
    }

    render(<OperatorAccessCard access={access} />)

    expect(screen.getByText(/verifier reference is present but cannot be used safely/i)).toBeInTheDocument()
    expect(screen.queryByText(/operator-verifier\.json/)).not.toBeInTheDocument()
  })
})
