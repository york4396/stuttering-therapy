import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocal } from './data'

let serial=0
export const nextAudioId=()=>++serial
export const delays=[0,60,120,200,300]
const inputs:Record<string,string>={
  bluetooth:'蓝牙麦克风',wired:'有线耳机麦克风',phone:'手机麦克风',external:'外接麦克风',unknown:'麦克风来源未知',
}
type Recorder = {
  input:(id:number,source:string)=>void
  event:NonNullable<Window['manmanAudioEvent']>
  transcript:NonNullable<Window['manmanTranscript']>
}

// The monitor belongs to the whole practice. Only the current item's recorder
// is replaced when React moves to another passage, scene or conversation turn.
function useSession(active:boolean,background:boolean) {
  const audio=window.ManmanAudio
  const recorder=useRef<Recorder|null>(null)
  const ear=useRef(0)
  const [enabled,setEnabled]=useState(false)
  const [listening,setListening]=useState(false)
  const [playing,setPlaying]=useState(false)
  const [source,setSource]=useState('')
  const [error,setError]=useState('')
  const [delay,saveDelay]=useLocal<number>('earDelay',0,ms=>delays.includes(ms))

  useLayoutEffect(()=>{
    if(!audio)return
    window.manmanInput=(id,key)=>{
      if(!id)return
      const label=inputs[key]||inputs.unknown
      if(ear.current===id)setSource(label)
      else recorder.current?.input(id,label)
    }
    window.manmanAudioEvent=(id,status,duration)=>{
      if(!id)return
      if(id!==ear.current) {
        recorder.current?.event(id,status,duration)
        return
      }
      if(status==='suspended') {
        ear.current=0
        setListening(false)
      } else if(status==='listening')setListening(true)
      else {
        ear.current=0
        setEnabled(false)
        setListening(false)
        setError(status==='cancelled'?'':status)
      }
    }
    window.manmanTranscript=(id,text,error)=>recorder.current?.transcript(id,text,error)
    return ()=>{
      ear.current=0
      delete window.manmanInput
      delete window.manmanAudioEvent
      delete window.manmanTranscript
      audio.clear()
    }
  },[audio])

  function stopStream() {
    const id=ear.current
    ear.current=0
    if(id)audio?.stop(id)
    setListening(false)
  }
  useLayoutEffect(()=>{
    if(!active) {
      setEnabled(false)
      setError('')
    }
    if(!active||!enabled||playing||background||!audio?.listen) {
      stopStream()
      return
    }
    if(!ear.current){
      setSource('')
      ear.current=nextAudioId()
      audio.listen(ear.current,delay)
    }
  },[audio,active,enabled,playing,background,delay])

  function toggle() {
    setError('')
    setEnabled(value=>!value)
  }
  function setDelay(value:number) {
    saveDelay(value)
    if(ear.current)audio?.setDelay?.(ear.current,value)
  }
  // Release Bluetooth duplex before media playback. Resume only if the user
  // still wants monitoring and this practice is still active.
  function holdForReplay() {
    stopStream()
    setPlaying(true)
  }
  const live=!enabled?'off':playing?'suspended':listening?'on':'starting'
  return {recorder,live,delay,setDelay,source,error,toggle,holdForReplay,setPlaying,background}
}

const Session=createContext<ReturnType<typeof useSession>|null>(null)
export function PracticeAudio({active,background,children}:{active:boolean;background:boolean;children:ReactNode}) {
  const value=useSession(active,background)
  return <Session.Provider value={value}>{children}</Session.Provider>
}
export function usePracticeAudio() {
  const session=useContext(Session)
  if(!session)throw new Error('Missing practice audio session')
  return session
}
