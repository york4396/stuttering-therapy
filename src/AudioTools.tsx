import { useEffect, useRef, useState } from 'react'
import { Mic, Volume2, Square, Trash2, LoaderCircle } from 'lucide-react'
import { elapsed } from './data'

let speechToken = 0
type Capture = { recorder: MediaRecorder; startedAt: number; timer: number }
function release(capture: Capture) {
  clearInterval(capture.timer)
  if (capture.recorder.state !== 'inactive') capture.recorder.stop()
  capture.recorder.stream.getTracks().forEach(t => t.stop())
}

export function AudioTools({ phrase, speed, inactive }: {
  phrase: string; speed: number; inactive: boolean
}) {
  const [speaking,setSpeaking] = useState(false)
  const [requesting,setRequesting] = useState(false)
  const [seconds,setSeconds] = useState<number | null>(null)
  const [message,setMessage] = useState('')
  const [clip,setClip] = useState('')
  const player = useRef<HTMLAudioElement>(null)
  const active = useRef<Capture | null>(null)
  const version = useRef(0)
  const alive = useRef(true)
  const speakingId = useRef(0)

  function silence() {
    speakingId.current = ++speechToken
    window.ManmanAndroid?.silence()
    window.speechSynthesis?.cancel()
    setSpeaking(false)
  }
  function stop() {
    ++version.current
    if (active.current) release(active.current)
    active.current = null
    setRequesting(false)
    setSeconds(null)
  }
  useEffect(() => {
    alive.current = true
    if (window.ManmanAndroid) {
      window.manmanSpeechEnd = (token, ok) => {
        if (token !== speakingId.current) return
        setSpeaking(false)
        if (!ok) setMessage('本机普通话语音暂不可用。可检查离线中文语音包，或直接看文字练习。')
      }
    } else window.speechSynthesis?.getVoices()
    return () => {
      alive.current = false
      ++version.current
      if (active.current) release(active.current)
      active.current = null
      speakingId.current = ++speechToken
      delete window.manmanSpeechEnd
      window.ManmanAndroid?.silence()
      window.speechSynthesis?.cancel()
    }
  }, [])
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip) }, [clip])
  useEffect(() => {
    silence()
    player.current?.pause()
    if (inactive) stop()
    else setMessage('')
  }, [phrase, inactive])
  async function record() {
    setMessage('')
    silence()
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setMessage('当前环境无法录音。可以直接练习，或在支持录音的浏览器中用本机地址或 HTTPS 打开。')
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
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      recorder.onstop = () => {
        if (active.current?.recorder === recorder) stop()
        if (!alive.current || active.current) return
        if (chunks.length) setClip(URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || chunks[0].type })))
        else setMessage('没有录到声音，请检查麦克风或直接继续。')
      }
      recorder.onerror = () => {
        if (alive.current && active.current?.recorder === recorder) {
          stop()
          setMessage('录音中断了，仍可继续练习。')
        }
      }
      recorder.start()
      setSeconds(0)
      const startedAt = Date.now()
      const timer = window.setInterval(() => {
        const n = Math.floor((Date.now() - startedAt) / 1000)
        if (n >= 120) stop()
        else setSeconds(n)
      }, 250)
      active.current = { recorder, startedAt, timer }
    } catch {
      stream?.getTracks().forEach(t => t.stop())
      if (alive.current && version.current === current)
        setMessage('未能使用麦克风。可检查麦克风权限，或直接继续练习。')
    } finally {
      if (current === version.current && alive.current) setRequesting(false)
    }
  }

  function listen() {
    if (speaking) { silence(); return }
    player.current?.pause()
    setMessage('')
    const id = ++speechToken
    speakingId.current = id
    const sentence = phrase.replaceAll(' / ', '，')
    if (window.ManmanAndroid) {
      setSpeaking(true)
      window.ManmanAndroid.speak(sentence, speed, id)
      return
    }
    const synth = window.speechSynthesis
    const voices = synth?.getVoices().filter(v => v.localService && /^(zh|cmn)[-_](CN|Hans)/i.test(v.lang))
    if (!voices?.length) {
      setMessage('未找到本机普通话语音。可在系统中安装中文语音，或直接看文字练习。')
      return
    }
    const text = new SpeechSynthesisUtterance(sentence)
    text.voice = voices.find(v => /tingting|婷婷/i.test(v.name)) || voices[0]
    text.lang = text.voice.lang
    text.rate = speed
    text.onend = () => { if (id === speakingId.current) setSpeaking(false) }
    text.onerror = () => {
      if (id === speakingId.current) {
        setSpeaking(false)
        setMessage('这台设备暂时无法朗读，仍可看文字练习。')
      }
    }
    synth.speak(text)
    setSpeaking(true)
  }

  return <div className="audio-tools" hidden={inactive}>
    <div className="audio-row">
      <button className="secondary" onClick={listen} disabled={requesting || seconds !== null}>
        {speaking ? <><Square size={16}/>停止朗读</> : <><Volume2 size={19}/>听例句</>}
      </button>
      {clip ? <div className="replay">
        <audio ref={player} aria-label="回听录音" controls src={clip} controlsList="nodownload" onPlay={silence}/>
        <button className="icon-btn" title="删除录音" aria-label="删除录音" onClick={() => setClip('')}><Trash2 size={17}/></button>
      </div> : seconds !== null ? <button className="secondary recording" onClick={stop}>
        <Square size={13} fill="currentColor"/>停止录音 {elapsed(seconds)}
      </button> : requesting ? <button className="secondary" onClick={stop}><LoaderCircle size={18}/>取消录音</button> :
        <button className="secondary" onClick={record}><Mic size={18}/>录音回听</button>}
    </div>
    <p className="small" role="status">{message || (clip ? '仅供本次回听，离开此项练习后丢弃。' :
      seconds !== null ? '正在录音，最长 2 分钟。' : '录音可选，仅在本机回听，不会上传。')}</p>
  </div>
}
