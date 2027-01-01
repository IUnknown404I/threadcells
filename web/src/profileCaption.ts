import type { AgentProfileInfo } from './api'
import type { TranslationKey } from './i18n'

export const builtinRoles = ['supervisor', 'developer', 'reviewer', 'architect', 'frontend', 'investigator'] as const
type Role = typeof builtinRoles[number]
type Translate = (key: TranslationKey) => string
type Profile = { name?: string; display_name?: string; profile_id?: string; description?: string | null; source?: string; built_in?: boolean }

export function builtinRole(profile: Profile): Role | undefined {
  if (!(profile.built_in ?? profile.source === 'built-in')) return undefined
  return builtinRoles.find(role => role === (profile.name ?? profile.profile_id))
}

export function profileLabel(profile: Profile, t: Translate) {
  const role = builtinRole(profile)
  return role ? t(`launch.${role}`) : profile.display_name || profile.name || profile.profile_id || ''
}

export function roleLabel(id: string, t: Translate, profiles?: AgentProfileInfo[]) {
  const profile = profiles?.find(item => item.name === id)
  if (profile) return profileLabel(profile,t)
  return profileLabel({ name: id === 'code_supervisor' ? 'supervisor' : id, built_in: true }, t)
}

// Authored profiles keep their original description and punctuation.
export function profileCaption(profile: Profile, t?: Translate): string {
  const role = builtinRole(profile)
  if (role && t) return t(`role.${role}`)
  const description = profile.description || ''
  if (!(profile.built_in ?? profile.source === 'built-in')) return description
  return /[.!?]\s|\.\.$/.test(description) ? description : description.replace(/\.$/, '')
}

export function launchProfiles(profiles: AgentProfileInfo[]) {
  const enabled = profiles.filter(profile => profile.enabled !== false &&
    (!profile.execution_mode || ['orchestrator', 'reviewer', 'executor'].includes(profile.execution_mode)))
  const rank = (profile: AgentProfileInfo) => {
    const role = builtinRole(profile)
    return role ? builtinRoles.indexOf(role) : builtinRoles.length
  }
  return enabled.sort((a, b) => rank(a) - rank(b))
}
