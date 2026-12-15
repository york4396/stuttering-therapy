import { useEffect, useRef, useState } from 'react'
import { Headphones, LoaderCircle, Mic, Play, Square, Trash2, RotateCcw } from 'lucide-react'
import { nativeSample, PickSample, type ChooseSample } from './Samples'
import { elapsed, useLocal } from './data'

let serial = 0
const delays=[0,60,120,200,300]
const inputs:Record<string,string>={
  bluetooth:'蓝牙麦克风',wired:'有线耳机麦克风',phone:'手机麦克风',external:'外接麦克风',unknown:'麦克风来源未知',
}
type Live = 'off'|'starting'|'on'
type Mode = 'idle' | 'transcribing' | 'requesting' | 'recording' | 'finishing' | 'playing'
const problems: Record<string, string> = {
  headphones:'耳返已关闭，请确认耳机已连接并可播放声音。',
  denied: '还没有麦克风权限。请在应用设置的「权限」中允许使用麦克风。',
  muted: '系统麦克风已关闭。请打开手机的麦克风访问开关后重试。',
  busy: '无法启动麦克风。请先结束通话或关闭其他录音应用，再试一次。',
  silent: '录音没有声音。请检查手机的麦克风开关、耳机或其他正在录音的应用。',
  interrupted: '录音中断，请再试一次。',
  short: '录音太短了，请说完后再点停止。',
  noText: '没能听清这段话。可以点「重新识别」或「重录」。',
  playError: '未能播放录音。请检查耳机或扬声器后重试。',
  volume: '请调高手机的媒体音量后重试。',
}

