import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react'
import { api, OperatorSessionStatus } from '../api'
import { useI18n, type TranslationKey } from '../i18n'

export type OperatorAccess = {
  status: OperatorSessionStatus | null
  loading: boolean
  busy: boolean
  expired: boolean
  error: string
  unlock: (secret: string) => Promise<boolean>
  lock: () => Promise<void>
  refresh: () => Promise<void>
}

export function useOperatorAccess(): OperatorAccess {
  const { t } = useI18n()
  const [status, setStatus] = useState<OperatorSessionStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [expired, setExpired] = useState(false)
  const [error, setError] = useState<TranslationKey | null>(null)
  const wasAuthenticated = useRef(false)
  const request = useRef(0)
  const changing = useRef(false)

  const checkStatus = useCallback(async () => {
    const id = ++request.current
    try {
      const next = await api.getOperatorSession()
      if (id !== request.current) return null
      if (next.authenticated || !next.configured) setExpired(false)
      else if (wasAuthenticated.current) setExpired(true)
      wasAuthenticated.current = next.authenticated
      setStatus(next)
      // An ordinary poll should not erase an unsuccessful sign-in.
      setError(previous => previous === 'operator.statusUnavailable' ||
        (next.authenticated && previous !== 'operator.revokeFailed') ||
        (!next.authenticated && previous === 'operator.revokeFailed') ? null : previous)
      return next
    } catch {
      if (id === request.current) {
        setStatus(null)
        setError('operator.statusUnavailable')
      }
      return null
    } finally {
      if (id === request.current) setLoading(false)
    }
  }, [])

  const refresh = useCallback(async () => {
    if (!changing.current) await checkStatus()
  }, [checkStatus])

  useEffect(() => {
    void refresh()
    const poll = () => { if (document.visibilityState === 'visible') void refresh() }
    const timer = window.setInterval(poll, 15_000)
    document.addEventListener('visibilitychange', poll)
    return () => {
      request.current++
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [refresh])

  const changeAccess = async (secret?: string) => {
    if (changing.current) return false
    changing.current = true
    // Ignore status responses which started before this cookie change.
    request.current++
    setBusy(true)
    setError(null)
    const unlocking = secret !== undefined
    try {
      if (unlocking) await api.createOperatorSession(secret)
      else {
        await api.deleteOperatorSession()
        wasAuthenticated.current = false
        setExpired(false)
      }
      const next = await checkStatus()
      if (!next) return false
      if (next.authenticated === unlocking) return true
      setError(unlocking ? 'operator.sessionMissing' : 'operator.revokeFailed')
      return false
    } catch {
      // Do not render errors which may reflect the secret or verifier path.
      const next = await checkStatus()
      if (next) setError(unlocking ? 'operator.authenticationFailed' : 'operator.revokeFailed')
      return false
    } finally {
      changing.current = false
      setBusy(false)
    }
  }

  return {
    status, loading, busy, expired, error: error ? t(error) : '',
    unlock: (secret: string) => changeAccess(secret),
    lock: async () => { await changeAccess() },
    refresh,
  }
}

export function OperatorAccessCard({ access, compact = false, onUnlocked }: { access: OperatorAccess; compact?: boolean; onUnlocked?: () => void }) {
  const { t, tp } = useI18n()
  const [secret, setSecret] = useState('')
  const heading = useId()
  const help = useId()
  const input = useRef<HTMLInputElement>(null)
  const lockButton = useRef<HTMLButtonElement>(null)
  const status = access.status
  const canSubmit = !access.busy && Array.from(secret).length >= 5
  const minutes = status ? Math.max(1, Math.ceil(status.expires_in_seconds / 60)) : 0

  useEffect(() => {
    if (!status?.configured || status.authenticated) setSecret('')
  }, [status?.configured, status?.authenticated])

  const submit = async () => {
    if (!canSubmit) return
    setSecret('')
    const unlocked = await access.unlock(secret)
    window.requestAnimationFrame(() => {
      if (unlocked && onUnlocked) onUnlocked()
      else (unlocked ? lockButton : input).current?.focus()
    })
  }

  return <section aria-labelledby={heading} className={`min-w-0 rounded-xl border [overflow-wrap:anywhere] ${compact ? 'p-3' : 'p-4'} ${status?.authenticated ? 'border-emerald-700/50 bg-emerald-950/20' : 'border-gray-700/60 bg-gray-800/60'}`}>
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <div className={`shrink-0 rounded-lg p-2 ${status?.authenticated ? 'bg-emerald-500/15 text-emerald-300' : 'bg-gray-900 text-gray-400'}`}>
          {status?.authenticated ? <ShieldCheck size={18} aria-hidden="true" /> : <LockKeyhole size={18} aria-hidden="true" />}
        </div>
        <div className="min-w-0">
          <h2 id={heading} className="text-sm font-semibold text-gray-100">{t('operator.title')}</h2>
          <div aria-live="polite" className="mt-1 text-sm leading-5 text-gray-300">
            {access.loading ? t('operator.checking') : !status ? null : !status.configured
              ? <p className="text-amber-200">{status.configuration_state === 'invalid' ? t('operator.invalidVerifier') : <>
                {t('operator.notConfiguredBefore')} <code className="text-xs">{status.verifier_reference || 'THREADCELLS_OPERATOR_VERIFIER_FILE'}</code> {t('operator.notConfiguredAfter')}
              </>}</p>
              : status.authenticated ? <p className="text-emerald-200">{tp('operator.unlocked', minutes)}</p>
              : access.expired ? <p className="text-amber-200">{t('operator.expired')}</p>
              : t('operator.locked', { count: Math.round(status.session_ttl_seconds / 60) })}
          </div>
          <a href="/docs/operator-authorization" className="inline-flex min-h-11 items-center text-xs text-emerald-300 underline underline-offset-2">{t('operator.details')}</a>
        </div>
      </div>
      {status?.authenticated && <button type="button" ref={lockButton} disabled={access.busy}
        onClick={() => void access.lock().then(() => window.requestAnimationFrame(() => input.current?.focus()))}
        className="min-h-11 shrink-0 rounded-lg border border-emerald-700/50 px-3 text-sm text-emerald-200 disabled:opacity-40">{t('operator.lockNow')}</button>}
    </div>
    {status?.configured && !status.authenticated && <>
      <form onSubmit={event => { event.preventDefault(); void submit() }} className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-sm text-gray-300">{t('operator.secret')}
          <input ref={input} aria-describedby={help} type="password" autoComplete="new-password" minLength={5} maxLength={4096}
            disabled={access.busy} value={secret} onChange={event => setSecret(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border border-gray-700 bg-gray-950 px-3 text-base text-gray-100 focus:border-emerald-500" />
        </label>
        <button type="submit" disabled={!canSubmit} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-gray-700 disabled:text-gray-300">
          <KeyRound size={15} aria-hidden="true" />{access.busy ? t('operator.unlocking') : t('operator.unlock')}
        </button>
      </form>
      <p id={help} className="mt-2 text-xs leading-5 text-gray-400">{t('operator.secretHelp')}</p>
    </>}
    {access.error && <p role="alert" className="mt-2 text-sm text-red-300">{access.error}</p>}
    {!access.loading && !status && <button type="button" disabled={access.busy} onClick={() => void access.refresh()} className="mt-2 min-h-11 rounded-lg border border-gray-600 px-3 text-sm text-gray-100">{t('operator.retry')}</button>}
  </section>
}
