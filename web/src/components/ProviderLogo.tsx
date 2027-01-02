import { Cable } from 'lucide-react'
import type { ConnectionId } from '../api'

export const brands: Record<ConnectionId, [string, string, string]> = {
  model_api: ['', '#49dec0', 'api ключ подписка локальная модель local models openai anthropic claude gemini google mistral groq openrouter grok xai kimi moonshot lm studio lmstudio ollama vllm'],
  codex: ['codex-color', '#958aff', 'openai chatgpt chat gpt чатгпт кодекс'],
  claude_code: ['claude-color', '#ff9e77', 'anthropic клод клауд'],
  deepseek_api: ['deepseek-color', '#729dff', 'deep seek дипсик'],
  deepseek_harness: ['deepseek-color', '#729dff', 'deep seek dsh дипсик'],
  gemini_cli: ['gemini-color', '#99acff', 'google джемини гемини'],
  copilot_cli: ['githubcopilot', '#c8a6ff', 'microsoft github копилот'],
  antigravity: ['antigravity', '#77b8ff', 'google agy антигравити антигравитация'],
  opencode_cli: ['opencode', '#d2d6df', 'open code openrouter ollama mistral groq grok xai x.ai опенкод'],
  kiro_cli: ['kiro-color', '#be93ff', 'aws amazon киро'],
  kimi_cli: ['kimi-color', '#72bbff', 'moonshot кими'],
  q_cli: ['aws-color', '#ffb342', 'aws amazon q'],
}

export function ProviderLogo({ id, small = false }: {id: ConnectionId; small?: boolean}) {
  return <span className={small ? "inline-grid size-6 shrink-0 place-items-center rounded-md bg-white" : "grid size-10 shrink-0 place-items-center rounded-xl bg-white"} aria-hidden="true">
    {id==='model_api'?<Cable className="text-emerald-800" size={small?16:25}/>:<img src={'/providers/' + brands[id][0] + '.svg'} alt="" className={small ? "size-[18px]" : "size-7"} />}
  </span>
}
