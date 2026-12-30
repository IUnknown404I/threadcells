// Only the shipped summaries use caption typography. Preserve authored text.
export function profileCaption(profile: { description?: string | null; source?: string; built_in?: boolean }): string {
  const description = profile.description || ''
  if (profile.source !== 'built-in' && !profile.built_in) return description
  const caption = description.replace(/^OWNER ONLY \u2014 /, 'Owner only · ')
  return /[.!?]\s|\.\.$/.test(caption) ? caption : caption.replace(/\.$/, '')
}
