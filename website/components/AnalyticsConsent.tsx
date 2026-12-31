'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { analyticsCopy } from '@/components/analytics-copy'
import { Check, X } from '@/components/Icons'
import { locales, type Locale } from '@/lib/locales'
import './analytics-consent.css'

const measurementId = 'G-WWBZSZ4N7T'
const consentKey = 'threadcells.analytics-consent.v1'
const analyticsCookieName = /^(?:_ga(?:_.+)?|_gid|_gat(?:_.+)?|_gac_.+)$/

declare global {
  interface Window {
    __threadcellsAnalyticsStarted?: boolean
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

type Consent = 'accepted' | 'declined' | null

const isProduction = () => process.env.NODE_ENV === 'production'
const serverAnalytics = () => false

function analyticsIsAllowedHere() {
  // A static export is also built in CI and previewed from arbitrary hosts. Only
  // the canonical Pages host can send production analytics.
  return isProduction() && window.location.hostname === 'iunknown404i.github.io'
}

function localeForPathname(pathname: string): Locale {
  const locale = pathname.split('/').filter(Boolean)[0]
  return locales.includes(locale as Locale) ? locale as Locale : 'en'
}

function pageLocation() {
  // GA should receive the public route, never a query or fragment that could
  // contain sensitive values. Hash navigation is not a separate page view.
  return `${window.location.origin}${window.location.pathname}`
}

function readConsent(): Consent {
  try {
    const value = window.localStorage.getItem(consentKey)
    return value === 'accepted' || value === 'declined' ? value : null
  } catch {
    return null
  }
}

function clearAnalyticsCookies() {
  const names = document.cookie
    .split(';')
    .map(cookie => cookie.slice(0, cookie.indexOf('=')).trim())
    .filter(name => analyticsCookieName.test(name))
  if (names.length === 0) return
  const labels = window.location.hostname.split('.').filter(Boolean)
  const domains = new Set<string | null>([null, window.location.hostname])
  for (let index = 0; index < labels.length - 1; index += 1) {
    domains.add(`.${labels.slice(index).join('.')}`)
  }
  const expiry = 'Thu, 01 Jan 1970 00:00:00 GMT'
  for (const name of names) {
    for (const domain of domains) {
      const domainAttribute = domain ? `; Domain=${domain}` : ''
      document.cookie = `${name}=; Path=/; Max-Age=0; Expires=${expiry}; SameSite=Lax${domainAttribute}`
    }
  }
}

function subscribeToConsent(onChange: () => void) {
  window.addEventListener('storage', onChange)
  return () => window.removeEventListener('storage', onChange)
}

function startAnalytics(consent: Consent) {
  if (!analyticsIsAllowedHere() || window.__threadcellsAnalyticsStarted) return
  window.__threadcellsAnalyticsStarted = true
  window.dataLayer = window.dataLayer || []
  // Google Tag consumes its command queue as Arguments objects, matching the
  // canonical gtag snippet. Plain arrays load the library but do not dispatch.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer?.push(arguments)
  }
  // This must precede config. A saved choice is applied before config; a new
  // visitor still starts denied and receives only the cookieless page signal.
  window.gtag('consent', 'default', {
    analytics_storage: consent === 'accepted' ? 'granted' : 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  })
  window.gtag('js', new Date())
  // Config emits the only logical page view for this full static-page load.
  // Consent updates below deliberately do not invoke config again.
  window.gtag('config', measurementId, { page_location: pageLocation() })
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`
  script.dataset.threadcellsAnalytics = measurementId
  document.head.append(script)
}

function PrivacyMark() {
  return (
    <svg className="privacy-mark" width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth=".8">
        <circle cx="32" cy="32" r="30" opacity=".26" strokeDasharray="1 3" />
        <circle cx="32" cy="32" r="26" opacity=".28" />
        <path d="M6 32A26 26 0 0 1 32 6M58 32A26 26 0 0 1 32 58" />
      </g>
      <circle cx="6" cy="32" r="2" fill="currentColor" />
      <circle cx="58" cy="32" r="2" fill="#70f7ea" />
      <path d="m32 14 15 6v11c0 9-7 15-15 20-8-5-15-11-15-20V20Z" fill="currentColor" fillOpacity=".1" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M26 36v-5m6 5V25m6 11v-8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function AnalyticsConsent() {
  const [consentVersion, setConsentVersion] = useState(0)
  const [sessionChoice, setSessionChoice] = useState<Consent>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const settings = useRef<HTMLDialogElement>(null)
  const currentConsent = useCallback(() => {
    void consentVersion
    return readConsent()
  }, [consentVersion])
  const savedChoice = useSyncExternalStore(subscribeToConsent, currentConsent, () => null)
  const consent = sessionChoice ?? savedChoice
  const enabled = useSyncExternalStore(subscribeToConsent, analyticsIsAllowedHere, serverAnalytics)
  const locale = localeForPathname(usePathname())
  const copy = analyticsCopy[locale]

  useEffect(() => {
    if (!enabled) return
    // The server snapshot is deliberately null. Re-read the client authority
    // before the one guarded config call so a saved Allow is granted before
    // config instead of being downgraded to the hydration default.
    const effectiveConsent = sessionChoice ?? readConsent()
    if (effectiveConsent !== 'accepted') clearAnalyticsCookies()
    startAnalytics(effectiveConsent)
    if (window.gtag) {
      window.gtag('consent', 'update', {
        analytics_storage: effectiveConsent === 'accepted' ? 'granted' : 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      })
    }
  }, [consent, enabled, sessionChoice])

  useEffect(() => {
    const dialog = settings.current
    if (!dialog) return
    if (settingsOpen && !dialog.open) dialog.showModal()
    if (!settingsOpen && dialog.open) dialog.close()
  }, [settingsOpen])

  const save = (next: Exclude<Consent, null>) => {
    try {
      window.localStorage.setItem(consentKey, next)
      setSessionChoice(null)
    } catch {
      setSessionChoice(next)
    }
    setConsentVersion(version => version + 1)
    if (next === 'declined') clearAnalyticsCookies()
    startAnalytics(next)
    window.gtag?.('consent', 'update', {
      analytics_storage: next === 'accepted' ? 'granted' : 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    })
    setSettingsOpen(false)
  }

  if (!enabled) return null

  const actions = (
    <div className="consent-actions">
      {(['declined', 'accepted'] as const).map(value => (
        <button
          key={value}
          type="button"
          className={value === 'declined' ? 'consent-button consent-button-secondary' : 'consent-button'}
          aria-current={consent === value ? 'true' : undefined}
          onClick={() => save(value)}
        >
          {consent === value && <Check size={16} />}
          {value === 'declined' ? copy.decline : copy.allow}
        </button>
      ))}
    </div>
  )

  return (
    <>
      {consent === null ? (
        <section className="consent-banner" role="dialog" aria-labelledby="analytics-consent-title" aria-describedby="analytics-consent-copy">
          <PrivacyMark />
          <div className="consent-heading">
            <h2 id="analytics-consent-title">{copy.title}</h2>
            <button className="consent-link" type="button" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}>
              {copy.details}
              <svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" fill="none" strokeWidth="1.6" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>
            </button>
          </div>
          <p id="analytics-consent-copy">{copy.text}</p>
          {actions}
        </section>
      ) : null}
      <button className="privacy-settings" type="button" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
          <path d="M1 5h3m4 0h7M1 11h7m4 0h3"/><circle cx="6" cy="5" r="2"/><circle cx="10" cy="11" r="2"/>
        </svg>
        {copy.settings}
      </button>
      <dialog ref={settings} className="privacy-dialog" aria-labelledby="privacy-dialog-title" aria-describedby="privacy-notice" onClose={() => setSettingsOpen(false)}>
        <div className="privacy-header">
          <PrivacyMark />
          <div>
            <span className="privacy-kicker">{copy.privacyKicker}</span>
            <h2 id="privacy-dialog-title">{copy.choice}</h2>
          </div>
          <button className="privacy-close" type="button" aria-label={copy.close} onClick={() => setSettingsOpen(false)}><X size={19} /></button>
        </div>
        <p id="privacy-notice">{copy.notice}</p>
        {actions}
      </dialog>
    </>
  )
}
