import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { api, type ProviderConnection, type RegistryRecord } from '../api'
import { ProfileEditor } from '../components/ProfileEditor'
import { I18nProvider } from '../i18n'

const template: RegistryRecord = {
  profile_id: 'reviewer', display_name: 'reviewer', description: 'Review',
  built_in: true, enabled: true, revision_number: 1, revision_id: 'built-in', fingerprint: 'abc',
  document: {
    role:'reviewer', execution_mode:'reviewer', instructions:'Review safely.',
    authority:{sandbox_mode:'read-only'}, provider_config_id:'builtin-codex',
    allowed_tools:['fs_read'], mcp_server_refs:['cao-mcp-server'],
  },
}

const codex: ProviderConnection = {
  adapter_id:'codex', display_name:'Codex', models:[], instructions:{},
  runtime:{installed:true, available:true, availability:'INSTALLED_AND_READY'},
  can_install:false, can_login:false,
}
const modelId = 'model-' + '1'.repeat(24)
const saved = {...codex, adapter_id:'model_api' as const, display_name:'Model API',
  models:[{id:modelId, label:'Local · review'}]}
const profile = {...template, profile_id:'checks', display_name:'Accessibility',
  built_in:false, enabled:false, revision_id:'rev-2', revision_number:2,
  document:{...template.document, instructions:'Review safely.\n\nCheck contrast.'}}

const renderForm = (edit=false) => {
  const onSaved = vi.fn()
  const onClose = vi.fn()
  render(<I18nProvider><ProfileEditor mode={edit?'edit':'new'} profile={edit?profile:template}
    profiles={[template,profile]} connections={[codex,saved]} failed={false}
    onClose={onClose} onJson={vi.fn()} onTechnical={vi.fn()} onSaved={onSaved}/></I18nProvider>)
  return {onSaved,onClose}
}

const input = (label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}})
const click = (name:string)=>fireEvent.click(screen.getByRole('button',{name}))
const choose = (label:string,name:string)=>{
  fireEvent.click(screen.getByRole('combobox',{name:label}))
  fireEvent.click(screen.getByRole('option',{name}))
}

beforeEach(()=>{
  vi.spyOn(api,'validateProfile').mockResolvedValue({valid:true,issues:[]})
  vi.spyOn(api,'importProfile').mockResolvedValue(profile)
})
afterEach(()=>vi.restoreAllMocks())

describe('Visual profile editor',()=>{
  it('inherits permissions, preserves role instructions and requires an explicit local model',async()=>{
    const {onSaved}=renderForm()
    click('Save')
    expect(screen.getByRole('alert')).toHaveTextContent('Give this profile a name')
    input('Profile name','Accessibility')
    click('Save')
    expect(screen.getByRole('alert')).toHaveTextContent('another name')
    input('Profile name','Контраст')
    input('Your instructions','Check focus.')
    choose('Provider','Model API')
    expect(screen.getByRole('button',{name:'Save'})).toBeDisabled()
    choose('Model','Local · review')
    click('Save')
    await waitFor(()=>expect(onSaved).toHaveBeenCalledWith(true))
    expect(api.importProfile).toHaveBeenCalledWith(expect.objectContaining({
      ...template.document, profile_id:expect.stringMatching(/^profile-[a-f0-9]{24}$/),
      instructions:'Review safely.\n\nCheck focus.', display_name:'Контраст',
      provider_config_id:'builtin-model_api', model:modelId,
    }), false,'new')
  })

  it('edits only the addition and keeps the existing ID, revision guard and disabled state',async()=>{
    const {onSaved}=renderForm(true)
    expect(screen.getByLabelText('Your instructions')).toHaveValue('Check contrast.')
    input('Your instructions','Use a keyboard.')
    click('Save')
    await waitFor(()=>expect(onSaved).toHaveBeenCalledWith(false))
    expect(api.importProfile).toHaveBeenCalledWith(expect.objectContaining({
      profile_id:'checks',enabled:false,instructions:'Review safely.\n\nUse a keyboard.'
    }),false,'rev-2')
  })

  it('keeps drafts on cancellation and failed validation',async()=>{
    const {onClose}=renderForm()
    input('Profile name','Draft')
    click('Cancel')
    fireEvent.click(within(screen.getByRole('alert')).getByText('Keep editing'))
    vi.mocked(api.validateProfile).mockResolvedValueOnce({valid:false,issues:[]})
    click('Save')
    await screen.findByRole('alert')
    expect(api.importProfile).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Profile name')).toHaveValue('Draft')
    expect(onClose).not.toHaveBeenCalled()
  })
})
