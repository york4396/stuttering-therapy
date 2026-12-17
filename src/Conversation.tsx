import { partner } from './materials/topics'
import { modelHistory } from './chatContext'
import { useChatKey } from './useChatKey'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, RotateCw, Send } from 'lucide-react'
import type { Material } from './materials'
import { AudioTools } from './AudioTools'

import { asksQuestion, cleanReply, followup, type Line } from './followup'
import type { BindSample } from './Samples'
import type { ChatDraft } from './progress'
let serial = 0
type Props = {
  material:Material; inactive:boolean; bindSample:BindSample; onReview?:()=>void; onReading?:()=>void
  initial?:ChatDraft; onProgress:(data:ChatDraft)=>void
}
export function Conversation({material,inactive,bindSample,onReview,onReading,initial,onProgress}:Props) {
  const chat = window.ManmanChat
  const request=useRef<{context:Line[];answer:string}>({context:[],answer:''})
  const ready=useChatKey()
  const [lines,setLines] = useState<Line[]>(initial?.lines ?? [{mine:false,text:material.prompts[1]}])
  const [draft,setDraft] = useState(initial?.draft ?? '')
  const [editing,setEditing]=useState(!window.ManmanAudio && !!initial?.editing)
  function discardDraft() {setDraft('');setEditing(false)}
  const round=Math.floor(lines.length/2)
  const [session,reset] = useState(0)
  const [audioBusy,setAudioBusy] = useState(false)
  const [pending,setPending] = useState(false)
  const [problem,setProblem] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const review=useRef<HTMLTextAreaElement>(null)
  const id = useRef(0)
  const canRetry = ready && lines.at(-2)?.online===true
  const unanswered = !lines.at(-1)?.text || lines.at(-1)?.guided
  useLayoutEffect(()=>{
    onProgress({lines,draft,editing})
  },[lines,draft,editing,onProgress])

  useLayoutEffect(()=>{
    const box=review.current
    if(!box)return
    function resize() {
      if(!box)return
      box.style.height='auto'
      box.style.height=(box.scrollHeight+2)+'px'
    }
    resize()
    window.addEventListener('resize',resize)
    return ()=>window.removeEventListener('resize',resize)
  },[editing,draft,pending,inactive])
  useEffect(()=>{
    if (!chat) return
    const resetProblem=()=>setProblem('')
    window.addEventListener('manman-key-changed',resetProblem)
    window.manmanChatEvent = (token,state,value)=>{
      if (id.current !== token || !token) return
      id.current = 0
      setPending(false)
      if (state==='error') { setProblem(value); return }
      const {context,answer}=request.current
      const text=cleanReply(value,context,answer)
      if(!text){setProblem('没收到有效回复，请重试。');return}
      setLines(old=>[...old.slice(0,-1),{mine:false,text}])
    }
    return ()=>{
      id.current = 0
      window.removeEventListener('manman-key-changed',resetProblem)
      delete window.manmanChatEvent
      chat.cancel()
    }
  },[chat])
  useEffect(()=>{
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  },[lines,pending,inactive])

  useEffect(()=>{
    if(!pending)return
    const timeout=setTimeout(()=>{
      if(id.current){cancel();setProblem('回复超时，请重试。')}
    },30000)
    return ()=>clearTimeout(timeout)
  },[pending])
  useEffect(()=>{if(inactive&&pending)cancel()},[inactive,pending])
  function cancel() {
    id.current = 0
    chat?.cancel()
    setPending(false)
  }
  function send(replace=false,spoken?:string) {
    const text=replace?lines.at(-2)?.text||'':(spoken??draft).trim()
    if(!text || (spoken===undefined && audioBusy) || id.current || pending || inactive || (replace&&!canRetry))return
    setProblem('')
    if(chat&&!ready)return
    if(chat&&text.length>1200){setProblem('这段回答太长，未生成回复。可以分几次说。');return}
    const history=replace?lines.slice(0,-2):lines
    if(!replace) {
      // An empty partner line keeps a failed or interrupted turn retryable after a restart.
      // Only the standalone web and Play builds use local prompts.
      let reply=''
      if(!chat)reply=round===0&&material.prompts[0]===material.title
        ?material.prompts[3]:followup(material,history,text).question
      setLines([...lines,{mine:true,text,online:!!chat},{mine:false,text:reply}])
      discardDraft()
    }
    if(chat) {
      request.current={context:lines,answer:text}
      setPending(true)
      id.current=++serial
      chat.reply(id.current,partner(material.title),JSON.stringify(modelHistory(history)),text,replace&&!unanswered)
    }
  }

  return <div className="conversation">
    <div className="spread conversation-heading">
      <span>{ready?'在线 AI · DeepSeek':chat?'语音对话':'自主表达'} · 第 {round+1} 轮</span>
      {chat&&!ready&&<button className="text-button link" disabled={audioBusy} onClick={()=>chat.configure()}>配置在线 AI</button>}
    </div>
    <div ref={log} role="log" aria-label="对话内容" className="chat-log">
      {(pending?lines.slice(0,-1):lines).map((line,i)=>line.text&&!line.guided&&<p key={i} className={line.mine?'mine':'theirs'}>{line.text}</p>)}
      {pending && <p className="theirs">正在思考…</p>}
    </div>
    {problem && <p className="chat-error" role="alert">{problem}</p>}
    {canRetry&&!pending&&<div className="inline">
      <button className="text-button link" disabled={audioBusy} onClick={()=>send(true)}>{problem||unanswered?'重试回复':asksQuestion(lines.at(-1)?.text||'')?'换个问法':'换个回答'}</button>
      {problem&&<button className="text-button" disabled={audioBusy} onClick={()=>chat?.configure()}>管理密钥</button>}
    </div>}
    {chat&&!ready&&<p className="small">配置一次 DeepSeek 密钥即可开始语音对话。</p>}
    <AudioTools {...bindSample(session+'-'+round,'第 '+(round+1)+' 轮回答')} key={session+'-'+round+'-'+ready} slot={ready?4:0}
      inactive={inactive} waiting={pending} onBusy={setAudioBusy}
      onText={ready?text=>send(false,text):undefined}/>
    {(!chat||(!window.ManmanAudio&&ready))&&!editing&&!pending&&<button className="text-button link type-answer" onClick={()=>setEditing(true)}>输入回答</button>}
    {editing&&!pending&&<label className="review-answer">
      我的回答
      {draft.length>300&&<span role="alert">本轮有 {draft.length} 个字。请精简到 300 字以内再发送。</span>}
      <textarea ref={review} aria-label="我的回答" rows={1} maxLength={300} value={draft} disabled={audioBusy}
        placeholder="写下想说的话，或用输入法语音输入" onChange={e=>setDraft(e.target.value)}/>
    </label>}
    {(!!round||editing||pending)&&<div className="spread send-row">
      <button className="text-button" style={{visibility:round||draft?'visible':'hidden'}} disabled={pending || audioBusy} onClick={()=>{
        setLines([{mine:false,text:material.prompts[1]}]); discardDraft(); setProblem('')
        reset(s=>s+1)
        chat?.cancel()
      }}><RotateCw size={14}/>重新开始</button>
      {pending ? <button className="secondary" onClick={cancel}>取消回复</button> : editing&&
      <button className="primary" disabled={!draft.trim() || draft.length>300 || audioBusy} onClick={()=>send()}>
        {ready ? <><Send size={16}/>发送</> : <>继续聊<Check size={16}/></>}
      </button>}
    </div>}
    {onReview&&<div className="spread practice-bottom">
      <button className="text-button back-to-reading" disabled={audioBusy||pending} onClick={onReading}>
        <ArrowLeft size={16}/>返回朗读
      </button>
      <button className={round&&!editing&&!pending?'primary':'text-button link'} disabled={audioBusy||pending} onClick={onReview}>
        完成练习<Check size={17}/>
      </button>
    </div>}
  </div>
}
