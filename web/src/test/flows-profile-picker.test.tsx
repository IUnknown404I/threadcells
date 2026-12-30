import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { FlowsPanel } from '../components/FlowsPanel'

const profile = { name: 'developer_terra_high', description: 'Complex defects, debugging, and substantial bounded refactors', source: 'built-in' as const }
const existingFlow = { name: 'existing-flow', file_path: '/flows/existing.md', schedule: '0 * * * *', agent_profile: profile.name, provider: 'kiro_cli', script: null, last_run: null, next_run: null, enabled: true, prompt_template: 'existing prompt' }

function setup(flows = [existingFlow]) {
  vi.spyOn(api, 'listFlows').mockResolvedValue(flows)
  vi.spyOn(api, 'listProjects').mockResolvedValue([])
  vi.spyOn(api, 'listProfiles').mockResolvedValue([profile])
  vi.spyOn(api, 'listProviders').mockResolvedValue([{ name: 'kiro_cli', binary: 'kiro', installed: true }, { name: 'codex', binary: 'codex', installed: true }])
}

describe('Create Flow canonical defaults and profile selection', () => {
  afterEach(() => vi.restoreAllMocks())

  it('defaults each new flow to codex without changing an existing flow provider', async () => {
    setup()
    render(<FlowsPanel />)
    await screen.findByText('existing-flow')
    expect(screen.getByText('kiro_cli')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Create Flow' }).slice(-1)[0])
    expect(screen.getByRole('button', { name: 'codex' })).toBeInTheDocument()
    fireEvent.click(screen.getByText('Cancel'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Create Flow' }).slice(-1)[0])
    expect(screen.getByRole('button', { name: 'codex' })).toBeInTheDocument()
  })

  it('uses the shared searchable ProfilePicker and submits its canonical selection unchanged', async () => {
    setup([])
    const create = vi.spyOn(api, 'createFlow').mockResolvedValue({} as never)
    render(<FlowsPanel />)
    await screen.findByText('No flows configured')
    fireEvent.click(screen.getByRole('button', { name: 'Create Flow' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select a profile...' }))
    fireEvent.change(screen.getByPlaceholderText('Search profiles...'), { target: { value: 'TERRA_HIGH' } })
    expect(screen.getByText(profile.description)).toBeInTheDocument()
    fireEvent.click(screen.getByText(profile.name))
    fireEvent.change(screen.getByPlaceholderText('my-daily-review'), { target: { value: 'daily-review' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pick a schedule...' }))
    fireEvent.click(screen.getByText('Every hour'))
    fireEvent.change(screen.getByPlaceholderText('Describe what this flow should do...'), { target: { value: 'Review the repository.' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Create Flow' }).slice(-1)[0])
    await waitFor(() => expect(create).toHaveBeenCalledWith({ name: 'daily-review', schedule: '0 * * * *', agent_profile: profile.name, provider: 'codex', prompt_template: 'Review the repository.' }))
    expect(screen.queryByPlaceholderText('e.g. developer')).not.toBeInTheDocument()
  })

  it('uses named weekdays so Monday stays Monday on the scheduler and preserves discarded drafts on cancel', async () => {
    setup()
    const create = vi.spyOn(api, 'createFlow').mockResolvedValue({} as never)
    render(<FlowsPanel />)
    fireEvent.click(await screen.findByRole('button', { name: 'Create Flow' }))
    const name = screen.getByLabelText('Name')
    fireEvent.change(name, { target: { value: existingFlow.name } })
    expect(screen.getByRole('alert')).toHaveTextContent('already in use')
    fireEvent.change(name, { target: { value: 'monday' } })
    fireEvent.click(screen.getByText('Cancel'))
    fireEvent.click(screen.getByText('Keep editing'))
    expect(name).toHaveValue('monday')
    fireEvent.click(screen.getByText('Pick a schedule...'))
    expect(screen.getByText('0 9 * * mon-fri')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Weekly (Monday 9 AM)'))
    fireEvent.click(screen.getByText('Select a profile...'))
    fireEvent.click(screen.getByText(profile.description))
    fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'Review.' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Create Flow' }).slice(-1)[0])
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ schedule: '0 9 * * mon' }))
  })

  it('searches by profile and lets the user clear an empty result', async () => {
    setup()
    render(<FlowsPanel />)
    const input = await screen.findByRole('searchbox')
    fireEvent.change(input, { target: { value: 'TERRA' } })
    expect(screen.getByText(existingFlow.name)).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'missing' } })
    expect(screen.queryByText(existingFlow.name)).toBeNull()
    fireEvent.click(screen.getByText('Clear search'))
    expect(screen.getByText(existingFlow.name)).toBeVisible()
    const paused = screen.getByRole('button', { name: 'Paused · 0' })
    fireEvent.click(paused)
    expect(paused).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText(existingFlow.name)).toBeNull()
    fireEvent.click(paused)
    expect(screen.getByText(existingFlow.name)).toBeVisible()
  })

  it('preserves the form after unavailable providers and enables a retry', async () => {
    setup()
    vi.mocked(api.listProviders).mockRejectedValueOnce(new Error('offline'))
    render(<FlowsPanel />)
    fireEvent.click(await screen.findByText('Create Flow'))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'new-flow' } })
    expect(await screen.findByText(/Couldn’t load the profiles/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('button', { name: 'codex' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('new-flow')
  })

  it('locks each flow independently while a manual run is pending', async () => {
    setup([existingFlow, { ...existingFlow, name: 'parallel' }])
    vi.spyOn(api, 'runFlow').mockReturnValue(new Promise(() => {}))
    render(<FlowsPanel />)
    const runs = await screen.findAllByRole('button', { name: 'Run Now' })
    fireEvent.click(runs[0])
    fireEvent.click(runs[1])
    for (const button of [...runs, ...screen.getAllByRole('button', { name: /^Delete flow/ }), ...screen.getAllByRole('switch', { name: /^Disable flow/ })]) {
      expect(button).toBeDisabled()
    }
    expect(api.runFlow).toHaveBeenCalledTimes(2)
  })

  it('truthfully describes registry removal and retained source definitions', async () => {
    setup()
    const remove = vi.spyOn(api, 'deleteFlow').mockResolvedValue({ success: true } as never)
    render(<FlowsPanel />)
    await screen.findByText('existing-flow')

    fireEvent.click(screen.getByRole('button', { name: /^Delete flow/ }))
    const dialog = screen.getByRole('dialog', { name: 'Delete Flow' })
    expect(dialog).toHaveTextContent('This removes the flow registration and schedule from ThreadCells. Its source definition file is retained.')
    fireEvent.click(screen.getByRole('button', { name: 'Delete Flow' }))

    await waitFor(() => expect(remove).toHaveBeenCalledWith('existing-flow'))
  })
})
