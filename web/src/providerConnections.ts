import { useCallback, useEffect, useRef, useState } from 'react'
import { api, CONNECTION_IDS, type ConnectionId, type ProviderConnection, type ProviderConnections } from './api'
import { providerIsAvailable } from './providerAvailability'
import type { TranslationKey } from './i18n'

export function connectedAdapter(id: string): id is ConnectionId {
  return CONNECTION_IDS.some(candidate => candidate === id)
}

export function usesDeepSeekKey(id: ConnectionId) {
  return id === 'deepseek_harness' || id === 'deepseek_api'
}

export function connectionStatus(connection: ProviderConnection): TranslationKey {
  const { adapter_id, runtime, api_key_configured } = connection
  if (adapter_id === 'model_api') return connection.models.length ? 'models.ready' : 'models.add'
  if (runtime.reason_code === 'KIMI_MCP_LINUX_ONLY') return 'connections.linuxOnly'
  if (runtime.state === 'disabled') return 'provider.configurationDisabled'
  if (!runtime.installed && adapter_id !== 'deepseek_api') return 'connections.missing'
  if (usesDeepSeekKey(adapter_id) && !api_key_configured) return 'connections.keyRequired'
  if (runtime.availability === 'INSTALLED_NOT_AUTHENTICATED') {
    return usesDeepSeekKey(adapter_id) ? 'connections.verifyKey' : 'connections.loginRequired'
  }
  if (runtime.availability === 'INSTALLED_BUT_UNHEALTHY') return 'connections.unhealthy'
  if (runtime.availability === 'UNKNOWN' && !usesDeepSeekKey(adapter_id)) return 'connections.unverifiedLogin'
  if (runtime.availability === 'UNKNOWN') return 'connections.unverified'
  return providerIsAvailable(runtime) ? 'connections.ready' : 'connections.unverified'
}

export function canLaunch(connection: ProviderConnection) {
  if (connection.adapter_id === 'model_api') return connection.models.length > 0 && providerIsAvailable(connection.runtime)
  return providerIsAvailable(connection.runtime) && connection.runtime.state !== 'disabled'
    && (!usesDeepSeekKey(connection.adapter_id) || Boolean(connection.api_key_configured))
}

export function connectedFirst(items: ProviderConnection[]) {
  const rank = (item: ProviderConnection) => ['connections.ready','models.ready'].includes(connectionStatus(item)) ? 0
    : canLaunch(item) ? 1 : item.runtime.installed && item.runtime.state !== 'incompatible' ? 2 : 3
  return [...items].sort((a, b) => rank(a) - rank(b))
}

export function useProviderConnections(enabled = true) {
  const [data, setData] = useState<ProviderConnections>()
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const generation = useRef(0)
  const reload = useCallback(async (verified?: ProviderConnection) => {
    const request = ++generation.current
    setState('loading')
    try {
      const next = await api.getProviderConnections()
      if (request !== generation.current) return
      // A catalog refresh syncs both DeepSeek adapters, but never returns a private balance.
      const providers = next.providers.filter(item => connectedAdapter(item.adapter_id)).map(item =>
        verified?.limits && item.key_source === verified.key_source && item.api_key_configured
          && usesDeepSeekKey(item.adapter_id) && item.runtime.availability === 'INSTALLED_AND_READY'
          ? { ...item, limits: verified.limits }
          : item,
      )
      if (!providers.length) throw new Error()
      setData({ ...next, providers: connectedFirst(providers) })
      setState('ready')
    } catch {
      if (request === generation.current) setState('error')
    }
  }, [])
  useEffect(() => {
    if (enabled) void reload()
    else {
      setData(undefined)
      setState('loading')
    }
    return () => { generation.current++ }
  }, [enabled, reload])

  const replace = (item: ProviderConnection) => {
    generation.current++
    setState('ready')
    setData(previous => previous && {
      ...previous,
      providers: connectedFirst(previous.providers.map(entry => entry.adapter_id === item.adapter_id ? item : entry)),
    })
  }
  return { data, state, reload, replace }
}
