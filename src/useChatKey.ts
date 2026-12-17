import { useEffect, useState } from 'react'

// Credentials stay in Android. The native settings dialog only reports a status change.
export function useChatKey() {
  const [ready,setReady]=useState(()=>window.ManmanChat?.status()==='ready')
  useEffect(()=>{
    const update=()=>setReady(window.ManmanChat?.status()==='ready')
    window.addEventListener('manman-key-changed',update)
    return ()=>window.removeEventListener('manman-key-changed',update)
  },[])
  return ready
}
