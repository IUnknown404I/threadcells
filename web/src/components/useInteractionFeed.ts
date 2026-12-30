import { useCallback, useEffect, useRef, useState } from 'react'
import { api, isScopeUnavailable, type InteractionItem, type InteractionMode, type InteractionPage } from '../api'

interface Options {
  sessionId: string
  terminalId?: string
  mode: InteractionMode
  enabled: boolean
  query?: string
  interactionType?: InteractionItem['interaction_type']
}

// Each tab owns its cursor, error and request. Background queue refreshes must
// never replace a history search or discard pages while the user reads them.
export function useInteractionFeed({ sessionId, terminalId, mode, enabled, query, interactionType }: Options) {
  const [page, setPage] = useState<InteractionPage | null>(null)
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const extended = useRef(false)

  const invalidate = useCallback(() => {
    controller.current?.abort()
    controller.current = null
    extended.current = false
    setLoading(false)
    setPage(null)
    setUnavailable(true)
    setError(true)
  }, [])

  const load = useCallback(async (cursor?: string, background = false) => {
    if (controller.current && background) return
    controller.current?.abort()
    const request = new AbortController()
    controller.current = request
    if (!background) setLoading(true)
    try {
      const next = await api.listInteractions({
        sessionId, terminalId, mode, limit: 20, cursor, query, interactionType,
      }, request.signal)
      if (request.signal.aborted) return
      extended.current = Boolean(cursor)
      setPage(previous => {
        if (!cursor || !previous) return next
        const items = new Map(previous.items.map(item => [item.id, item]))
        for (const item of next.items) items.set(item.id, item)
        return { ...next, items: Array.from(items.values()) }
      })
      setError(false)
      setUnavailable(false)
    } catch (reason) {
      if (request.signal.aborted) return
      if (isScopeUnavailable(reason)) invalidate()
      else setError(true)
    } finally {
      if (controller.current === request) {
        controller.current = null
        setLoading(false)
      }
    }
  }, [sessionId, terminalId, mode, query, interactionType, invalidate])

  useEffect(() => {
    setPage(null)
    setError(false)
    setUnavailable(false)
    extended.current = false
    if (!enabled) return
    void load()
    return () => {
      controller.current?.abort()
      controller.current = null
    }
  }, [enabled, load])

  useEffect(() => {
    if (!enabled || mode !== 'current') return
    const refresh = () => {
      if (document.visibilityState === 'visible' && !extended.current) void load(undefined, true)
    }
    const timer = window.setInterval(refresh, 5000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [enabled, load, mode])

  return { page, loading, error, unavailable, load, invalidate, extended: extended.current }
}
