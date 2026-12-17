import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Headphones, LoaderCircle, Mic, Play, Send, Square, Trash2, RotateCcw } from 'lucide-react'
import { nativeSample, PickSample, type ChooseSample } from './Samples'
import { elapsed } from './data'
import { punctuateSpeech } from './punctuation'
import { delays, nextAudioId, usePracticeAudio } from './PracticeAudio'

type Mode = 'idle' | 'transcribing' | 'requesting' | 'recording' | 'finishing' | 'playing'
const problems: Record<string, string> = {
  headphones:'耳返已关闭，请确认耳机已连接并可播放声音。',
  denied: '还没有麦克风权限。请在应用设置的「权限」中允许使用麦克风。',
  muted: '系统麦克风已关闭。请打开手机的麦克风访问开关后重试。',
  busy: '无法启动麦克风。请先结束通话或关闭其他录音应用，再试一次。',
  silent: '录音没有声音。请检查手机的麦克风开关、耳机或其他正在录音的应用。',
  interrupted: '录音中断，请再试一次。',
  short: '录音太短了，请说完后再点停止。',
  noText: '没能识别出文字，可以重录或重试。',
  playError: '未能播放录音。请检查耳机或扬声器后重试。',
  volume: '请调高手机的媒体音量后重试。',
}

