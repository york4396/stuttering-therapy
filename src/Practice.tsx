import { markPhrases, rhythms } from './phrasing'
import { Conversation } from './Conversation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Pause, Play, ChevronDown, RotateCw, Check, Heart, Timer, MessageCircle, PenLine, Smile, Meh, Frown } from 'lucide-react'
import { exercises } from './content'
import { dailyCount, dayIndex, requestSteps } from './materials'
import { MaterialPicker } from './MaterialPicker'
import { type Settings, type Entry, elapsed, duration, dayKey } from './data'
import { Art, Modal } from './ui'
import { AudioTools } from './AudioTools'

function usePracticeTime(stopped: boolean) {
  const sum = useRef(0)
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (stopped) return
    const start = performance.now()
    function tick() { setSeconds(Math.floor((sum.current + performance.now() - start) / 1000)) }
    const interval = window.setInterval(tick, 250)
    return () => {
      clearInterval(interval)
      sum.current += performance.now() - start
      setSeconds(Math.floor(sum.current / 1000))
    }
  }, [stopped])
  return seconds
}

type Props = {
  id: string; settings: Settings; changeRhythm: (level:number)=>void; next?: string; initialSet: number
  onExit: () => void; onSave: (entry: Entry, proceed: boolean) => void
}

export function Practice({ id, settings, changeRhythm, next, initialSet, onExit, onSave }: Props) {
  const ex = exercises[id]
  const [choice, setChoice] = useState(initialSet)
  const [step, setStep] = useState(0)
  const [choosing, setChoosing] = useState(false)
  const material = ex.materials[choice]
  const useRequest = id === 'support' && choice < dailyCount
  const steps = useRequest ? requestSteps : ex.steps
  const [phase, setPhase] = useState<'active'|'paused'|'review'>('active')
  const [exiting, setExiting] = useState(false)
  const [feeling, setFeeling] = useState('')
  const [note, setNote] = useState('')
  const [ownText, setOwnText] = useState('')
  const [custom, setCustom] = useState(false)
  const [writing, setWriting] = useState(false)
  const [draft, setDraft] = useState('')
  const paused = phase === 'paused'
  const review = phase === 'review'
  const stopped = phase !== 'active' || exiting || writing || choosing
  const seconds = usePracticeTime(stopped)
  const current = steps[step]
  const dialogue = id==='dialogue'
  const reading = id==='phrasing'
  const auto = settings.rhythm == null || settings.rhythm===-1
  const rhythm = auto ? step : settings.rhythm!
  const source = custom ? ownText : material.prompts[step]
  const prompt = useMemo(()=>reading ? markPhrases(source,rhythm) : source,[source,rhythm,reading])
  const isLast = step === steps.length - 1

  useEffect(() => {
    const pause = () => { if (document.hidden) setPhase(prev => prev === 'active' ? 'paused' : prev) }
    const hide = () => setPhase(prev => prev === 'active' ? 'paused' : prev)
    document.addEventListener('visibilitychange', pause)
    window.addEventListener('pagehide',hide)
    return () => {
      document.removeEventListener('visibilitychange',pause)
      window.removeEventListener('pagehide',hide)
    }
  }, [])
  function move(to: number) {
    setCustom(false)
    setStep(to)
    window.scrollTo(0,0)
  }
  function changeSet(index: number) {
    setChoosing(false)
    if (index === choice) return
    setChoice(index)
    move(0)
    window.scrollTo(0,0)
  }
  function save(proceed: boolean) {
    const now = new Date()
    onSave({
      id: now.getTime() + '-' + Math.random().toString(36).slice(2),
      lesson: id, set: material.title, date: dayKey(now), at: now.getTime(),
      seconds, feeling, note: note.trim(),
    }, proceed)
  }

  return <main className="practice">
    <div className="spread session-top">
      <button className="text-button" onClick={() => setExiting(true)}><ArrowLeft size={19}/>退出练习</button>
      {!review && <div className="inline">
        {settings.showTimer && <span className="timer"><Timer size={17}/>{elapsed(seconds)}</span>}
        <button className="text-button" onClick={() => setPhase(paused ? 'active' : 'paused')}>{paused ?
          <><Play size={16}/>继续</> : <><Pause size={16}/>暂停</>}</button>
      </div>}
    </div>
    <section className="card practice-card" hidden={review}>
      <div className="spread practice-title">
        <div className="inline"><Art index={ex.art}/><h1>{ex.name}</h1></div>
        <button className="choose-material" aria-label="选择练习素材" disabled={paused} onClick={() => setChoosing(true)}>
          <span>{material.title}</span><ChevronDown size={16}/>
        </button>
      </div>
      <div className="spread material-details">
        <span>{choice === dayIndex(new Date()) && '今日推荐 · '}{material.topic}</span>
        <button className="text-button" disabled={paused} onClick={() => changeSet((choice+1)%ex.materials.length)}><RotateCw size={14}/>下一组</button>
      </div>
      {!dialogue && <div className="stepper" aria-label={'第 ' + (step + 1) + ' 步，共 ' + steps.length + ' 步'}>
        {steps.map((s,i) => <span key={s.title} className={i <= step ? 'filled' : ''}/>)}
      </div>}
      {paused ? <div className="pause-card">
        <Art index={5}/>
        <h2>先休息一下</h2>
        <p>练习已暂停，准备好了再继续。</p>
        <button className="primary" onClick={() => setPhase('active')}><Play size={16} fill="currentColor"/>继续练习</button>
      </div> : !dialogue && <>
        <div className="instruction" aria-live="polite">
          <h2><span>{step + 1} / {steps.length}</span>{current.title}</h2>
          <p>{reading && !auto ? (rhythm===3 ? '按自己的习惯停顿，想换成分词提示也可以。' : '斜线是可选的停顿位置。优先保留完整的词，字数可能略有不同。') : current.hint}</p>
          {useRequest && step === 0 && <p className="context-line">你原本想说「{material.prompts[2]}」</p>}
        </div>
        {reading && <div className="rhythms">
          <div className="spread"><span>每组长度</span>
            <button className="text-button" aria-pressed={auto} onClick={()=>changeRhythm(-1)}>
              {auto && <Check size={14}/>}跟随步骤
            </button>
          </div>
          <div className="rhythm-options">
            {rhythms.map((label,i)=><button key={i} aria-pressed={rhythm===i} onClick={()=>changeRhythm(i)}>{label}</button>)}
          </div>
        </div>}
        <div className={'prompt'+(reading?' passage':'')}>
          {!custom && choice < dailyCount && step === 0 && id === 'contact' && <span className="question-label">先读「{material.prompts[1]}」的第一个字</span>}
          {(current.question || custom) && <span className="question-label"><MessageCircle size={15}/>
            {custom ? '我的句子' : useRequest ? '对方说' : '试着回答'}</span>}
          {reading && <span className="reading-count">{source.replace(/[^\p{L}\p{N}]/gu,'').length} 字</span>}
          <div className={'sentence' + (prompt.length > 25 ? ' longer' : '')} aria-live="polite">
            {reading && rhythm!==3 ? prompt.split(/(?<=[，。！？、；\n])|(?<= \/ )/).map((part,i) =>
              <span className="read-group" key={i}>{part.endsWith(' / ') ?
                <>{part.slice(0,-3)}<span className="slash"> / </span></> : part}</span>
            ) : prompt}
          </div>
          <div className="inline">
            {custom && <button className="text-button" onClick={() => setCustom(false)}>用原句</button>}
            <button className="text-button" onClick={() => { setDraft(ownText); setWriting(true) }}><PenLine size={14}/>{custom ? '修改' : '换成自己的话'}</button>
          </div>
        </div>
      </>}
      {dialogue ? <Conversation key={choice} material={material} inactive={stopped} paused={paused}/> :
        <AudioTools key={choice} slot={step+(custom ? 4 : 0)} inactive={stopped}/>}
      <div className="spread practice-bottom">
        <button className="text-button" onClick={() => {setPhase('review');window.scrollTo(0,0)}}>结束本项</button>
        {!paused && !dialogue && <div className="inline">
          {step > 0 && <button className="text-button" onClick={() => move(step-1)}>上一步</button>}
          <button className="primary" onClick={() => { if (isLast) { setPhase('review'); window.scrollTo(0,0) } else move(step+1) }}>
            {isLast ? <>完成练习<Check size={17}/></> : <>下一步<ArrowRight size={17}/></>}
          </button>
        </div>}
      </div>
    </section>
    {review && <section className="card practice-card reflection">
      <div className="inline"><Art index={ex.art}/><div><h1>这次练习，感觉如何？</h1><p>{ex.name} · {material.title}{settings.showTimer && ' · ' + duration(seconds)}</p></div></div>
      <div className="feelings">
        {([['比较轻松', Smile], ['还好', Meh], ['有点费力', Frown]] as const).map(([f, Icon]) =>
          <button key={f} aria-pressed={feeling === f} onClick={() => setFeeling(feeling === f ? '' : f)}><Icon size={22}/>{f}</button>)}
      </div>
      <label>写给自己 <span className="small">（感受和笔记均可跳过）</span>
        <textarea maxLength={500} rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="我说出了什么？下次想试试什么？"/>
      </label>
      <div className="transfer"><Heart size={17}/><p>{ex.transfer}</p></div>
      <div className="actions">
        <button className="text-button" onClick={() => setPhase('active')}>返回练习</button>
        {next && <button className="secondary" onClick={() => save(false)}>保存并退出</button>}
        <button className="primary" onClick={() => save(!!next)}>{next ? '保存并继续' : '保存记录'}<Check size={17}/></button>
      </div>
      {next && <p className="small next-name">下一项 · {exercises[next].name}</p>}
    </section>}
    {!review && <p className="session-caption">按自己的节奏来，停顿、重复都没关系。感觉不适就休息一下。</p>}
    {choosing && <MaterialPicker lesson={id} active={choice} close={() => setChoosing(false)} choose={(_, index) => changeSet(index)}/>}
    {writing && <Modal title="换成自己的话" close={() => setWriting(false)}>
      <p>输入你想练习的内容，仅用于本项练习，不会写入记录。</p>
      <textarea aria-label="自己的话" maxLength={reading ? 1200 : 120} rows={4} placeholder="比如：你好，我想预约周六的时间。" value={draft} onChange={e => setDraft(e.target.value)}/>
      <div className="actions"><button className="secondary" onClick={() => setWriting(false)}>取消</button>
        <button className="primary" disabled={!draft.trim()} onClick={() => { setOwnText(draft.trim()); setWriting(false); setCustom(true) }}>使用这句话</button></div>
    </Modal>}
    {exiting && <Modal title="退出本项练习？" close={() => setExiting(false)}>
      <p>本项尚未保存，退出后会丢弃本项内容和录音。已经保存的记录不受影响。</p>
      <div className="actions"><button className="secondary" onClick={onExit}>放弃并退出</button>
        <button className="primary" onClick={() => setExiting(false)}>返回{review ? '回顾' : '练习'}</button>
      </div>
    </Modal>}
  </main>
}
