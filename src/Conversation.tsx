import { partner } from './materials/topics'
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Download, Lightbulb, RotateCw, Send } from 'lucide-react'
import type { Material } from './materials'
import { AudioTools } from './AudioTools'

type Line = { mine: boolean; text: string }
let serial = 0
const prompts = [
  '你最在意的是什么？可以再说具体一点吗？',
  '如果原来的安排不合适，你还想试试哪种办法？',
  '能举个例子，说说你为什么这样想吗？',
  '你会怎么向一个刚认识的人解释这件事？',
  '如果换成你来问，你想知道什么？',
  '要是只能再说一句话，你最想补充什么？',
]
export function Conversation({material,inactive,paused}:{material:Material;inactive:boolean;paused:boolean}) {
  const chat = window.ManmanChat
  const [availability,setAvailability] = useState(()=>chat?.status() ?? 'unsupported')
  const [useAI,setAI] = useState(availability==='ready')
  const [lines,setLines] = useState<Line[]>([{mine:false,text:material.prompts[1]}])
  const [draft,setDraft] = useState('')
  const [hint,setHint] = useState(false)
  const [round,setRound] = useState(0)
  const [session,reset] = useState(0)
  const [audioBusy,setAudioBusy] = useState(false)
  const [action,setAction] = useState<''|'setup'|'reply'>('')
  const [progress,setProgress] = useState(0)
  const [problem,setProblem] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const id = useRef(0)
  const input = useRef('')
  const suggested = material.prompts[0] === material.title
  const ready = availability === 'ready'
  const ai = useAI && ready
  const pending = action === 'reply'
  const setup = action === 'setup'
  const [expanded,setExpanded] = useState(false)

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
        setLines(old=>[...old,{mine:true,text:sent},{mine:false,text:value}])
        setDraft('')
        setRound(n=>n+1)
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
  function send() {
    const text = draft.trim()
    if (!text || audioBusy || action || inactive) return
    setProblem('')
    if (ai && chat) {
      input.current = text
      setAction('reply')
      id.current = ++serial
      chat.reply(id.current,partner(material.title),JSON.stringify(lines.slice(-6)),text)
    } else {
      const follow = round===0 && suggested ? material.prompts[3] : prompts[round%prompts.length]
      setLines(old=>[...old,{mine:true,text},{mine:false,text:follow}])
      setDraft('')
      setRound(n=>n+1)
      setHint(false)
    }
  }

  return <div className="conversation" hidden={paused}>
    <div className="spread conversation-heading">
      <span>{ai ? '本机 AI 对话' : '话题引导'} · 第 {round+1} 轮</span>
      {ready && <button className="text-button" disabled={!!action} onClick={()=>{setAI(!useAI); setProblem('')}}>{ai ? '改用话题引导' : '启用 AI 对话'}</button>}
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
    <div ref={log} role="log" aria-label="对话内容" className="chat-log">
      {lines.map((line,i)=><p key={i} className={line.mine?'mine':'theirs'}>{line.text}</p>)}
      {pending && <><p className="mine">{input.current}</p><p className="theirs">正在思考…</p></>}
    </div>
    {problem && <p className="chat-error" role="alert">{problem}</p>}
    {!ready && <p className="chat-help">{availability==='unsupported' ? '当前设备使用话题引导。' : ''}引导问题预先写好，不分析你的回答。</p>}
    {ai && <p className="chat-help">千问在本机生成回复，内容可能有误，仅供练习。</p>}
    <button className="text-button chat-hint" aria-expanded={hint} onClick={()=>setHint(!hint)}><Lightbulb size={15}/>{hint ? '收起思路' : '给点思路'}</button>
    {hint && <p className="idea">{round===0 ? (suggested ? '可以聊聊' : '比如说，') + material.prompts[2] : round===1 && !suggested ? '也可以补充一句，'+material.prompts[3] : '先说你最想表达的意思，再补一个细节，或者反问对方一句。'}</p>}
    <AudioTools key={session+'-'+round} slot={0} inactive={inactive || pending} onText={value=>setDraft(value.slice(0,300))} onBusy={setAudioBusy}/>
    <textarea aria-label="我的回答" rows={2} maxLength={300} value={draft} disabled={pending || audioBusy}
      placeholder={window.ManmanAudio ? '语音转写后可以修改，也可以直接打字' : '写下想说的话，或用输入法语音输入'} onChange={e=>setDraft(e.target.value)}/>
    <div className="spread send-row">
      <button className="text-button" disabled={!!action || audioBusy} onClick={()=>{
        setLines([{mine:false,text:material.prompts[1]}]); setDraft(''); setRound(0); setHint(false); setProblem('')
        reset(s=>s+1)
        chat?.leave()
      }}><RotateCw size={14}/>重新开始</button>
      {pending ? <button className="secondary" onClick={cancel}>取消回复</button> :
      <button className="primary" disabled={!draft.trim() || audioBusy || setup} onClick={send}>
        {ai ? <><Send size={16}/>发送</> : <>继续聊<Check size={16}/></>}
      </button>}
    </div>
  </div>
}
