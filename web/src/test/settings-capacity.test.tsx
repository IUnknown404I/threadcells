import { ProjectsSettings } from '../components/SettingsPanel'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { SettingsPanel } from '../components/SettingsPanel'

describe('Settings orchestration capacity', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('retries when directories fail to load', async () => {
    vi.spyOn(api, 'getAgentDirs').mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ agent_dirs: { codex: '/provider/codex' }, extra_dirs: [] })
    vi.spyOn(api, 'listProfiles').mockResolvedValue([])
    vi.spyOn(api, 'listProjects').mockRejectedValueOnce(new Error('offline')).mockResolvedValue([])
    vi.spyOn(api, 'getBranding').mockRejectedValue(new Error('offline'))
    vi.spyOn(api, 'getOrchestrationCapacity').mockRejectedValue(new Error('offline'))
    render(<SettingsPanel />)
    const directoriesError = await screen.findByText('Failed to load profile directories')
    expect(directoriesError).toBeVisible()
    expect(screen.queryByLabelText('Operator secret')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Projects' })).toBeNull()
    fireEvent.click(within(directoriesError).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('/provider/codex')).toBeVisible()
    expect(directoriesError).not.toBeInTheDocument()
    expect(api.getAgentDirs).toHaveBeenCalledTimes(2)
    expect(api.listProfiles).toHaveBeenCalledTimes(1)
    expect(api.getBranding).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Configure' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reload appearance' })).toBeEnabled()
    render(<ProjectsSettings />)
    expect(await screen.findByText('Could not load projects')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Register New Project' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Register New Project' })).toBeEnabled())
  })

  it('keeps provider-owned directories read-only and saves only additional directories', async () => {
    vi.spyOn(api, 'getAgentDirs').mockResolvedValue({ agent_dirs: { codex: '/provider/codex' }, extra_dirs: ['/extra/one', '/extra/two'] })
    const save = vi.spyOn(api, 'setAgentDirs').mockResolvedValue({ agent_dirs: { codex: '/provider/codex' }, extra_dirs: ['/extra/two'] })
    vi.spyOn(api, 'listProfiles').mockResolvedValue([])
    vi.spyOn(api, 'getOrchestrationCapacity').mockRejectedValue(new Error('not needed'))
    vi.spyOn(api, 'listProjects').mockResolvedValue([])
    vi.spyOn(api, 'getBranding').mockResolvedValue({ title: 'ThreadCells', subtitle: 'Multi-agent control plane', logoUrl: '/threadcells-symbol.png', customLogo: false })

    render(<SettingsPanel />)

    expect(await screen.findByText('/provider/codex')).toBeInTheDocument()
    expect(screen.getByText('codex · read-only')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /provider\/codex/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove additional directory /extra/one' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }))

    await waitFor(() => expect(save).toHaveBeenCalledWith({ extra_dirs: ['/extra/two'] }))
    expect(screen.getByText('/provider/codex')).toBeInTheDocument()
    expect(screen.queryByText('/extra/one')).not.toBeInTheDocument()
  })

  it('shows effective limits separately from live utilization and has no policy controls', async () => {
    vi.spyOn(api, 'getAgentDirs').mockResolvedValue({ agent_dirs: {}, extra_dirs: [] })
    vi.spyOn(api, 'listProfiles').mockResolvedValue([{ name: 'developer', description: 'Default development profile', source: 'built-in' }])
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue({
      resource_state: 'GREEN',
      reasons: [],
      resident_supervisors: { active: 5, limit: 5, available: 0, certain: true },
      provider_executions: { active: 2, limit: 3, available: 1, certain: true },
      provider_contexts: { active: 2, limit: 3, available: 1, certain: true },
      work_contexts: { active: 1, limit: 2, available: 1, certain: true },
      heavy_executions: { active: 1, limit: 1, available: 0, waiting: null },
      memory: { available_mib: 2048, swap_total_mib: 0, swap_free_mib: 0 },
      root_disk: { used_percent: 42.5, free_gib: 25.25 },
      memory_pressure: { some_avg10: 0, full_avg10: 0 },
      cpu_load: { one_minute: 1.75, cpu_count: 8 },
      housekeeping: { ok: true },
    })
    render(<SettingsPanel />)
    await screen.findByText('Orchestration Capacity')
    expect(screen.getByLabelText('Resource health GREEN')).toBeInTheDocument()
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(screen.getByText('5 / 5')).toBeInTheDocument()
    expect(screen.getByText('1 / 2')).toBeInTheDocument()
    expect(screen.getByText('1 / 1')).toBeInTheDocument()
    expect(screen.getByText('2048 MiB')).toBeInTheDocument()
    expect(screen.getByText('42.5% used')).toBeInTheDocument()
    expect(screen.getByText('1.75 / 8 CPUs')).toBeInTheDocument()
    expect(screen.getByText('1m load average')).toBeInTheDocument()
    const profiles = screen.getByRole('button', { name: /^Profiles$/ })
    const finalRow = screen.getByText('CPU load').parentElement?.parentElement
    expect(finalRow).toContainElement(profiles)
    expect(finalRow?.parentElement).toHaveClass('grid-cols-2', 'xl:grid-cols-4')
    expect(screen.getByLabelText('Orchestration capacity details')).not.toContainElement(profiles)
    expect(profiles).toHaveClass('text-left')
    expect(profiles).toHaveTextContent('1')
    expect(profiles).toHaveTextContent('View profiles →')
    fireEvent.click(profiles)
    const list = await screen.findByRole('dialog', { name: 'Profiles' })
    expect(list).toHaveTextContent('Implements features, fixes bugs and runs tests')
    fireEvent.change(within(list).getByLabelText('Search profiles'), { target: { value: 'missing profile' } })
    expect(list).toHaveTextContent('No profiles match this filter')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Configure' }))
    const limits = screen.getByRole('dialog', { name: 'Configure orchestration capacity' })
    const field = within(limits).getByLabelText('Resident supervisors / owners')
    fireEvent.change(field, { target: { value: '' } })
    expect(field).toHaveValue(null)
    fireEvent.change(field, { target: { value: '1' } })
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(within(limits).getByRole('alert')).toHaveTextContent('at least 2 slots')
    expect(within(limits).getByRole('button', { name: 'Apply capacity' })).toBeDisabled()
    fireEvent.change(field, { target: { value: '7' } })
    expect(field).toHaveAttribute('aria-invalid', 'false')
    expect(within(limits).queryByLabelText('Operator secret')).toBeNull()
    fireEvent.click(within(limits).getByRole('button',{name:'Free, GiB'}))
    const warning = within(limits).getByRole('textbox',{name:'Warning'})
    expect(warning).toHaveValue('30')
    fireEvent.change(warning,{target:{value:'5'}})
    expect(within(limits).getByRole('button', { name: 'Apply capacity' })).toBeDisabled()
    fireEvent.change(warning,{target:{value:'128'}})
    fireEvent.click(within(limits).getByRole('button',{name:'Used, %'}))
    expect(warning).toHaveValue('70')
    fireEvent.click(within(limits).getByRole('button',{name:'Free, GiB'}))
    expect(warning).toHaveValue('128')
    expect(within(limits).getByRole('button', { name: 'Apply capacity' })).toBeEnabled()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: /apply resource/i })).not.toBeInTheDocument()
    expect(screen.getByText('Provider executions')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'About this build' })).not.toBeInTheDocument()
    expect(screen.queryByText('Provider contexts')).not.toBeInTheDocument()
    await waitFor(() => expect(api.getOrchestrationCapacity).toHaveBeenCalledTimes(1))
  })

  it('shows the authoritative RED reason when root disk health is only YELLOW', async () => {
    vi.spyOn(api, 'getAgentDirs').mockResolvedValue({ agent_dirs: {}, extra_dirs: [] })
    vi.spyOn(api, 'listProfiles').mockResolvedValue([])
    vi.spyOn(api, 'getOrchestrationCapacity').mockResolvedValue({
      resource_state: 'RED',
      reasons: ['critical_memory_pressure', 'NEW_RESOURCE_SIGNAL'],
      resident_supervisors: { active: 0, limit: 5, available: 5, certain: true },
      provider_executions: { active: 0, limit: 3, available: 3, certain: true },
      work_contexts: { active: 0, limit: 2, available: 2, certain: true },
      heavy_executions: { active: 0, limit: 1, available: 1, waiting: null },
      memory: { available_mib: 2048, swap_total_mib: 0, swap_free_mib: 0 },
      root_disk: { state: 'YELLOW', used_percent: 77.5, free_gib: 10.62 },
      memory_pressure: { some_avg10: 6, full_avg10: 1 },
      cpu_load: { one_minute: 0.5, cpu_count: 4 },
      housekeeping: null,
    })

    render(<SettingsPanel />)

    expect(await screen.findByLabelText('Resource health RED')).toBeInTheDocument()
    const reasons = screen.getByLabelText('RED resource health reasons')
    expect(reasons).toHaveTextContent('Memory PSI full pressure reached the RED threshold')
    expect(reasons).toHaveTextContent('NEW_RESOURCE_SIGNAL')
    expect(screen.getByText('YELLOW · 10.62 GiB free')).toBeInTheDocument()
  })

  it('picks folders only for the requesting Windows form and preserves manual paths on cancel', async () => {
    const webview = Object.assign(new EventTarget(), { postMessage: vi.fn() })
    vi.stubGlobal('chrome', { webview })
    vi.stubGlobal('threadCellsProjectPicker', true)
    vi.spyOn(api, 'listProjects').mockResolvedValue([{ projectId: 'a', name: 'Demo', path: 'C:\\Demo', isDefault: true, description: '' }])
    const create = vi.spyOn(api, 'createProject')
    render(<ProjectsSettings />)
    fireEvent.click(await screen.findByRole('button', { name: 'Register New Project' }))
    const path = screen.getByLabelText('New project path')
    const browse = screen.getByRole('button', { name: 'Choose folder' })
    const checkbox = screen.getByLabelText('Create the project folder if it is missing')
    const reply = (index: number, result: string | null, failed = false) => act(() => {
      const projectFolderRequest = webview.postMessage.mock.calls[index][0]
      webview.dispatchEvent(new MessageEvent('message', { data: { projectFolderRequest, path: result, failed } }))
    })
    fireEvent.change(path, { target: { value: 'C:\\Manual' } })
    fireEvent.click(checkbox)
    fireEvent.click(browse)
    expect(browse).toBeDisabled()
    reply(0, null)
    expect(path).toHaveValue('C:\\Manual')
    expect(checkbox).toBeChecked()
    fireEvent.click(browse)
    reply(0, 'C:\\Stale')
    expect(path).toHaveValue('C:\\Manual')
    reply(1, 'D:\\Мои проекты\\Demo')
    expect(path).toHaveValue('D:\\Мои проекты\\Demo')
    expect(checkbox).not.toBeChecked()
    expect(create).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Demo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Choose folder' }))
    reply(2, null, true)
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the path manually')
    fireEvent.click(screen.getByRole('button', { name: 'Choose folder' }))
    reply(3, 'D:\\New')
    expect(screen.getByLabelText('Project path')).toHaveValue('D:\\New')
    fireEvent.click(screen.getByRole('button', { name: 'Choose folder' }))
    fireEvent.change(screen.getByLabelText('Project path'), { target: { value: 'D:\\Typed' } })
    reply(4, 'D:\\Delayed')
    expect(screen.getByLabelText('Project path')).toHaveValue('D:\\Typed')
  })

  it('keeps the project list separate from registration and preserves project guidance in both forms', async () => {
    const project = { projectId: 'project-a', name: 'Project A', path: '/workspace/project-a', description: 'Existing guidance', isDefault: true }
    vi.spyOn(api, 'getAgentDirs').mockResolvedValue({ agent_dirs: {}, extra_dirs: [] })
    vi.spyOn(api, 'listProfiles').mockResolvedValue([])
    vi.spyOn(api, 'getOrchestrationCapacity').mockRejectedValue(new Error('not needed'))
    vi.spyOn(api, 'listProjects').mockResolvedValue([project])
    vi.spyOn(api, 'getBranding').mockResolvedValue({ title: 'ThreadCells', subtitle: 'Multi-agent control plane', logoUrl: '/threadcells-symbol.png', customLogo: false })
    const create = vi.spyOn(api, 'createProject').mockResolvedValue({} as never)
    const update = vi.spyOn(api, 'updateProject').mockResolvedValue({ ...project, name: 'ThreadCells core' })
    render(<ProjectsSettings />)

    expect(await screen.findByText('Project A')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Project name')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Register New Project' }))

    const createDialog = screen.getByRole('dialog', { name: 'Register New Project' })
    expect(within(createDialog).queryByRole('button', { name: 'Choose folder' })).toBeNull()
    expect(within(createDialog).getByText('Used both as a human-readable description and as project-scoped operational guidance for agents and flows')).toBeInTheDocument()
    fireEvent.change(within(createDialog).getByLabelText('New project name'), { target: { value: 'Project B' } })
    fireEvent.change(within(createDialog).getByLabelText('New project path'), { target: { value: '/workspace/project-b' } })
    fireEvent.change(within(createDialog).getByLabelText('New project description'), { target: { value: 'New guidance' } })
    fireEvent.click(within(createDialog).getByRole('button', { name: 'Register project' }))

    const confirmDialog = screen.getByRole('dialog', { name: 'Register project' })
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Register project' }))
    await waitFor(() => expect(create).toHaveBeenCalledWith({ name: 'Project B', path: '/workspace/project-b', description: 'New guidance', createDirectory: false, isDefault: false }))

    expect(screen.getByRole('button', { name: 'Set Project A as default' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove Project A' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Project A' }))
    const editDialog = await screen.findByRole('dialog', { name: 'Edit project' })
    expect(editDialog).toHaveTextContent('Used both as a human-readable description and as project-scoped operational guidance for agents and flows')
    fireEvent.change(within(editDialog).getByLabelText('Project name'), { target: { value: 'ThreadCells core' } })
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Save project' }))
    await waitFor(() => expect(update).toHaveBeenCalledWith('project-a', { name: 'ThreadCells core', path: '/workspace/project-a', description: 'Existing guidance' }))
  })
})
