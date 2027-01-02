import { useRef, useState } from 'react'
import { Cable, Cloud, Cpu, LoaderCircle, Trash2 } from 'lucide-react'
import { api, CaoApiError, type ProviderConnection } from '../api'
import { useI18n, type TranslationKey } from '../i18n'
import { ChoiceField } from './ChoiceField'
import { ConfirmModal } from './ConfirmModal'

const cloud = [
  ['openai','OpenAI','codex-color'], ['anthropic','Anthropic · Claude','claude-color'],
  ['gemini','Google · Gemini','gemini-color'], ['moonshot','Moonshot · Kimi','kimi-color'],
  ['mistral','Mistral AI','mistral-color'], ['openrouter','OpenRouter','openrouter'],
  ['groq','Groq','groq'], ['xai','xAI · Grok','grok'],
]
const local = [['ollama','Ollama','ollama'], ['lmstudio','LM Studio',''], ['local','OpenAI-compatible','']]
const errors: Record<string,TranslationKey> = {
  MODEL_TOOLS_REQUIRED: 'models.toolsError', MODEL_KEY_INVALID:'models.keyError',
  MODEL_QUOTA:'models.quota', MODEL_CANCELLED:'models.cancelled', MODEL_INPUT_INVALID:'models.inputError',
}
const field = 'mt-1.5 block min-h-11 w-full min-w-0 rounded-lg border border-gray-600 bg-gray-950 px-3 text-base text-gray-100 focus:border-emerald-400'
export function ModelConnections({item, vendor, setVendor, reload}: {item:ProviderConnection; vendor:string; setVendor:(vendor:string)=>void; reload:()=>Promise<unknown>}) {
  const {t} = useI18n()
  const [busy, setBusy] = useState(false)
  const [error,setError] = useState<TranslationKey>()
  const [saved,setSaved] = useState(false)
  const [removing,setRemoving] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const isLocal = local.some(([id]) => id === vendor)
  const entries = isLocal ? local : cloud
  const select = (value:string) => { setVendor(value); setError(undefined); setSaved(false) }
  const submit = async (id?:string) => {
    if (busy || !form.current) return
    setError(undefined); setBusy(true); setSaved(false)
    try {
      if (id) {
        await api.removeModel(id)
        setRemoving('')
      } else {
        const values = new FormData(form.current)
        const value = (key:string) => String(values.get(key) || '').trim()
        await api.addModel({vendor,name:value('name'),model:value('model'),endpoint:value('endpoint'),api_key:value('key')})
        form.current?.reset()
        setSaved(true)
      }
      await reload()
    } catch (e) {
      setRemoving('')
      setError((e instanceof CaoApiError && e.reasonCode && errors[e.reasonCode]) || 'models.checkError')
    } finally { setBusy(false) }
  }
  return <div className="min-w-0 space-y-4">
    {item.models.length > 0 && <div className="divide-y divide-gray-700 border-y border-gray-700">
      {item.models.map(m => <div className="flex items-center gap-3 py-2" key={m.id}>
        <Cable size={18} aria-hidden className="shrink-0 text-emerald-300"/>
        <div className="min-w-0 flex-1 break-words text-sm"><strong>{m.name}</strong>
          <div className="mt-0.5 break-all text-xs text-gray-300">{m.vendor} · {m.model}</div>
          {m.endpoint && <div className="break-all font-mono text-xs text-gray-400">{m.endpoint}</div>}
        </div>
        <button type="button" disabled={busy} onClick={()=>setRemoving(m.id)} aria-label={t('models.remove',{name:m.name||m.id})}
          className="grid size-11 shrink-0 place-items-center rounded-lg text-gray-300 hover:bg-rose-950 hover:text-rose-300"><Trash2 size={16}/></button>
      </div>)}
    </div>}
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-gray-950 p-1">
      {[false,true].map(mode => <button type="button" key={String(mode)} disabled={busy} aria-pressed={mode===isLocal}
        className="flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 text-sm text-gray-300 aria-pressed:bg-emerald-700 aria-pressed:text-white"
        onClick={()=>{ if(mode!==isLocal) select(mode?'ollama':'openai') }}>
        {mode ? <Cpu size={16}/> : <Cloud size={16}/>}{t(mode?'models.local':'models.cloud')}
      </button>)}
    </div>
    <ChoiceField value={vendor} label={t('models.service')} disabled={busy} className="w-full" onChange={select}
      options={entries.map(([value,label,logo])=>({value,label,icon:logo?<img className="size-6 rounded bg-white p-1" alt="" src={'/providers/'+logo+'.svg'}/>:<Cpu size={16}/>}))}/>
    <form ref={form} key={vendor} onSubmit={e=>{e.preventDefault(); void submit()}}>
      <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm text-gray-300">
        {isLocal && <label className="block">{t('models.endpoint')}
          <input className={field} name="endpoint" spellCheck={false} required maxLength={180} defaultValue={vendor==='ollama'?'http://127.0.0.1:11434/v1':vendor==='lmstudio'?'http://127.0.0.1:1234/v1':'http://127.0.0.1:8000/v1'} />
        </label>}
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label>{t('models.name')}<input name="name" required maxLength={64} className={field} autoComplete="off" defaultValue={entries.find(row=>row[0]===vendor)?.[1]}/></label>
          <label>{t('models.id')}<input name="model" className={field} maxLength={160} required spellCheck={false} autoComplete="off" /></label>
        </div>
        <label className="block">{t(isLocal?'models.optionalKey':'models.key')}
          <input name="key" className={field} type="password" autoComplete="new-password" required={!isLocal} maxLength={2048} spellCheck={false} />
        </label>
        <p className="text-xs leading-5">{t(isLocal?'models.localHint':'models.cloudHint')}</p>
        <button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-4 font-semibold text-white hover:bg-emerald-600 disabled:opacity-60">
          {busy ? <LoaderCircle size={16} className="animate-spin"/>:<Cable size={16}/>}{t('models.save')}
        </button>
      </fieldset>
    </form>
    {saved && <p role="status" className="text-sm text-emerald-300">{t('models.saved')}</p>}
    {error && <p role="alert" className="text-sm text-amber-200">{t(error)}</p>}
    <ConfirmModal open={!!removing} title={t('models.remove',{name:item.models.find(m=>m.id===removing)?.name||''})}
      message={t('models.removeHint')} onCancel={()=>setRemoving('')} onConfirm={()=>void submit(removing)}/>
  </div>
}
