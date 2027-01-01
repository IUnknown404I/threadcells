import { Blocks, Bug, CodeXml, ListChecks, PanelsTopLeft, Workflow } from 'lucide-react'
import { builtinRole, profileCaption, profileLabel } from '../profileCaption'
import { AgentProfileInfo } from '../api'
import { SearchPicker } from './SearchPicker'
import { useI18n } from '../i18n'

const roleIcons = { supervisor: Workflow, developer: CodeXml, reviewer: ListChecks, architect: Blocks, frontend: PanelsTopLeft, investigator: Bug }

export function RoleIcon({ profile, className = '' }: { profile: Parameters<typeof builtinRole>[0]; className?: string }) {
  const role = builtinRole(profile)
  if (!role) return null
  const Icon = roleIcons[role]
  return <Icon aria-hidden="true" size={16} className={`shrink-0 ${className}`} />
}

export function ProfilePicker({ profiles, value, onChange, disabled }: { profiles: AgentProfileInfo[]; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const { t } = useI18n()
  return <SearchPicker items={profiles.map(profile => ({
    value: profile.name, label: profileLabel(profile, t), icon: <RoleIcon profile={profile} />,
    detail: profileCaption(profile, t) || t('common.noDescription'),
  }))} value={value} onChange={onChange} disabled={disabled} placeholder={t('common.selectProfile')} searchPlaceholder={t('common.searchProfiles')} emptyLabel={t('common.noProfilesFound')} />
}

export function LaunchRolePicker({ profiles, value, onChange }: {
  profiles: AgentProfileInfo[]; value: string; onChange: (value: string) => void
}) {
  const { t } = useI18n()
  const selected = profiles.find(profile => profile.name === value)
  const standard = profiles.filter(profile => builtinRole(profile))
  const others = profiles.filter(profile => !builtinRole(profile))
  return <div className="min-w-0 space-y-2">
    {standard.length > 0 && <div role="group" aria-label={t('agents.selectRole')} className="grid min-w-0 grid-cols-2 gap-1.5 sm:grid-cols-3">
      {standard.map(profile => <button key={profile.name} type="button" aria-pressed={value === profile.name}
        title={profileCaption(profile, t)} data-profile={profile.name} onClick={() => onChange(profile.name)}
        className="inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-gray-700 bg-gray-900/60 px-1.5 py-2 text-[13px] font-medium leading-snug text-gray-200 transition-colors [overflow-wrap:anywhere] hover:border-emerald-500 aria-pressed:border-emerald-400 aria-pressed:bg-emerald-500/15 aria-pressed:text-emerald-200 min-[420px]:text-sm">
        <RoleIcon profile={profile} className="hidden min-[370px]:block" />
        <span>{profileLabel(profile, t)}</span>
      </button>)}
    </div>}
    {others.length > 0 && <div>
      {standard.length > 0 && <p className="mb-1 text-xs text-gray-400">{t('agents.customProfiles')}</p>}
      <ProfilePicker value={value} profiles={others} onChange={onChange} />
    </div>}
    {selected && <p className="text-xs leading-5 text-gray-300" aria-live="polite">{profileCaption(selected, t)}</p>}
  </div>
}