export type AudioProps = {
  onSample?: ChooseSample
  selected?: boolean
  slot: number
  inactive: boolean
  waiting?: boolean
  onText?: (text: string) => void
  onBusy?: (busy: boolean) => void
}
export function AndroidAudio({ audio, slot, inactive, waiting, onText, onBusy, onSample, selected }: AudioProps & {
  audio: NonNullable<Window['ManmanAudio']>
}) {
  const [mode, setMode] = useState<Mode>('idle')
  const monitor=usePracticeAudio()
  const {recorder,live,delay,setDelay,error:earError,setPlaying}=monitor
  const [source,setSource]=useState('')
  const [clipSources,setClipSources]=useState<Record<number,string>>({})
  const actual=useRef('')
  const [seconds, setSeconds] = useState(0)
  const [clips, setClips] = useState<Record<number,number>>({})
  const [error, setError] = useState('')
  const token = useRef(0)
  const current = useRef<Mode>('idle')
  const capturedSlot = useRef(slot)
  const recording=useRef({send:false,clear:onSample})
  const active = useRef({slot,inactive:inactive||monitor.background,onText,onBusy})
  active.current = {slot,inactive:inactive||monitor.background,onText,onBusy}
  const change = (next: Mode) => {
    if(current.current==='playing'&&next!=='playing')setPlaying(false)
    current.current = next
    active.current.onBusy?.(next !== 'idle')
    setMode(next)
  }
  function stop(send=false) {
    if (current.current === 'idle' || current.current === 'finishing') return
    if (current.current === 'recording') {
      recording.current.send=send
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
  useLayoutEffect(() => {
    recorder.current={
      input(id,label) {
        if(token.current!==id)return
        actual.current=label
        setSource(label)
      },
      transcript(id,text,problem) {
        if (token.current !== id || !id || current.current !== 'transcribing') return
        token.current = 0
        change('idle')
        if (active.current.inactive || capturedSlot.current!==active.current.slot)return
        if(problem)setError(problem)
        else if(text.trim())active.current.onText?.(punctuateSpeech(text))
        else setError('noText')
      },
      event(id,status,duration) {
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
          setClips(prev => ({...prev,[key]:duration}))
          if (recording.current.send && visible && active.current.onText) {
            token.current = nextAudioId()
            change('transcribing')
            audio.transcribe(token.current,key)
            return
          }
        }
        token.current = 0
        setError(visible && problems[status] ? status : '')
        change('idle')
      }
    }
    return () => {
      token.current = 0
      recorder.current=null
      audio.clearClips?.()
      if(current.current==='playing')setPlaying(false)
    }
  }, [audio,recorder,setPlaying])
  useEffect(() => {
    stop()
    setError('')
  }, [slot, inactive, monitor.background])
  useEffect(() => {
    if (mode === 'transcribing') {
      const id=token.current
      const timeout=window.setTimeout(()=>{
        if(current.current!=='transcribing'||token.current!==id)return
        stop()
        setError('语音识别超时，请检查网络后重试。')
      },60000)
      return ()=>window.clearTimeout(timeout)
    }
    if (mode !== 'recording') return
    const started = performance.now()
    const timer = window.setInterval(() => setSeconds(Math.min(120, Math.floor((performance.now()-started)/1000))), 250)
    return () => clearInterval(timer)
  }, [mode])

  function begin(next: 'requesting' | 'playing' | 'transcribing') {
    if (current.current !== 'idle') return
    const id = nextAudioId()
    token.current = id
    capturedSlot.current = slot
    setError('')
    change(next)
    if (next === 'requesting') {
      recording.current={send:false,clear:onSample}
      actual.current=live==='on'?monitor.source:''
      setSource(actual.current)
      audio.record(id,slot)
    }
    if (next === 'playing') {monitor.holdForReplay();audio.replay(id,slot)}
    if (next === 'transcribing') audio.transcribe(id,slot)
  }
  function remove() {
    stop()
    audio.forget(slot)
    onSample?.()
    setError('')
    setClips(prev => ({...prev,[slot]:0}))
  }
  const clipMs = clips[slot]
  const playing = mode === 'playing'
  const input=mode==='recording'?source:monitor.source
  const label=input?input+' · ':''
  const hint = problems[error] || error || (mode === 'recording' ? label+(onText?'点「发送」上传本段语音至 DeepSeek':'录音中，最长 2 分钟') :
    mode === 'requesting' ? '正在连接麦克风…' :
    mode === 'transcribing' ? 'DeepSeek 正在识别语音…' :
    live==='starting' ? '正在连接耳机…' :
    live==='suspended' ? '回听结束后会恢复耳返。' :
    clipMs&&onText&&!waiting ? '点「发送录音」上传本段语音至 DeepSeek' :
    live==='on' ? label+(clipMs&&!waiting?'耳返中 · 录音 '+elapsed(Math.ceil(clipMs/1000)):'仅耳返，未录音') :
    clipMs ? [clipSources[slot],'录音 '+elapsed(Math.ceil(clipMs/1000))].filter(Boolean).join(' · ') :
    onText ? '点「发送」上传本段语音至 DeepSeek。' : audio.listen ? '使用耳返前请戴好耳机，先调低音量。' : '录音可选，仅在本机回听。')
  return <div className="audio-tools" hidden={inactive||(waiting&&live==='off'&&!earError)}>
    <div className="audio-row native-row">
      {audio.listen&&<button className="secondary ear-button" aria-pressed={live!=='off'}
        disabled={live==='off'&&(playing||mode==='requesting'||mode==='finishing'||mode==='transcribing')} onClick={()=>{setError('');monitor.toggle()}}>
        {live==='starting'?<LoaderCircle size={17}/>:<Headphones size={17}/>}
        {live==='off'?'开启耳返':live==='starting'?'取消耳返':'关闭耳返'}
      </button>}
      {waiting ? null : mode==='recording' && onText ?
        <button className="primary recording send-voice" aria-label="发送" onClick={()=>stop(true)}>
          <Send size={16}/>发送 {elapsed(seconds)}
        </button> : mode === 'recording' ? <button className="secondary recording" onClick={()=>stop()}>
        <Square size={13} fill="currentColor"/>停止录音 {elapsed(seconds)}
      </button> : mode === 'requesting' || mode === 'transcribing' ? <button className="secondary" onClick={()=>stop()}>
        <LoaderCircle size={18}/>{mode==='requesting' ? '取消录音' : '取消识别'}
      </button> : mode === 'finishing' ? <button className="secondary" disabled>正在结束录音</button> :
        <button className="secondary" disabled={playing||live==='starting'} onClick={() => begin('requesting')}>
          {clipMs ? <><RotateCcw size={16}/>重录</> : <><Mic size={18}/>{onText ? '语音回答' : '录音回听'}</>}
        </button>}
    </div>
    {mode==='recording'&&onText&&<button className="text-button" onClick={()=>stop()}>暂不发送</button>}
    {live==='on'&&<label className="live-delay">耳返延迟
      <select aria-label="耳返延迟" value={delay} onChange={e=>setDelay(Number(e.target.value))}>{delays.map(ms=><option key={ms} value={ms}>{ms?ms+' 毫秒':'实时'}</option>)}</select>
    </label>}
    {!waiting && !!clipMs && (mode==='idle'||playing) && <div className="replay">
          <button className="secondary" disabled={live==='starting'} onClick={playing ? ()=>stop() : () => begin('playing')}>
            {playing ? <><Square size={15}/>停止回听</> : <><Play size={17}/>播放录音</>}
          </button>
          <button className="icon-btn" aria-label="删除录音" title="删除录音" onClick={remove}><Trash2 size={17}/></button>
    </div>}
    <p className="small" role="status">{hint}</p>
    {earError&&<p role="alert" className="small">{problems[earError]||problems.headphones}</p>}
    {(error==='denied'||earError==='denied')&&<button className="text-button" onClick={()=>audio.settings()}>打开应用设置</button>}
    {!waiting&&mode==='idle'&&clipMs>0&&<div className="clip-actions">
      {onText&&<button className="text-button link" onClick={()=>begin('transcribing')}>{error?'重试发送':'发送录音'}</button>}
      {audio.sampleChunk&&onSample&&<PickSample key={slot+'-'+clipMs} get={()=>nativeSample(slot)} selected={selected} select={onSample}/>}
    </div>}
  </div>
}
