import { stages, pathSteps, pathSets, pictures, nextStage, type Stage } from './path'
import { ExpressionCue, Pace, Picture } from './Stages'
import { saveSample, type Sample } from './Samples'
import { markPhrases, rhythms } from './phrasing'
import { Conversation } from './Conversation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Pause, Play, SlidersHorizontal, ChevronDown, RotateCw, Check, Heart, Timer, MessageCircle, PenLine, Smile, Meh, Frown } from 'lucide-react'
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
  stage?:Stage; id: string; settings: Settings; changeRhythm: (level:number)=>void; next?: string; initialSet: number
  onExit: () => void; onSave: (entry: Entry, proceed: boolean) => void
}

export function Practice({ stage,id, settings, changeRhythm, next, initialSet, onExit, onSave }: Props) {
  const ex = exercises[id]
  const [choice, setChoice] = useState(initialSet)
  const [step, setStep] = useState(0)
  const [choosing, setChoosing] = useState(false)
  const path=stage===undefined?null:stages[stage]
  const follow=stage!==undefined ? stages[nextStage(stage)].title : next ? exercises[next].name : ''
  const title=path?.title??ex.name
  const sets=pathSets(stage,id)
  const material=sets[choice]
  const opening=stage===0, express=stage===1, life=stage===4
  const [options,setOptions]=useState(false)
  const [delay,setDelay]=useState(-1)
  const [details,setDetails]=useState(false)
  const [length,setLength]=useState<number>()
  const [expression,setExpression]=useState('')
  const [ease,setEase]=useState('')
  const [challenge,setChallenge]=useState('')
  const [sample,selectSample]=useState<Sample>()
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const picture=choice%pictures.length
  const words=pictures[picture]
  const useRequest = !life && id === 'support' && choice < dailyCount
  const steps:{title:string;hint:string;question?:boolean}[]=opening ? pathSteps.start : express ? pathSteps.express : life ? pathSteps.life : useRequest ? requestSteps : ex.steps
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
  const seconds = usePracticeTime(stopped || (life&&step===1))
  const current = steps[step]
  const dialogue = id==='dialogue'
  const reading = id==='phrasing' && (!opening||step<2)
  const auto = settings.rhythm == null || settings.rhythm===-1
  const rhythm = opening ? length??(step===0?4:5) : auto ? step : settings.rhythm!
  const cueLength=opening?rhythm:length??[5,0,1,3][step]
  const setName=express ? (step<2?words[0]:material.title) : material.title
  const source = custom ? ownText : express ? ['画面里有什么？',words.slice(1).join(' · '),material.prompts[0],material.prompts[1]][step] : material.prompts[step]
  const prompt = useMemo(()=>reading ? markPhrases(source,rhythm,opening&&!custom) : source,[source,rhythm,reading,opening,custom])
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
    setLength(undefined)
    setOptions(false)
    setStep(to)
    window.scrollTo(0,0)
  }
  function changeSet(index: number) {
    setChoosing(false)
    if (index === choice) return
    setChoice(index)
    selectSample(undefined)
    move(express&&step>=2?2:0)
  }
  function bindSample(key:string,label:string) {
    return {selected:sample?.key===key,onSample:(audio?:Blob)=>{
      selectSample(prev=>audio?{audio,label,key}:prev?.key===key?undefined:prev)
      setError('')
    }}
  }
  async function save(proceed: boolean) {
    if(saving)return
    setSaving(true)
    const now = new Date()
    const key=now.getTime() + '-' + Math.random().toString(36).slice(2)
    if(sample){
      try{ await saveSample(key,sample.audio) }
      catch{ setError('无法保存录音，请检查空间，或取消保留后再保存。');setSaving(false);return }
    }
    onSave({
      id:key,stage,expression,ease,challenge:challenge.trim(),sample:sample?.label,
      lesson: id, set: setName, date: dayKey(now), at: now.getTime(),
      seconds, feeling, note: note.trim(),
    }, proceed)
  }

  return <main className="practice">
    <div className="spread session-top">
      <button className="text-button" disabled={saving} onClick={() => setExiting(true)}><ArrowLeft size={19}/>退出练习</button>
      {!review && <div className="inline">
        {settings.showTimer && <span className="timer"><Timer size={17}/>{elapsed(seconds)}</span>}
        <button className="text-button" onClick={() => setPhase(paused ? 'active' : 'paused')}>{paused ?
          <><Play size={16}/>继续</> : <><Pause size={16}/>暂停</>}</button>
      </div>}
    </div>
    <section className="card practice-card" hidden={review}>
      <div className="spread practice-title">
        <div className="inline"><Art index={ex.art}/><h1>{title}</h1></div>
        {opening||life||(express&&step<2) ? <select className="choose-material" aria-label="选择练习素材" disabled={paused} value={express?picture:choice} onChange={e=>changeSet(+e.target.value)}>
          {(express?pictures.map(p=>p[0]):sets.map(m=>m.title)).map((title,i)=><option key={i} value={i}>{title}</option>)}
        </select>:<button className="choose-material" aria-label="选择练习素材" disabled={paused} onClick={() => setChoosing(true)}>
          <span>{setName}</span><ChevronDown size={16}/>
        </button>}
      </div>
      <div className="spread material-details">
        <span>{path?'阶段 '+(stage!+1)+' / 6 · '+(life?material.scene:express&&step<2?'图说日常':express?material.topic:material.topic):<>{choice === dayIndex(new Date()) && '今日推荐 · '}{material.topic}</>}</span>
        <div className="inline">
        {(dialogue||window.ManmanAudio?.monitor||express||(reading&&rhythm!==3))&&<button className="text-button" disabled={paused} aria-expanded={options} aria-label="练习选项" onClick={()=>setOptions(!options)}><SlidersHorizontal size={15}/>{options?'收起':delay>=0?'耳返开':'选项'}</button>}
        <button className="text-button" disabled={paused} onClick={() => changeSet((choice+1)%sets.length)}><RotateCw size={14}/>下一组</button></div>
      </div>
      {options&&!paused&&window.ManmanAudio?.monitor&&<div className="tune">
        <label className="monitor">录音时耳返
          <select aria-label="耳返延迟" value={delay} onChange={e=>setDelay(+e.target.value)}>
            <option value={-1}>关闭</option><option value={0}>实时</option>
            {[60,120,200,300].map(ms=><option value={ms} key={ms}>延迟 {ms} ms</option>)}
          </select></label>
          <p>戴好耳机，先调低音量。下次开始录音时生效，实际延迟因设备而异。</p>
      </div>}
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
          <p>{reading && !opening && !auto ? (rhythm===3 ? '按自己的习惯停顿，想换成分词提示也可以。' : '斜线是可选的停顿位置。优先保留完整的词，字数可能略有不同。') : current.hint}</p>
          {useRequest && step === 0 && <p className="context-line">你原本想说「{material.prompts[2]}」</p>}
        </div>
        {options&&(express||opening)&&!(opening&&step>=2)&&<div className="rhythms">
          <div className="spread"><span>{opening?'每组长度':'可以试着这样分组'}</span>
            {!opening&&<button className="text-button" onClick={()=>setLength(3)}>收起提示</button>}
          </div>
          <div className="rhythm-options">{[4,5,0,1].map(n=><button key={n} aria-pressed={cueLength===n} onClick={()=>setLength(n)}>
            {({4:'单字',5:opening&&!custom?'双字':'短词',0:'2–3 字',1:'5–6 字'} as Record<number,string>)[n]}
          </button>)}</div>
        </div>}
        {reading && !opening && <div className="rhythms">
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
          {express&&cueLength!==3&&<small className="length-note">{cueLength===5?'一两个字也可以':cueLength===4?'先试试一个字':cueLength===0?'两三个字一组':'试试五六个字一组'}</small>}
          {express&&!custom&&step===0&&<Picture index={picture}/>}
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
          {express&&step===2&&!custom&&<ExpressionCue question={source} change={()=>changeSet((choice+1+Math.floor(Math.random()*(sets.length-1)))%sets.length)}/>}
          {options&&reading&&rhythm!==3&&<Pace key={prompt} groups={prompt.split(/ \/ |[，。！？、；\n]/).filter(Boolean)} stopped={stopped}/>}
          {!life&&<div className="inline">
            {custom && <button className="text-button" onClick={() => setCustom(false)}>用原句</button>}
            <button className="text-button" onClick={() => { setDraft(ownText); setWriting(true) }}><PenLine size={14}/>{custom ? '修改' : '换成自己的话'}</button>
          </div>}
        </div>
      </>}
      {dialogue ? <Conversation options={options} delay={delay} key={choice} material={material} guided={stage===2} inactive={stopped} paused={paused}
          bindSample={bindSample}/> :
        <AudioTools delay={delay} key={choice} {...bindSample(step+'-'+custom,current.title)} slot={step+(custom ? 4 : 0)} inactive={stopped||(life&&step===1)}/>}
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
    {review && <section className="card practice-card reflection" aria-busy={saving}>
      <div className="inline"><Art index={ex.art}/><div><h1>这次练习，感觉如何？</h1><p>{title} · {setName}{settings.showTimer && ' · ' + duration(seconds)}</p></div></div>
      <div className="feelings">
        {([['比较轻松', Smile], ['还好', Meh], ['有点费力', Frown]] as const).map(([f, Icon]) =>
          <button key={f} aria-pressed={feeling === f} onClick={() => setFeeling(feeling === f ? '' : f)}><Icon size={22}/>{f}</button>)}
      </div>
      <button className="text-button link review-more" aria-expanded={details} onClick={()=>setDetails(!details)}>{details?'收起':'多记一点'}<ChevronDown size={15}/></button>
      {details&&<><fieldset className="self-review"><legend>想说的意思传达了吗？</legend>
        {['说清楚了','说了一部分','还想再试'].map(s=><button key={s} aria-pressed={expression===s} onClick={()=>setExpression(expression===s?'':s)}>{s}</button>)}
      </fieldset>
      <fieldset className="self-review"><legend>和上次比，开口时感觉如何？</legend>
        {['更自在','差不多','更紧张'].map(s=><button key={s} aria-pressed={ease===s} onClick={()=>setEase(ease===s?'':s)}>{s}</button>)}
      </fieldset>
      <label className="challenge">想再练的场合（选填）
        <input maxLength={50} placeholder="比如，给陌生人打电话" value={challenge} onChange={e=>setChallenge(e.target.value)}/>
      </label></>}
      {sample&&<div className="spread keep-sample"><p>随记录保留「{sample.label}」{window.ManmanAudio?'前 30 秒以内':''}，仅在本机。</p>
        <button className="text-button" disabled={saving} onClick={()=>{selectSample(undefined);setError('')}}>取消保留</button>
      </div>}
      {error&&<p role="alert">{error}</p>}
      <label>写给自己 <span className="small">（感受和笔记均可跳过）</span>
        <textarea maxLength={500} rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="我说出了什么？下次想试试什么？"/>
      </label>
      {!path&&<div className="transfer"><Heart size={17}/><p>{ex.transfer}</p></div>}
      <div className="actions">
        <button className="text-button" disabled={saving} onClick={() => setPhase('active')}>返回练习</button>
        {follow && <button className="secondary" disabled={saving} onClick={() => save(false)}>保存并退出</button>}
        <button className="primary" disabled={saving} onClick={() => save(!!follow)}>{saving?'保存中…':follow ? '保存并继续' : '保存记录'}<Check size={17}/></button>
      </div>
      {follow && <p className="small next-name">下一项 · {follow}</p>}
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
