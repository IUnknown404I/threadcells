import { useEffect, useRef, useState } from 'react'
import { ShieldAlert, X } from 'lucide-react'
import { AgentProfileInfo, AgentSummary, ProviderInfo, RecoveryTakeoverCapability, RecoveryTakeoverPreview, api } from '../api'
import { useI18n } from '../i18n'
import { providerIsAvailable, providerSelectOption } from '../providerAvailability'
import { sessionDisplayName } from '../sessionDisplayName'
import { useStore } from '../store'
import { lifecycleBadgeStatus, statusTranslationKey } from './StatusBadge'
import { CustomSelect } from './CustomSelect'
import { ProfilePicker } from './ProfilePicker'
import { useDialogFocus } from './useDialogFocus'
import { useOperatorAccess } from './OperatorAccess'

function defaultProvider(providers: ProviderInfo[]): string {
  return providers.find(provider => provider.name === 'codex' && providerIsAvailable(provider))?.name
    || providers.find(providerIsAvailable)?.name
    || 'codex'
}

export function RecoveryTakeoverAction({
  agent,
  capability,
  onCompleted,
  className,
  iconOnly = false,
}: {
  agent: AgentSummary
  capability?: RecoveryTakeoverCapability
  onCompleted: () => void
  className: string
  iconOnly?: boolean
}) {
  const { t } = useI18n()
  const { showSnackbar } = useStore()
  const operatorAccess = useOperatorAccess()
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState<RecoveryTakeoverPreview | null>(null)
  const [profiles, setProfiles] = useState<AgentProfileInfo[]>([])
  const [providers, setProviders] = useState<ProviderInfo[]>([])
  const [profile, setProfile] = useState('critical_sol_xhigh_owner')
  const [provider, setProvider] = useState('codex')
  const [confirmed, setConfirmed] = useState(false)
  const [inspecting, setInspecting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [optionsState, setOptionsState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const generation = useRef(0)
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let disposed = false
    setOptionsState('loading')
    void Promise.all([api.listProfiles(), api.listProviders()]).then(([nextProfiles, nextProviders]) => {
      if (disposed) return
      const owners = nextProfiles.filter(item => item.owner_authorization_required)
      setProfiles(owners)
      setProfile(owners.find(item => item.name === 'critical_sol_xhigh_owner')?.name || owners[0]?.name || '')
      setOptionsState('ready')
      setProviders(nextProviders)
      setProvider(defaultProvider(nextProviders))
    }).catch(() => {
      if (!disposed) {
        setOptionsState('error')
        setProfiles([])
        setProviders([])
      }
    })
    return () => { disposed = true }
  }, [open, attempt])

  useEffect(() => {
    // Ignore late previews and grants after the associated card disappears.
    return () => { generation.current++ }
  }, [agent.id])

  useEffect(() => {
    if (capability?.eligible === true) return
    // A reconciliation can revoke a previously visible capability while the
    // dialog is open. Drop every client-side preview/confirmation so a later
    // eligible generation cannot revive stale authority in the UI.
    generation.current++
    setInspecting(false)
    setOpen(false)
    setPreview(null)
    setConfirmed(false)
    setError(null)
  }, [capability?.eligible])

  const close = () => {
    if (submitting) return
    generation.current++
    setInspecting(false)
    setOpen(false)
    setPreview(null)
    setConfirmed(false)
    setError(null)
  }

  useDialogFocus(dialogRef, closeButton, open && capability?.eligible === true, submitting ? undefined : close)
  useEffect(() => {
    if (operatorAccess.status?.authenticated) return
    generation.current++
    setInspecting(false)
    setPreview(null)
    setConfirmed(false)
  }, [operatorAccess.status?.authenticated])

  if (capability?.eligible !== true) return null
  const allowed = Boolean(operatorAccess.status?.authenticated && !operatorAccess.loading && optionsState === 'ready'
    && profiles.some(item => item.name === profile)
    && providers.some(item => item.name === provider && providerIsAvailable(item)))

  const openDialog = () => {
    setPreview(null)
    setProfile('critical_sol_xhigh_owner')
    setProvider(defaultProvider(providers))
    setConfirmed(false)
    setError(null)
    setOpen(true)
  }

  const inspect = async () => {
    if (!operatorAccess.status?.authenticated || inspecting) return
    const ticket = ++generation.current
    setInspecting(true)
    setError(null)
    try {
      const result = await api.getRecoveryTakeoverPreview(agent.id)
      if (generation.current === ticket) setPreview(result)
    } catch (reason) {
      if (generation.current === ticket) setError(reason instanceof Error ? reason.message : t('agents.recoverFailed'))
    } finally {
      if (generation.current === ticket) setInspecting(false)
    }
  }

  const submit = async () => {
    if (!allowed || !preview?.eligible || !preview.terminal || !confirmed || submitting) return
    if (preview.terminal.id !== agent.id || preview.terminal.session_id !== agent.session_id) {
      setConfirmed(false)
      setPreview(null)
      setError(t('agents.recoverFailed'))
      return
    }
    const ticket = generation.current
    setSubmitting(true)
    setError(null)
    try {
      const ownerGrant = await api.createXHighGrant({
        agent_profile: profile,
        provider,
        project_id: preview.terminal.project_id,
        launch_mode: 'recovery_takeover',
        target_terminal_id: agent.id,
        expected_authority_generation: preview.terminal.writer_authority_generation,
        expected_runtime_generation: preview.terminal.runtime_generation,
        confirmed: true,
      })
      if (ticket !== generation.current) return
      const takeover = await api.createRecoveryTakeover(agent.id, {
        request_id: crypto.randomUUID(),
        expected_authority_generation: preview.terminal.writer_authority_generation,
        expected_runtime_generation: preview.terminal.runtime_generation,
        agent_profile: profile,
        provider,
        owner_grant_launch_id: ownerGrant.launch_id,
      }, ownerGrant)
      if (takeover.state !== 'completed') {
        throw new Error(t('agents.recoverPending', { state: takeover.state }))
      }
      showSnackbar({ type: 'success', message: t('agents.recoverSucceeded', { id: takeover.new_terminal_id }) })
      setOpen(false)
      onCompleted()
    } catch (reason) {
      if (ticket !== generation.current) return
      setPreview(null)
      setConfirmed(false)
      setError(reason instanceof Error ? reason.message : t('agents.recoverFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  return <>
    <button type="button" onClick={openDialog} className={className} data-tip={t('agents.recoverTitle')} aria-label={iconOnly ? t('agents.recoverTakeover') : undefined}>
      <ShieldAlert size={14}/>{!iconOnly && t('agents.recoverTakeover')}
    </button>
    {open && <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={close}/>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="recovery-takeover-title" className="relative max-h-[calc(100dvh-1.5rem)] w-full min-w-0 max-w-2xl overflow-y-auto overscroll-contain [overflow-wrap:anywhere] rounded-2xl border border-indigo-700/60 bg-gray-900 shadow-2xl shadow-black/60">
        <div className="flex items-start justify-between gap-3 border-b border-gray-700/60 p-4 sm:p-5">
          <div className="min-w-0"><h3 id="recovery-takeover-title" className="text-base font-semibold text-gray-100">{t('agents.recoverTitle')}</h3><p className="mt-1 text-xs text-gray-400">{t('agents.recoverHelp')}</p></div>
          <button type="button" ref={closeButton} aria-label={t('common.close')} disabled={submitting} onClick={close} className="min-h-11 min-w-11 rounded-lg text-gray-400 hover:bg-gray-800 hover:text-gray-100 disabled:opacity-40"><X className="mx-auto" size={18}/></button>
        </div>
        <div className="space-y-4 p-4 sm:p-5">
          <dl className="grid gap-3 rounded-xl border border-gray-700/50 bg-gray-950/50 p-3 text-xs sm:grid-cols-2">
            <div><dt className="text-gray-400">{t('agents.terminalId')}</dt><dd className="mt-1 break-all font-mono text-gray-200">{agent.id}</dd></div>
            <div><dt className="text-gray-400">{t('statistics.session')}</dt><dd className="mt-1 break-all text-gray-200">{sessionDisplayName(agent.session_name)}</dd></div>
            <div><dt className="text-gray-400">{t('common.project')}</dt><dd className="mt-1 break-all text-gray-200">{agent.project_name || agent.projectId}</dd></div>
            <div><dt className="text-gray-400">{t('agents.status')}</dt><dd className="mt-1 text-gray-200">{t(statusTranslationKey(lifecycleBadgeStatus(agent.workflow_state, agent.activity, agent.lifecycle, agent.execution_state)))}</dd></div>
            <div className="sm:col-span-2"><dt className="text-gray-400">{t('agents.recoverWorktree')}</dt><dd className="mt-1 break-all font-mono text-gray-200">{agent.launch_worktree}</dd></div>
          </dl>

          {!preview && <div className="rounded-xl border border-amber-700/50 bg-amber-950/20 p-3">
            {!operatorAccess.loading && !operatorAccess.status?.authenticated && <p className="text-sm leading-5 text-amber-100">{t('agents.recoverOperatorLogin')} <a className="font-medium underline underline-offset-2" href="/settings">{t('nav.settings')}</a></p>}
            <button type="button" onClick={inspect} disabled={!operatorAccess.status?.authenticated || inspecting || operatorAccess.loading} className="mt-3 min-h-11 w-full rounded-lg bg-indigo-700 px-4 text-sm font-medium text-white hover:bg-indigo-600 disabled:opacity-40">{inspecting || operatorAccess.loading ? t('common.loading') : t('agents.recoverInspect')}</button>
          </div>}

          {preview && <>
            <div role="status" className={`rounded-xl border p-3 text-sm ${preview.eligible ? 'border-emerald-700/50 bg-emerald-950/20 text-emerald-200' : 'border-red-700/50 bg-red-950/30 text-red-200'}`}>{preview.eligible ? t('agents.recoverEligible') : t('agents.recoverBlocked', { reason: preview.reason_code || t('status.unknown') })}</div>
            <div className="rounded-xl border border-gray-700/50 bg-gray-950/50 p-3 text-sm"><p className="text-gray-400">{t('agents.recoverWorktree')}</p><p className="mt-1 text-gray-200">{preview.worktree?.state === 'dirty' ? t('agents.recoverDirty') : preview.worktree?.state === 'clean' ? t('agents.recoverClean') : t('agents.recoverUnknown')}</p></div>
            {preview.eligible && <>
              {optionsState === 'loading' && <p role="status" className="text-sm text-gray-300">{t('common.loading')}</p>}
              {optionsState === 'error' && <div role="alert" className="rounded-xl bg-amber-950/50 p-3 text-sm text-amber-200">
                {t('agents.recoverOptionsFailed')}
                <button type="button" className="min-h-11 px-2 font-semibold underline" onClick={() => setAttempt(value => value + 1)}>{t('common.retry')}</button>
              </div>}
              {optionsState === 'ready' && <fieldset disabled={submitting} className="min-w-0 space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <p className="mb-1 text-sm text-gray-300">{t('common.provider')}</p>
                    <CustomSelect value={provider} onChange={next => { setProvider(next); setConfirmed(false) }}
                      placeholder={t('common.selectProvider')} options={providers.map(item => providerSelectOption(item, t))}/>
                  </div>
                  <div className="min-w-0">
                    <p className="mb-1 text-sm text-gray-300">{t('agents.agentProfile')}</p>
                    <ProfilePicker value={profile} onChange={next => { setProfile(next); setConfirmed(false) }} profiles={profiles} disabled={!profiles.length}/>
                  </div>
                </div>
                {!providers.some(providerIsAvailable) && <p role="alert" className="text-sm text-amber-300">{t('flows.noProvider')}</p>}
                {!profiles.length && <p role="alert" className="text-sm text-amber-300">{t('agents.recoverNoProfile')}</p>}
                <div className="rounded-xl border border-red-700/50 bg-red-950/20 p-3 text-sm text-red-100">
                  <p>{t('agents.recoverConsequence')}</p>
                  <label className="mt-3 flex min-h-11 items-center gap-3">
                    <input aria-label={t('agents.recoverConfirmAria')} type="checkbox" className="size-5 shrink-0" checked={confirmed}
                      disabled={!allowed} onChange={event => setConfirmed(event.target.checked)}/>{t('agents.recoverConfirm')}
                  </label>
                </div>
                <button type="button" onClick={submit} disabled={!allowed || !confirmed || !preview.terminal || submitting}
                  className="min-h-11 w-full rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600 disabled:opacity-50">
                  {t(submitting ? 'agents.recovering' : 'agents.recoverSubmit')}
                </button>
              </fieldset>}
            </>}
          </>}
          {error && <div role="alert" className="whitespace-pre-line rounded-lg border border-red-700/50 bg-red-950/40 px-3 py-2 text-sm text-red-300">{error}</div>}
        </div>
      </div>
    </div>}
  </>
}
