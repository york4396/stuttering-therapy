import { useEffect, useRef, useState } from 'react'
import { Mic, RotateCcw, Play, Square, Trash2, LoaderCircle } from 'lucide-react'
import { PickSample } from './Samples'
import { elapsed } from './data'
import { AndroidAudio, type AudioProps } from './AndroidAudio'
import { usePracticeAudio } from './PracticeAudio'

export function AudioTools(props: AudioProps) {
  const {background}=usePracticeAudio()
  if (window.ManmanAudio) return <AndroidAudio audio={window.ManmanAudio} {...props}/>
  return <BrowserAudio {...props} inactive={props.inactive||!!props.waiting||background}/>
}

function BrowserAudio({ slot, inactive, onBusy, onSample, selected }: AudioProps) {
  const [requesting,setRequesting] = useState(false)
  const [seconds,setSeconds] = useState<number | null>(null)
  const [message,setMessage] = useState('')
  const [playing,setPlaying] = useState(false)
  const [clips,setClips] = useState<Record<number,string>>({})
  const blobs=useRef(new Map<number,Blob>())
  const urls = useRef(new Map<number,string>())
  const player = useRef<HTMLAudioElement>(null)
  const active = useRef<MediaRecorder | null>(null)
  const version = useRef(0)
  const alive = useRef(true)
  const clip = clips[slot]
  useEffect(()=>{ onBusy?.(requesting || playing || seconds !== null) },[requesting,playing,seconds,onBusy])

  function stop() {
    ++version.current
    const recorder = active.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    recorder?.stream.getTracks().forEach(t=>t.stop())
    active.current = null
    setRequesting(false)
    setSeconds(null)
    player.current?.pause()
    setPlaying(false)
  }
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      stop()
      urls.current.forEach(url => URL.revokeObjectURL(url))
      urls.current.clear()
    }
  }, [])
  useEffect(() => { stop(); setMessage('') }, [slot,inactive])
  function save(key:number, url:string) {
    const old = urls.current.get(key)
    if (old) URL.revokeObjectURL(old)
    if(!url)blobs.current.delete(key)
    urls.current.set(key,url)
    setClips(prev=>({...prev,[key]:url}))
  }
  async function record() {
    setMessage('')
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setMessage('当前环境无法录音。请使用本机地址或 HTTPS 打开。')
      return
    }
    const current = ++version.current
    setRequesting(true)
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      if (current !== version.current || !alive.current || document.hidden) {
        stream.getTracks().forEach(t => t.stop())
        return
      }
      const recorder = new MediaRecorder(stream)
      const chunks: Blob[] = []
      const started = Date.now()
      let failed = false
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      recorder.onstop = () => {
        clearInterval(timer)
        if (active.current === recorder) stop()
        if (!alive.current || failed) return
        if (chunks.length) {
          const blob=new Blob(chunks,{type:recorder.mimeType||chunks[0].type})
          onSample?.()
          blobs.current.set(slot,blob)
          save(slot,URL.createObjectURL(blob))
        }
        else setMessage('没有录到声音，请检查麦克风或直接继续。')
      }
      recorder.onerror = () => {
        failed = true
        if (active.current === recorder) { stop(); setMessage('录音中断了，仍可继续练习。') }
      }
      recorder.start()
      active.current = recorder
      setSeconds(0)
      const timer = window.setInterval(() => {
        if (active.current !== recorder) return clearInterval(timer)
        const n = Math.floor((Date.now() - started)/1000)
        if (n >= 120) stop()
        else setSeconds(n)
      },250)
    } catch {
      stream?.getTracks().forEach(t => t.stop())
      if (current === version.current && alive.current) setMessage('未能使用麦克风，请检查录音权限。')
    } finally {
      if (current === version.current && alive.current) setRequesting(false)
    }
  }
  return <div className="audio-tools" hidden={inactive}>
    <div className="audio-row">
      {seconds !== null ? <button className="secondary recording" onClick={stop}>
        <Square size={13} fill="currentColor"/>停止录音 {elapsed(seconds)}
      </button> : requesting ? <button className="secondary" onClick={stop}><LoaderCircle size={18}/>取消录音</button> : <>
        <button className="secondary" onClick={record} disabled={playing}>{clip ? <><RotateCcw size={16}/>重录</> : <><Mic size={18}/>录音回听</>}</button>
        {clip && <div className="replay">
          <audio hidden ref={player} aria-label="回听录音" src={clip} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)}/>
          <button className="secondary" onClick={()=> {
            const el = player.current
            if (!el) return
            if (playing) { el.pause(); el.currentTime=0 }
            else el.play().catch(()=>setMessage('播放失败，请重新录音。'))
          }}>{playing ? <><Square size={15}/>停止回听</> : <><Play size={17}/>播放录音</>}</button>
          <button className="icon-btn" title="删除录音" aria-label="删除录音" onClick={()=>{stop();onSample?.();save(slot,'')}}><Trash2 size={17}/></button>
        </div>}
      </>}
    </div>
    {clip&&onSample&&!playing&&!requesting&&seconds===null&&<PickSample key={clip} get={()=>{const sample=blobs.current.get(slot);if(!sample)throw Error();return sample}} selected={selected} select={onSample}/>}
    <p className="small" role="status">{message || (seconds !== null ? '正在录音，最长 2 分钟。' :
      clip ? '每步独立，默认换组或退出后丢弃。' : '录音可选，仅在本机回听。')}</p>
  </div>
}
