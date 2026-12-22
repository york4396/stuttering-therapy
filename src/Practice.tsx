import { stages, pathSteps, pathSets, pictures, type Stage } from './path'
import { ExpressionCue, Picture } from './Stages'
import { saveSample, type Sample } from './Samples'
import { markPhrases, rhythms } from './phrasing'
import { Conversation } from './Conversation'
import { saveProgress, useBackground, type ChatDraft, type Progress, type PracticePhase } from './progress'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, SlidersHorizontal, ChevronDown, RotateCw, Check, Heart, MessageCircle, Smile, Meh, Frown } from 'lucide-react'
import { exercises } from './content'
import { dailyCount, dayIndex, practiceOrder, requestSteps } from './materials'
import { MaterialPicker } from './MaterialPicker'
import { type Settings, type Entry, duration, dayKey } from './data'
import { Art, Modal } from './ui'
import { AudioTools } from './AudioTools'
import { PracticeAudio } from './PracticeAudio'

function usePracticeTime(stopped:boolean, initial=0) {
  const sum = useRef(initial*1000)
  const [seconds, setSeconds] = useState(initial)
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
  initial?:Progress; stage?:Stage; id: string; settings: Settings; changeRhythm: (level:number)=>void; daily: boolean; initialSet: number
  onExit: () => void; onSave: (entry: Entry) => void
}

