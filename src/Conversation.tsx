import { partner } from './materials/topics'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronDown, Download, Lightbulb, RotateCw, Send } from 'lucide-react'
import type { Material } from './materials'
import { AudioTools } from './AudioTools'

import { asksQuestion, cleanReply, followup, type Line } from './followup'
import { markPhrases } from './phrasing'
import type { BindSample } from './Samples'
const progression=[5,0,6,1,2,3]
const lengths=[[4,'单字'],[5,'短词'],[0,'2–3 字'],[6,'约 4 字'],[1,'5–6 字'],[2,'7–8 字'],[3,'自然说']] as const
let serial = 0
export function Conversation({material,inactive,paused,guided,bindSample,options,onReview}:{onReview?:()=>void;options:boolean;material:Material;inactive:boolean;paused:boolean;guided:boolean;bindSample:BindSample}) {
  const chat = window.ManmanChat
  const [pace,setPace]=useState(guided?-1:3)
  const [style,setStyle]=useState('')
  const request=useRef({alternative:0,replace:false,fallback:''})
  const [availability,setAvailability] = useState(()=>chat?.status() ?? 'unsupported')
  const [useAI,setAI] = useState(availability==='ready')
  const [lines,setLines] = useState<Line[]>([{mine:false,text:material.prompts[1]}])
  const [draft,setDraft] = useState('')
  const [editing,setEditing]=useState(false)
  function discardDraft() {setDraft('');setEditing(false)}
  const [hint,setHint] = useState(false)
  const [round,setRound] = useState(0)
  const currentPace=pace===-1?progression[Math.min(round,progression.length-1)]:pace
  const [session,reset] = useState(0)
  const [audioBusy,setAudioBusy] = useState(false)
  const [action,setAction] = useState<''|'setup'|'reply'>('')
  const [progress,setProgress] = useState(0)
  const [problem,setProblem] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const review=useRef<HTMLTextAreaElement>(null)
  const id = useRef(0)
  const input = useRef('')
  const suggested = material.prompts[0] === material.title
  const ready = availability === 'ready'
  const ai = useAI && ready
  const pending = action === 'reply'
  const setup = action === 'setup'
  const [expanded,setExpanded] = useState(false)

  useLayoutEffect(()=>{
    const box=review.current
    if(!box || paused)return
    function resize() {
      if(!box)return
      box.style.height='auto'
      box.style.height=(box.scrollHeight+2)+'px'
    }
    resize()
    window.addEventListener('resize',resize)
    return ()=>window.removeEventListener('resize',resize)
  },[editing,draft,pending,paused])
  useEffect(()=>{
    if (!chat) return
    window.manmanChatEvent = (token,state,value)=>{
      if (id.current !== token || !token) return
      if (state==='progress') { setProgress(Number(value)); return }
      id.current = 0
      setAction('')
      setAvailability(chat.status())
      if (state==='error') setProblem(value)
      if (state==='ready') setAI(true)
      if (state==='reply') {
        const sent = input.current
        const {fallback,replace}=request.current
        setLines(old=>{
          const cleaned=cleanReply(value,old,sent)
          const before=replace?old.slice(0,-1):[...old,{mine:true,text:sent}]
          return [...before,{mine:false,text:cleaned||fallback,guided:!cleaned}]
        })
        if(!replace){discardDraft();setRound(n=>n+1)}
        setHint(false)
      }
    }
    return ()=>{
      id.current = 0
      delete window.manmanChatEvent
      chat.leave()
    }
  },[chat])
  useEffect(()=>{
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  },[lines,pending,paused])

  useEffect(()=>{
    if(!pending)return
    const timeout=setTimeout(()=>{
      if(id.current){cancel();setProblem('这次等得有点久。可以重试，或改用话题引导。')}
    },45000)
    return ()=>clearTimeout(timeout)
  },[pending])
  useEffect(()=>{if(inactive&&pending)cancel()},[inactive,pending])
  function cancel() {
    id.current = 0
    chat?.cancel()
    setAction('')
    setAvailability(chat?.status() ?? 'unsupported')
  }
  function prepare(fromFile:boolean) {
    if (action || !chat) return
    setAction('setup')
    setProblem('')
    setProgress(0)
    id.current = ++serial
    chat.prepare(id.current,fromFile)
  }
  function send(replace=false) {
    const text = replace?lines.at(-2)?.text||'':draft.trim()
    if (!text || text.length>300 || audioBusy || action || inactive) return
    setProblem('')
    if (ai && chat) {
      const alternative=replace?request.current.alternative+1:0
      const history=replace?lines.slice(0,-2):lines
      const {target,question}=followup(material,history,text,alternative)
      request.current={alternative,replace,fallback:question}
      input.current = text
      setAction('reply')
      id.current = ++serial
      const role=style||partner(material.title).split('你的身份是').at(-1)
      chat.reply(id.current,role+'|'+target+'|'+alternative,JSON.stringify(history.slice(-6)),text)
    } else {
      const follow = round===0 && suggested ? material.prompts[3] : followup(material,lines,text).question
      setLines(old=>[...old,{mine:true,text},{mine:false,text:follow}])
      discardDraft()
      setRound(n=>n+1)
      setHint(false)
    }
  }

  return <div className="conversation" hidden={paused}>
    <div className="spread conversation-heading">
      <span>{ai ? '本机 AI · 回复可能有误' : '预设引导'} · 第 {round+1} 轮</span>
      {ready && (options||problem||!useAI) && <button className="text-button" disabled={!!action} onClick={()=>{setAI(!useAI); setProblem('')}}>{ai ? '改用话题引导' : '启用 AI 对话'}</button>}
      {!ready && <span>{window.ManmanAudio ? '离线语音转文字' : '自主表达'}</span>}
    </div>
    {!ready && chat && availability!=='unsupported' && <details className="setup" open={expanded || setup || !!problem} onToggle={e=>setExpanded(e.currentTarget.open)}>
      <summary>启用本机 AI 追问 <span>首次约 328 MB <ChevronDown size={14}/></span></summary>
      <p>下载千问 Qwen3 0.6B 后，对方会接着你的话聊。模型只需下载一次，建议用 Wi-Fi。对话和录音不上传。</p>
      {setup ? <>
        <progress max="100" value={progress}/>
        <div className="spread"><span>{progress===100 ? '正在校验文件' : '准备模型 · '+progress+'%'}</span><button className="text-button" onClick={cancel}>取消</button></div>
      </> : <div className="inline">
        <button className="secondary" onClick={()=>prepare(false)}><Download size={15}/>{availability==='partial' ? '继续下载' : '下载模型'}</button>
        <button className="text-button" onClick={()=>prepare(true)}>导入模型文件</button>
      </div>}
      <p className="model-file">支持导入 Qwen3-0.6B_dynamic_wi4b32_afp32.litertlm</p>
    </details>}
    <div hidden={!options} className="conversation-controls">
      <label>搭档<select aria-label="对话身份" value={style} disabled={!!action||audioBusy||!!round} onChange={e=>{
        setStyle(e.target.value)
        setLines([{mine:false,text:e.target.value?'想和我聊聊「'+material.title+'」吗？发生什么事了？':material.prompts[1]}])
      }}>
        <option value="">场景角色</option>{['朋友','家人','同事','邻居'].map(s=><option key={s}>{s}</option>)}
      </select></label>
      <label>分组提示<select aria-label="回答分组" value={pace} onChange={e=>setPace(Number(e.target.value))}>
        <option value={-1}>逐轮加长</option>
        {lengths.map(([value,name])=><option value={value} key={value}>{name}</option>)}
      </select></label>
    </div>
    <div ref={log} role="log" aria-label="对话内容" className="chat-log">
      {lines.map((line,i)=><p key={i} className={line.mine?'mine':'theirs'}>{line.guided&&<small>话题引导 · </small>}{line.text}</p>)}
      {pending && <>{!request.current.replace&&<p className="mine">{input.current}</p>}<p className="theirs">正在思考…</p></>}
    </div>
    {problem && <p className="chat-error" role="alert">{problem}</p>}
    {options && !ai && <p className="chat-help">{availability==='unsupported' ? '当前设备使用话题引导。' : ''}根据话题和关键词提供预设问题。</p>}
    {options && ai && <p className="chat-help">千问在本机生成回复，内容可能有误，仅供练习。</p>}
    <div className="spread">
    {ai&&round>0&&!pending&&<button className="text-button link" disabled={audioBusy} onClick={()=>send(true)}>{asksQuestion(lines.at(-2)?.text||'')?'换个回答':'换个问法'}</button>}
    <button className="text-button chat-hint" aria-expanded={hint} onClick={()=>setHint(!hint)}><Lightbulb size={15}/>{hint ? '收起思路' : '给点思路'}</button></div>
    {hint && <p className="idea">{round===0 ? (suggested ? '可以聊聊' : '比如说，') + material.prompts[2] : round===1 && !suggested ? '也可以补充一句，'+material.prompts[3] : '先说你最想表达的意思，再补一个细节，或者反问对方一句。'}</p>}
    {currentPace!==3&&round>0&&!draft.trim()&&<p className="chat-help">这一轮可以试试{lengths.find(([n])=>n===currentPace)?.[1]}一组，按自己的节奏说。</p>}
    {currentPace!==3&&(!round||draft.trim())&&<div className="draft-cue"><small>{draft.trim()?'我的话 · 仅作停顿参考':'分组示例 · 可以按自己的节奏说'}</small>
      <p>{markPhrases(draft.trim()||(suggested||style?'我想先说一件最近的小事。':material.prompts[2]),currentPace)}</p>
    </div>}
    <AudioTools {...bindSample(session+'-'+round,'第 '+(round+1)+' 轮回答')} key={session+'-'+round} slot={0}
      inactive={inactive || pending} draft={draft} onDiscard={discardDraft} onBusy={setAudioBusy}
      onText={value=>{setDraft(value);setEditing(true)}}/>
    {!window.ManmanAudio&&!editing&&!pending&&<button className="text-button link type-answer" onClick={()=>setEditing(true)}>输入回答</button>}
    {editing&&!pending&&<label className="review-answer">
      {window.ManmanAudio?'确认识别结果，可直接修改':'我的回答'}
      {draft.length>300&&<span role="alert">本轮有 {draft.length} 个字。请精简到 300 字以内再发送。</span>}
      <textarea ref={review} aria-label="我的回答" rows={1} maxLength={300} value={draft} disabled={audioBusy}
        placeholder={window.ManmanAudio ? '修改识别结果' : '写下想说的话，或用输入法语音输入'} onChange={e=>setDraft(e.target.value)}/>
    </label>}
    {(!!round||editing||pending)&&<div className="spread send-row">
      <button className="text-button" style={{visibility:round||draft?'visible':'hidden'}} disabled={!!action || audioBusy} onClick={()=>{
        setStyle('');setLines([{mine:false,text:material.prompts[1]}]); discardDraft(); setRound(0); setHint(false); setProblem('')
        reset(s=>s+1)
        chat?.leave()
      }}><RotateCw size={14}/>重新开始</button>
      {pending ? <button className="secondary" onClick={cancel}>取消回复</button> : editing&&
      <button className="primary" disabled={!draft.trim() || draft.length>300 || audioBusy || setup} onClick={()=>send()}>
        {ai ? <><Send size={16}/>发送</> : <>继续聊<Check size={16}/></>}
      </button>}
    </div>}
    {onReview&&<div className="practice-bottom">
      <button className={round&&!editing&&!pending?'primary':'text-button link'} disabled={audioBusy||pending} onClick={onReview}>
        回顾练习<ArrowRight size={17}/>
      </button>
    </div>}
  </div>
}