export type AudioProps = {
  onSample?: ChooseSample
  selected?: boolean
  draft?: string
  slot: number
  inactive: boolean
  onText?: (text: string) => void
  onDiscard?: () => void
  onBusy?: (busy: boolean) => void
}
export function AndroidAudio({ audio, slot, inactive, onText, onDiscard, onBusy, onSample, selected, draft }: AudioProps & {
  audio: NonNullable<Window['ManmanAudio']>
}) {
  const [mode, setMode] = useState<Mode>('idle')
  const [live,setLive]=useState<Live>('off')
  const [delay,setDelay]=useLocal<number>('earDelay',0,ms=>delays.includes(ms))
  const [source,setSource]=useState('')
  const [clipSources,setClipSources]=useState<Record<number,string>>({})
  const [earError,setEarError]=useState('')
  const ear=useRef(0)
  const actual=useRef('')
  const [seconds, setSeconds] = useState(0)
  const [clips, setClips] = useState<Record<number,number>>({})
  const [error, setError] = useState('')
  const token = useRef(0)
  const current = useRef<Mode>('idle')
  const capturedSlot = useRef(slot)
  const prefix=useRef('')
  const recording=useRef({prefix:'',clear:onSample})
  const active = useRef({slot,inactive,onText,onBusy,onDiscard})
  active.current = {slot,inactive,onText,onBusy,onDiscard}
  const change = (next: Mode) => {
    current.current = next
    active.current.onBusy?.(next !== 'idle')
    setMode(next)
  }
  function stopLive() {
    const id=ear.current
    ear.current=0
    if(id)audio.stop(id)
    setLive('off')
  }
  function toggleLive() {
    if(ear.current) {stopLive();return}
    if(inactive || !audio.listen)return
    setEarError('')
    setError('')
    if(current.current!=='recording')setSource('')
    ear.current=++serial
    setLive('starting')
    audio.listen(ear.current,delay)
  }
  function stop() {
    if (current.current === 'idle' || current.current === 'finishing') return
    if (current.current === 'recording') {
      change('finishing')
      audio.stop(token.current)
    } else {
      const id = token.current
      token.current = 0
      if (current.current === 'playing') audio.silence()
      else audio.stop(id)
      change('idle')
    }
  }
  useEffect(() => {
    window.manmanInput=(id,key)=>{
      if(!id || (id!==ear.current && id!==token.current))return
      actual.current=inputs[key]||inputs.unknown
      setSource(actual.current)
    }
    window.manmanTranscript = (id,text) => {
      if (token.current !== id || !id || current.current !== 'transcribing') return
      token.current = 0
      change('idle')
      if (!active.current.inactive && capturedSlot.current === active.current.slot) active.current.onText?.(prefix.current+text)
    }
    window.manmanAudioEvent = (id,status,duration) => {
      if(id && ear.current===id) {
        if(status==='listening')setLive('on')
        else {
          ear.current=0
          setLive('off')
          setEarError(problems[status]?status:'')
        }
        return
      }
      if (!id || token.current !== id) return
      if (status === 'recording') {
        if (current.current === 'requesting') { setSeconds(0); change('recording') }
        return
      }
      const key = capturedSlot.current
      const visible = active.current.slot === key && !active.current.inactive
      if (status === 'ready') {
        setClipSources(prev=>({...prev,[key]:actual.current}))
        recording.current.clear?.()
        prefix.current=recording.current.prefix
        setClips(prev => ({...prev,[key]:duration}))
        if (visible && active.current.onText) {
          if(!prefix.current)active.current.onDiscard?.()
          token.current = ++serial
          change('transcribing')
          audio.transcribe(token.current,key)
          return
        }
      }
      token.current = 0
      setError(visible && problems[status] ? status : '')
      change('idle')
    }
    return () => {
      token.current = 0
      ear.current=0
      delete window.manmanInput
      delete window.manmanAudioEvent
      delete window.manmanTranscript
      audio.clear()
    }
  }, [audio])
  useEffect(() => {
    stop()
    if(inactive)stopLive()
    setError('')
    setEarError('')
  }, [slot, inactive])
  useEffect(() => {
    if (mode !== 'recording') return
    const started = performance.now()
    const timer = window.setInterval(() => setSeconds(Math.min(120, Math.floor((performance.now()-started)/1000))), 250)
    return () => clearInterval(timer)
  }, [mode])

  function begin(next: 'requesting' | 'playing' | 'transcribing', append=false) {
    if (current.current !== 'idle') return
    const id = ++serial
    token.current = id
    capturedSlot.current = slot
    setError('')
    change(next)
    if (next === 'requesting') {
      recording.current={prefix:append?draft||'':'',clear:onSample}
      if(!ear.current){actual.current='';setSource('')}
      setEarError('')
      audio.record(id,slot)
    }
    if (next === 'playing') {stopLive();audio.replay(id,slot)}
    if (next === 'transcribing') audio.transcribe(id,slot)
  }
  function remove() {
    stop()
    audio.forget(slot)
    onSample?.()
    onDiscard?.()
    setError('')
    setClips(prev => ({...prev,[slot]:0}))
  }
  const clipMs = clips[slot]
  const playing = mode === 'playing'
  const label=source?source+' · ':''
  const hint = problems[error] || (mode === 'recording' ? label+'录音中，最长 2 分钟' :
    mode === 'requesting' ? '正在连接麦克风…' :
    mode === 'transcribing' ? '正在本机识别，转写后可以修改。' :
    live==='starting' ? '正在连接耳机…' :
    live==='on' ? label+(clipMs?'耳返中 · 录音 '+elapsed(Math.ceil(clipMs/1000)):'仅耳返，未录音') :
    clipMs ? [clipSources[slot],'录音 '+elapsed(Math.ceil(clipMs/1000))].filter(Boolean).join(' · ') :
    onText ? '说完点停止，确认文字后再发送。' : audio.listen ? '使用耳返前请戴好耳机，先调低音量。' : '录音可选，仅在本机回听。')
  return <div className="audio-tools" hidden={inactive}>
    <div className="audio-row native-row">
      {audio.listen&&<button className="secondary ear-button" aria-pressed={live!=='off'}
        disabled={live==='off'&&(playing||mode==='requesting'||mode==='finishing'||mode==='transcribing')} onClick={toggleLive}>
        {live==='starting'?<LoaderCircle size={17}/>:<Headphones size={17}/>}
        {live==='on'?'关闭耳返':live==='starting'?'取消耳返':'开启耳返'}
      </button>}
      {mode === 'recording' ? <button className="secondary recording" onClick={stop}>
        <Square size={13} fill="currentColor"/>停止录音 {elapsed(seconds)}
      </button> : mode === 'requesting' || mode === 'transcribing' ? <button className="secondary" onClick={stop}>
        <LoaderCircle size={18}/>{mode==='requesting' ? '取消录音' : '取消识别'}
      </button> : mode === 'finishing' ? <button className="secondary" disabled>正在结束录音</button> :
        <button className="secondary" disabled={playing||live==='starting'} onClick={() => begin('requesting')}>
          {clipMs ? <><RotateCcw size={16}/>重录</> : <><Mic size={18}/>{onText ? '语音回答' : '录音回听'}</>}
        </button>}
    </div>
    {live==='on'&&<label className="live-delay">耳返延迟
      <select aria-label="耳返延迟" value={delay} onChange={e=>{
        const next=Number(e.target.value)
        setDelay(next)
        if(ear.current)audio.setDelay?.(ear.current,next)
      }}>{delays.map(ms=><option key={ms} value={ms}>{ms?ms+' 毫秒':'实时'}</option>)}</select>
    </label>}
    {!!clipMs && (mode==='idle'||playing) && <div className="replay">
          <button className="secondary" onClick={playing ? stop : () => begin('playing')}>
            {playing ? <><Square size={15}/>停止回听</> : <><Play size={17}/>播放录音</>}
          </button>
          <button className="icon-btn" aria-label="删除录音" title="删除录音" onClick={remove}><Trash2 size={17}/></button>
    </div>}
    <p className="small" role="status">{hint}</p>
    {earError&&<p role="alert" className="small">{problems[earError]}</p>}
    {(error==='denied'||earError==='denied')&&<button className="text-button" onClick={()=>audio.settings()}>打开应用设置</button>}
    {mode==='idle'&&(clipMs>0||draft)&&<div className="clip-actions">
      {onText&&draft&&draft.length<300&&<button className="text-button link" onClick={()=>begin('requesting',true)}>接着说</button>}
      {clipMs>0&&onText&&<button className="text-button" onClick={()=>begin('transcribing')}>重新识别</button>}
      {clipMs>0&&audio.sampleChunk&&onSample&&<PickSample key={slot+'-'+clipMs} get={()=>nativeSample(slot)} selected={selected} select={onSample}/>}
    </div>}
  </div>
}
