import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Mic, Play, Square, Trash2, Volume2 } from 'lucide-react'
import { elapsed } from './data'

let serial = 0
type Mode = 'idle' | 'speaking' | 'requesting' | 'recording' | 'finishing' | 'playing'
const problems: Record<string, string> = {
  denied: '还没有麦克风权限。请在应用设置的「权限」中允许使用麦克风。',
  muted: '系统麦克风已关闭。请打开手机的麦克风访问开关后重试。',
  busy: '无法启动麦克风。请先结束通话或关闭其他录音应用，再试一次。',
  silent: '录音没有声音。请检查手机的麦克风开关、耳机或其他正在录音的应用。',
  interrupted: '录音中断，请再试一次。',
  short: '录音太短了，请说完后再点停止。',
  speechError: '没有成功读出这句话，请换一句重试。',
  playError: '未能播放录音。请检查耳机或扬声器后重试。',
  volume: '请调高手机的媒体音量后重试。',
}

export function AndroidAudio({ audio, phrase, speed, inactive }: {
  audio: NonNullable<Window['ManmanAudio']>; phrase: string; speed: number; inactive: boolean
}) {
  const [mode, setMode] = useState<Mode>('idle')
  const [seconds, setSeconds] = useState(0)
  const [clipMs, setClipMs] = useState(0)
  const [error, setError] = useState('')
  const token = useRef(0)
  const current = useRef<Mode>('idle')
  const change = (next: Mode) => { current.current = next; setMode(next) }

  function stop() {
    if (current.current === 'recording') {
      change('finishing')
      audio.stop(token.current)
    } else if (current.current === 'requesting') {
      token.current = 0
      audio.clear()
      change('idle')
    } else if (current.current === 'playing' || current.current === 'speaking') {
      token.current = 0
      audio.silence()
      change('idle')
    }
  }

  useEffect(() => {
    window.manmanAudioEvent = (id, status, duration) => {
      if (id !== token.current || !id) return
      if (status === 'recording') {
        if (current.current === 'requesting') { setSeconds(0); change('recording') }
        return
      }
      if (status === 'ready' || status === 'silent') setClipMs(duration)
      token.current = 0
      setError(problems[status] ? status : '')
      change('idle')
    }
    return () => {
      token.current = 0
      delete window.manmanAudioEvent
      audio.clear()
    }
  }, [audio])
  useEffect(() => { stop(); setError('') }, [phrase, inactive])
  useEffect(() => {
    if (mode !== 'recording') return
    const started = performance.now()
    const timer = window.setInterval(() => setSeconds(Math.min(120, Math.floor((performance.now()-started)/1000))), 250)
    return () => clearInterval(timer)
  }, [mode])

  function begin(next: 'speaking' | 'requesting' | 'playing') {
    if (current.current !== 'idle') return
    const id = ++serial
    token.current = id
    setError('')
    change(next)
    if (next === 'speaking') audio.speak(phrase.replace(/([。！？，、]?)\s*\/\s*/g, (_,mark) => mark || '，').replace(/[“”]/g, ''), speed, id)
    if (next === 'requesting') audio.record(id)
    if (next === 'playing') audio.replay(id)
  }
  function remove() {
    token.current = 0
    audio.clear()
    change('idle')
    setError('')
    setClipMs(0)
  }
  const playing = mode === 'playing'
  const speaking = mode === 'speaking'
  const hint = problems[error] || (mode === 'recording' ? '正在录音，最长 2 分钟。' :
    mode === 'requesting' ? '正在准备麦克风，请允许录音权限。' :
    speaking ? '正在朗读，声音随手机媒体音量调节。' :
    clipMs ? '录音 ' + elapsed(Math.ceil(clipMs/1000)) + '，仅供本次回听，离开练习后丢弃。' :
    '录音可选，仅在本机回听，不会上传。')
  return <div className="audio-tools" hidden={inactive}>
    <div className="audio-row">
      <button className="secondary" disabled={mode !== 'idle' && !speaking}
        onClick={speaking ? stop : () => begin('speaking')}>
        {speaking ? <><Square size={16}/>停止朗读</> : <><Volume2 size={19}/>听例句</>}
      </button>
      {clipMs ? <div className="replay">
        <button className="secondary" disabled={speaking} onClick={playing ? stop : () => begin('playing')}>
          {playing ? <><Square size={15}/>停止回听</> : <><Play size={17}/>播放录音</>}
        </button>
        <button className="icon-btn" disabled={speaking} aria-label="删除录音" title="删除录音" onClick={remove}><Trash2 size={17}/></button>
      </div> : mode === 'recording' ? <button className="secondary recording" onClick={stop}>
        <Square size={13} fill="currentColor"/>停止录音 {elapsed(seconds)}
      </button> : mode === 'requesting' ? <button className="secondary" onClick={stop}>
        <LoaderCircle size={18}/>取消录音
      </button> : mode === 'finishing' ? <button className="secondary" disabled>正在结束录音</button> :
        <button className="secondary" disabled={speaking} onClick={() => begin('requesting')}><Mic size={18}/>录音回听</button>}
    </div>
    <p className="small" role="status">{hint}</p>
    {error === 'denied' && <button className="text-button" onClick={() => audio.settings()}>打开应用设置</button>}
  </div>
}