export function Practice({ initial,stage,id:initialLesson, settings, changeRhythm, daily, initialSet, onExit, onSave }: Props) {
  // The daily reading and conversation share one clock, one optional clip and one review.
  const [readTitle,setReadTitle]=useState(initial?.readTitle ?? '')
  const [previousScene,setPreviousScene]=useState(initial?.previousScene)
  const [full,setFull]=useState(initial?.full ?? false)
  const [readingBusy,setReadingBusy]=useState(false)
  const id=readTitle?'dialogue':initialLesson
  const ex = exercises[id]
  const [choice, setChoice] = useState(initialSet)
  const [step, setStep] = useState(initial?.step ?? 0)
  const [choosing, setChoosing] = useState(false)
  const path=stage===undefined?null:stages[stage]
  const title=daily&&readTitle?'语音对话':path?.title??ex.name
  const sets=pathSets(stage,id)
  const material=sets[choice]
  const opening=stage===0, express=stage===1, life=stage===4
  const [options,setOptions]=useState(initial?.options ?? false)
  const [details,setDetails]=useState(initial?.details ?? false)
  const [length,setLength]=useState<number|undefined>(initial?.length)
  const [chat,setChat]=useState<ChatDraft|undefined>(initial?.chat)
  const [expression,setExpression]=useState(initial?.expression ?? '')
  const [ease,setEase]=useState(initial?.ease ?? '')
  const [challenge,setChallenge]=useState(initial?.challenge ?? '')
  const [sample,selectSample]=useState<Sample>()
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const picture=choice%pictures.length
  const words=pictures[picture]
  const useRequest = !life && id === 'support' && choice < dailyCount
  const steps:{title:string;hint:string;question?:boolean}[]=opening ? pathSteps.start : express ? pathSteps.express : life ? pathSteps.life : useRequest ? requestSteps : ex.steps
  const [phase, setPhase] = useState<PracticePhase>(initial?.phase ?? 'active')
  const [exiting, setExiting] = useState(false)
  const [feeling, setFeeling] = useState(initial?.feeling ?? '')
  const [note, setNote] = useState(initial?.note ?? '')
  const review = phase === 'review'
  const stopped = phase !== 'active' || exiting || choosing
  const background=useBackground()
  const seconds = usePracticeTime(stopped || background || (life&&step===1),initial?.seconds)
  const current = steps[step]
  const dialogue = id==='dialogue'
  const reading = id==='phrasing' && (!opening||step<2)
  const auto = settings.rhythm == null || settings.rhythm===-1
  const stepRhythm = rhythms[step]?.[0] ?? 0
  const rhythm = opening ? length??(step===0?4:5) : auto ? stepRhythm : settings.rhythm!
  const [practiceDate]=useState(()=>new Date())
  const count=daily&&reading ? dailyCount : sets.length
  const order=useMemo(()=>practiceOrder(practiceDate,count),[practiceDate,count])
  const nextChoice = !opening&&(reading||dialogue)
    ? order[(order.indexOf(choice)+1)%count] : (choice+1)%count
  const cueLength=opening?rhythm:length??[5,0,1,3][step]
  const setName=express ? (step<2?words[0]:material.title) : material.title
  const summary=readTitle?readTitle+' · '+setName:setName
  const source = daily&&reading&&full ? material.prompts[2] : express ? ['画面里有什么？',words.slice(1).join(' · '),material.prompts[0],material.prompts[1]][step] : material.prompts[step]
  const prompt = useMemo(()=>reading ? markPhrases(source,rhythm,opening) : source,[source,rhythm,reading,opening])
  const isLast = step === steps.length - 1

  useLayoutEffect(()=>{
    const saveDraft=()=>saveProgress({
      id:initialLesson,index:choice,stage,daily,readTitle,previousScene,step,full,options,length,phase,seconds,chat,
      scroll:window.scrollY,feeling,note,details,expression,ease,challenge,
    })
    saveDraft()
    window.addEventListener('pagehide',saveDraft)
    return ()=>window.removeEventListener('pagehide',saveDraft)
  },[initialLesson,choice,stage,daily,readTitle,previousScene,step,full,options,length,phase,seconds,chat,
    feeling,note,details,expression,ease,challenge,background])
  function move(to: number) {
    setLength(undefined)
    setOptions(false)
    setStep(to)
    window.scrollTo(0,0)
  }
  function changeSet(index: number) {
    setChoosing(false)
    if (index === choice) return
    setChoice(index)
    setChat(undefined)
    setPreviousScene(undefined)
    if(!dialogue)setFull(false)
    setReadingBusy(false)
    selectSample(prev=>readTitle && prev?.key.startsWith('reading-')?prev:undefined)
    move(express&&step>=2?2:0)
  }
  function switchRhythm(level:number) {
    if (readingBusy) return
    const next = level===-1 ? stepRhythm : level
    if(next!==rhythm) {
      // Preserve the current step and expanded view when swapping passages.
      setChoice(nextChoice)
      setChat(undefined)
      setPreviousScene(undefined)
      window.scrollTo(0,0)
    }
    if(level===-1 || next!==rhythm) changeRhythm(level)
  }
  function bindSample(key:string,label:string) {
    return {selected:sample?.key===key,onSample:(audio?:Blob)=>{
      selectSample(prev=>audio?{audio,label,key}:prev?.key===key?undefined:prev)
      setError('')
    }}
  }
  function enterDialogue() {
    setReadTitle(setName)
    setChoice(previousScene ?? choice)
    setPreviousScene(undefined)
    move(0)
  }
  function returnToReading() {
    // The conversation picker may have moved away from the paired scene.
    const index=exercises.phrasing.materials.findIndex(m=>m.title===readTitle)
    setPreviousScene(choice)
    setChoice(index>=0 && index<dailyCount ? index : dayIndex(new Date()))
    setReadTitle('')
    move(0)
  }
  function reviewNow() {
    setPhase('review')
    window.scrollTo(0,0)
  }
  async function save() {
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
      lesson:id, daily:daily||undefined, set:summary, date: dayKey(now), at: now.getTime(),
      seconds, feeling, note: note.trim(),
    })
  }

  return <PracticeAudio background={background} active={phase==='active'&&!exiting&&!(life&&step===1)}>
  <main className="practice">
    <div className="session-top">
      <button className="text-button" disabled={saving} onClick={() => setExiting(true)}><ArrowLeft size={19}/>退出练习</button>
    </div>
    <section className="card practice-card" hidden={review}>
      <div className="spread practice-title">
        <div className="inline"><Art index={ex.art}/><h1>{title}</h1></div>
        {opening||life||(express&&step<2) ? <select className="choose-material" aria-label="选择练习素材" value={express?picture:choice} onChange={e=>changeSet(+e.target.value)}>
          {(express?pictures.map(p=>p[0]):sets.map(m=>m.title)).map((title,i)=><option key={i} value={i}>{title}</option>)}
        </select>:<button className="choose-material" aria-label="选择练习素材" disabled={readingBusy} onClick={() => setChoosing(true)}>
          <span>{setName}</span><ChevronDown size={16}/>
        </button>}
      </div>
      <div className="spread material-details">
        <span>{daily?material.topic:path?(life?material.scene:express&&step<2?'图说日常':material.topic):<>{choice === dayIndex(practiceDate) && '今日推荐 · '}{material.topic}</>}</span>
        <div className="inline">
        {(express||(opening&&reading))&&<button className="text-button" aria-expanded={options} aria-label="练习选项" onClick={()=>setOptions(!options)}><SlidersHorizontal size={15}/>{options?'收起':'选项'}</button>}
        <button className="text-button" disabled={readingBusy} onClick={() => changeSet(nextChoice)}><RotateCw size={14}/>下一组</button></div>
      </div>
      {!daily && !dialogue && <div className="stepper" aria-label={'第 ' + (step + 1) + ' 步，共 ' + steps.length + ' 步'}>
        {steps.map((s,i) => <span key={s.title} className={i <= step ? 'filled' : ''}/>)}
      </div>}
      {!dialogue && <>
        {!daily&&<div className="instruction" aria-live="polite">
          <h2><span>{step + 1} / {steps.length}</span>{current.title}</h2>
          <p>{reading && !opening && !auto ? (rhythm===3 ? '按自己的习惯停顿，想换成分词提示也可以。' : '斜线是可选的停顿位置。优先保留完整的词，字数可能略有不同。') : current.hint}</p>
          {useRequest && step === 0 && <p className="context-line">你原本想说「{material.prompts[2]}」</p>}
        </div>}
        {options&&(express||opening)&&!(opening&&step>=2)&&<div className="rhythms">
          <div className="spread"><span>{opening?'每组长度':'可以试着这样分组'}</span>
            {!opening&&<button className="text-button" onClick={()=>setLength(3)}>收起提示</button>}
          </div>
          <div className="rhythm-options">{[4,5,0,1].map(n=><button key={n} aria-pressed={cueLength===n} onClick={()=>setLength(n)}>
            {({4:'单字',5:opening?'双字':'短词',0:'2–3 字',1:'5–6 字'} as Record<number,string>)[n]}
          </button>)}</div>
        </div>}
        {reading && !opening && <div className="rhythms">
          {!daily&&<div className="spread"><span>每组长度</span>
            <button className="text-button" disabled={readingBusy} aria-pressed={auto} onClick={()=>switchRhythm(-1)}>
              {auto && <Check size={14}/>}跟随步骤
            </button>
          </div>}
          <div className="rhythm-options" role="group" aria-label="每组长度">
            {rhythms.map(([value,label])=><button key={value} disabled={readingBusy} aria-pressed={rhythm===value} onClick={()=>switchRhythm(value)}>{label}</button>)}
          </div>
        </div>}
        <div className={'prompt'+(reading?' passage':'')}>
          {express&&cueLength!==3&&<small className="length-note">{cueLength===5?'一两个字也可以':cueLength===4?'先试试一个字':cueLength===0?'两三个字一组':'试试五六个字一组'}</small>}
          {express&&step===0&&<Picture index={picture}/>}
          {choice < dailyCount && step === 0 && id === 'contact' && <span className="question-label">先读「{material.prompts[1]}」的第一个字</span>}
          {current.question && <span className="question-label"><MessageCircle size={15}/>
            {useRequest ? '对方说' : '试着回答'}</span>}
          {reading && <div className="passage-heading">
            <span className="reading-count">{source.replace(/[^\p{L}\p{N}]/gu,'').length} 字</span>
            {daily&&<button className="passage-toggle" aria-expanded={full} aria-controls="reading-text" onClick={()=>setFull(!full)}>
              {full?'收起全文':'展开全文'}<ChevronDown size={16} aria-hidden="true"/>
            </button>}
          </div>}
          <div id={reading?'reading-text':undefined} className={'sentence' + (prompt.length > 25 ? ' longer' : '')} aria-live="polite">
            {reading && rhythm!==3 ? prompt.split(/(?<=[，。！？、；\n])|(?<= \/ )/).map((part,i) =>
              <span className="read-group" key={i}>{part.endsWith(' / ') ?
                <>{part.slice(0,-3)}<span className="slash"> / </span></> : part}</span>
            ) : prompt}
          </div>
          {express&&step===2&&<ExpressionCue question={source} change={()=>changeSet((choice+1+Math.floor(Math.random()*(sets.length-1)))%sets.length)}/>}
        </div>
      </>}
      {dialogue ? <Conversation initial={chat} onProgress={setChat} key={choice} material={material} inactive={stopped}
          onReading={daily?returnToReading:undefined} onReview={daily?reviewNow:undefined} bindSample={bindSample}/> :
        <AudioTools key={choice} onBusy={reading&&!opening?setReadingBusy:undefined} {...bindSample('reading-'+choice+'-'+step,reading&&!opening?'朗读 · '+setName:current.title)} slot={step} inactive={stopped||(life&&step===1)}/>}
      {daily ? reading&&<div className="practice-bottom reading-actions">
        <button className="primary" disabled={readingBusy} onClick={enterDialogue}>进入对话<ArrowRight size={17}/></button>
      </div> : <div className="spread practice-bottom">
        <button className="text-button" onClick={reviewNow}>结束本项</button>
        {!dialogue && <div className="inline">
          {step > 0 && <button className="text-button" onClick={() => move(step-1)}>上一步</button>}
          <button className="primary" onClick={() => isLast?reviewNow():move(step+1)}>
            {isLast ? <>完成练习<Check size={17}/></> : <>下一步<ArrowRight size={17}/></>}
          </button>
        </div>}
      </div>}
    </section>
    {review && <section className="card practice-card reflection" aria-busy={saving}>
      <div className="inline"><Art index={ex.art}/><div><h1>这次练习，感觉如何？</h1><p>{daily?summary:title+' · '+setName}{settings.showTimer && ' · ' + duration(seconds)}</p></div></div>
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
      {!daily&&!path&&<div className="transfer"><Heart size={17}/><p>{ex.transfer}</p></div>}
      <div className="actions">
        <button className="text-button" disabled={saving} onClick={() => setPhase('active')}>返回练习</button>
        <button className="primary" disabled={saving} onClick={save}>{saving?'保存中…':'保存记录'}<Check size={17}/></button>
      </div>
    </section>}
    {!review && <p className="session-caption">按自己的节奏来，停顿、重复都没关系。感觉不适就休息一下。</p>}
    {choosing && <MaterialPicker paired={daily&&reading} date={practiceDate} lesson={id} active={choice} close={() => setChoosing(false)} choose={(_, index) => changeSet(index)}/>}
    {exiting && <Modal title="退出练习？" close={() => setExiting(false)}>
      <p>本次练习尚未保存，退出后会丢弃本次内容和录音。已经保存的记录不受影响。</p>
      <div className="actions"><button className="secondary" onClick={onExit}>放弃并退出</button>
        <button className="primary" onClick={() => setExiting(false)}>返回{review ? '回顾' : '练习'}</button>
      </div>
    </Modal>}
  </main>
  </PracticeAudio>
}
