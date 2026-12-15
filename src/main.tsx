import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { House, LibraryBig, ChartNoAxesColumn, CircleHelp, Settings, ShieldCheck, CheckCircle2 } from 'lucide-react'
import { exercises } from './content'
import { dayIndex } from './materials'
import { type Entry, defaults, useDate, useLocal, validEntries, validSettings, migrateSettings } from './data'
import { Home, Library, History, Preferences, PlanEditor, Guide } from './dashboard'
import { type Stage, stages, validStage, initialChoice } from './path'
import { deleteSample } from './Samples'
import { Practice } from './Practice'
import './styles.css'
import './path.css'

const pages = [
  { key: 'home', name: '今日练习', icon: House },
  { key: 'library', name: '练习库', icon: LibraryBig },
  { key: 'history', name: '练习记录', icon: ChartNoAxesColumn },
] as const
type Page = typeof pages[number]['key']
type Panel = 'guide' | 'settings' | 'plan' | undefined

function App() {
  const [settings, setSettings, settingsError] = useLocal('prefs', defaults, validSettings, migrateSettings)
  const [records, setRecords, recordsError] = useLocal<Entry[]>('records', [], validEntries)
  const [page, setPage] = useState<Page>('home')
  const [stage,setStage]=useState<Stage>()
  const [resume,remember,pathError]=useLocal<Stage>('stage',0,validStage)
  const [panel, setPanel] = useState<Panel>()
  const [queue, setQueue] = useState<string[]>([])
  const [selected, setSelected] = useState<number>()
  const [notice, setNotice] = useState('')
  const now = useDate()
  const lesson = queue[0]
  const active = !!lesson
  useEffect(() => {
    document.title = '慢慢说 · ' + (active ? (stage!==undefined?stages[stage].title:exercises[lesson].name) : pages.find(p => p.key === page)?.name)
    window.scrollTo(0,0)
  }, [lesson, stage, page])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 2500)
    return () => clearTimeout(timer)
  }, [notice])
  const close = () => setPanel(undefined)
  const navigate = (key: Page) => { setNotice(''); setPage(key); window.scrollTo(0,0) }
  const start = (ids: string[], index?: number) => { setStage(undefined); setSelected(index); setQueue(ids); setNotice('') }
  const openStage=(n:Stage)=>{
    setNotice('')
    if(n===5){setQueue([]);setStage(undefined);navigate('history');return}
    remember(n)
    setStage(n)
    setSelected(initialChoice(n,dayIndex(now)))
    setQueue([stages[n].lesson])
  }
  async function erase(id?:string) {
    try {
      if(records.some(r=>r.sample&&(!id||r.id===id)))await deleteSample(id)
      else if(!id)void deleteSample().catch(()=>{})
      setRecords(id?records.filter(r=>r.id!==id):[])
      setNotice(id?'已删除记录':'已清空练习记录')
    } catch { setNotice('本机录音未能删除，请稍后重试') }
  }
  useEffect(() => {
    if (!window.ManmanAndroid) return
    window.manmanBack = () => {
      const modal = document.querySelector('dialog[open]')
      if (modal) modal.dispatchEvent(new Event('cancel', { cancelable: true }))
      else if (active) document.querySelector<HTMLButtonElement>('.session-top > button')?.click()
      else if (page !== 'home') navigate('home')
      else return false
      return true
    }
    return () => { delete window.manmanBack }
  }, [active, page])
  const brand = <><img className="logo" src="./logo.svg" alt=""/>慢慢说</>
  return <>
    <header className={'site-header' + (active ? ' in-session' : '')}>
      <div className="wrap header-inner">
        {active ? <div className="brand">{brand}</div> : <button className="brand" onClick={() => navigate('home')}>{brand}</button>}
        {!active && <nav aria-label="主导航">
          {pages.map(({ key, name, icon: Icon }) => <button key={key} aria-current={page === key ? 'page' : undefined} onClick={() => navigate(key)}>
            <Icon size={19} strokeWidth={key === 'history' ? 2.5 : 1.9}/>{name}
          </button>)}
        </nav>}
        {active ? <div className="session-info">自主练习</div> : <div className="header-actions">
          <button className="text-button" aria-label="练习指南" onClick={() => setPanel('guide')}><CircleHelp size={19}/><span>练习指南</span></button>
          <span className="divider"/><button className="icon-btn" aria-label="设置" title="设置" onClick={() => setPanel('settings')}><Settings size={21}/></button>
        </div>}
      </div>
    </header>
    {(settingsError || pathError || recordsError) && <p className="warning" role="alert">浏览器本地存储异常，记录可能无法保留。请允许网站存储或及时导出记录。</p>}
    {active ? <Practice key={lesson+'-'+stage} stage={stage} id={lesson} changeRhythm={rhythm=>setSettings({...settings,rhythm})} next={queue[1]} settings={settings}
      initialSet={selected ?? dayIndex(now)}
      onExit={() => setQueue([])}
      onSave={(entry, proceed) => {
        const persisted=setRecords([entry,...records])
        if(!persisted && entry.sample) void deleteSample(entry.id).catch(()=>{})
        if(stage!==undefined && proceed){openStage((stage+1) as Stage);return}
        setSelected(undefined)
        setQueue(proceed ? queue.slice(1) : [])
        if (!proceed) setNotice('本次练习已记录')
      }}/> :
      <main className="wrap main">
        {page === 'home' && <Home stage={resume} openStage={openStage} now={now} records={records} plan={settings.plan} edit={() => setPanel('plan')}
          start={start} goToHistory={() => navigate('history')}/>}
        {page === 'library' && <Library start={start}/>}
        {page === 'history' && <History now={now} records={records} remove={erase}
          practice={() => navigate('home')}/>}
        <footer>
          <span className="inline"><ShieldCheck size={15}/>练习数据仅保存在本机</span>
        </footer>
      </main>}
    {panel === 'plan' && <PlanEditor close={close} plan={settings.plan} save={plan => {
      setSettings({ ...settings,plan }); close(); setNotice('练习计划已更新')
    }}/>}
    {panel === 'guide' && <Guide close={close}/>}
    {panel === 'settings' && <Preferences close={close} value={settings} change={setSettings} hasRecords={!!records.length}
      clear={()=>erase()}/>}
    {notice && !recordsError && !settingsError && <div className="toast" role="status"><CheckCircle2 size={18}/>{notice}</div>}
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
if (!window.ManmanAndroid && location.protocol !== 'file:' && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}) })
}
