import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Mic, Play, Square, Trash2, RotateCcw } from 'lucide-react'
import { nativeSample, PickSample, type ChooseSample } from './Samples'
import { elapsed } from './data'

let serial = 0
type Mode = 'idle' | 'transcribing' | 'requesting' | 'recording' | 'finishing' | 'playing'
const problems: Record<string, string> = {
  headphones:'未检测到可用耳机或输出已切换，请连接耳机或在选项中关闭耳返。',
  denied: '还没有麦克风权限。请在应用设置的「权限」中允许使用麦克风。',
  muted: '系统麦克风已关闭。请打开手机的麦克风访问开关后重试。',
  busy: '无法启动麦克风。请先结束通话或关闭其他录音应用，再试一次。',
  silent: '录音没有声音。请检查手机的麦克风开关、耳机或其他正在录音的应用。',
  interrupted: '录音中断，请再试一次。',
  short: '录音太短了，请说完后再点停止。',
  noText: '没能识别这段话。可以重录，或手动输入想说的内容。',
  playError: '未能播放录音。请检查耳机或扬声器后重试。',
  volume: '请调高手机的媒体音量后重试。',
}

export type AudioProps = {
  delay?:number
  onSample?: ChooseSample
  selected?: boolean
  draft?: string
  slot: number
  inactive: boolean
  onText?: (text: string) => void
  onBusy?: (busy: boolean) => void
}
export function AndroidAudio({ audio, slot, inactive, delay=-1, onText, onBusy, onSample, selected, draft }: AudioProps & {
  audio: NonNullable<Window['ManmanAudio']>
}) {
  const [mode, setMode] = useState<Mode>('idle')
  const [seconds, setSeconds] = useState(0)
  const [clips, setClips] = useState<Record<number,number>>({})
  const [error, setError] = useState('')
  const token = useRef(0)
  const current = useRef<Mode>('idle')
  const capturedSlot = useRef(slot)
  const prefix=useRef('')
  const recording=useRef({prefix:'',clear:onSample})
  const active = useRef({slot,inactive,onText,onBusy})
  active.current = {slot,inactive,onText,onBusy}
  const change = (next: Mode) => {
    current.current = next
    active.current.onBusy?.(next !== 'idle')
    setMode(next)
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
    window.manmanTranscript = (id,text) => {
      if (token.current !== id || !id || current.current !== 'transcribing') return
      token.current = 0
      change('idle')
      if (!active.current.inactive && capturedSlot.current === active.current.slot) active.current.onText?.(prefix.current+text)
    }
    window.manmanAudioEvent = (id,status,duration) => {
      if (!id || token.current !== id) return
      if (status === 'recording') {
        if (current.current === 'requesting') { setSeconds(0); change('recording') }
        return
      }
      const key = capturedSlot.current
      const visible = active.current.slot === key && !active.current.inactive
      if (status === 'ready') {
        recording.current.clear?.()
        prefix.current=recording.current.prefix
        setClips(prev => ({...prev,[key]:duration}))
        if (visible && active.current.onText) {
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
      delete window.manmanAudioEvent
      delete window.manmanTranscript
      audio.clear()
    }
  }, [audio])
  useEffect(() => { stop(); setError('') }, [slot, inactive])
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
      audio.monitor?.(id,delay)
      audio.record(id,slot)
    }
    if (next === 'playing') audio.replay(id,slot)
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
  const hint = problems[error] || (mode === 'recording' ? '正在录音，最长 2 分钟。' :
    mode === 'requesting' ? '正在准备麦克风，请允许录音权限。' :
    mode === 'transcribing' ? '正在本机识别，转写后可以修改。' :
    clipMs ? '录音 ' + elapsed(Math.ceil(clipMs/1000)) + (onText ? ' · 默认发送后丢弃' : ' · 默认换组或退出后丢弃') :
    onText ? '说完点停止，停顿不会自动结束。音频留在本机。' : '录音可选，仅在本机回听。')
  return <div className="audio-tools" hidden={inactive}>
    <div className="audio-row">
      {mode === 'recording' ? <button className="secondary recording" onClick={stop}>
        <Square size={13} fill="currentColor"/>停止录音 {elapsed(seconds)}
      </button> : mode === 'requesting' || mode === 'transcribing' ? <button className="secondary" onClick={stop}>
        <LoaderCircle size={18}/>{mode==='requesting' ? '取消录音' : '取消识别'}
      </button> : mode === 'finishing' ? <button className="secondary" disabled>正在结束录音</button> : <>
        <button className="secondary" disabled={playing} onClick={() => begin('requesting')}>
          {clipMs ? <><RotateCcw size={16}/>重录</> : <><Mic size={18}/>{onText ? '语音回答' : '录音回听'}</>}
        </button>
        {!!clipMs && <div className="replay">
          <button className="secondary" onClick={playing ? stop : () => begin('playing')}>
            {playing ? <><Square size={15}/>停止回听</> : <><Play size={17}/>播放录音</>}
          </button>
          <button className="icon-btn" aria-label="删除录音" title="删除录音" onClick={remove}><Trash2 size={17}/></button>
        </div>}
      </>}
    </div>
    <p className="small" role="status">{hint}</p>
    {error === 'denied' && <button className="text-button" onClick={() => audio.settings()}>打开应用设置</button>}
    {delay>=0&&mode==='recording'&&<p className="small">耳返中 · 不舒服时请停止录音</p>}
    {mode==='idle'&&(clipMs>0||draft)&&<div className="clip-actions">
      {onText&&draft&&draft.length<300&&<button className="text-button link" onClick={()=>begin('requesting',true)}>接着说</button>}
      {clipMs>0&&onText&&<button className="text-button" onClick={()=>begin('transcribing')}>重新识别</button>}
      {clipMs>0&&audio.sampleChunk&&onSample&&<PickSample key={slot+'-'+clipMs} get={()=>nativeSample(slot)} selected={selected} select={onSample}/>}
    </div>}
  </div>
}
