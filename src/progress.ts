import { useLayoutEffect, useState } from 'react'
import { exercises } from './content'
import { dailyCount } from './materials'
import { pathSets, pathSteps, type Stage } from './path'
import type { Line } from './followup'

export type ChatDraft = { lines:Line[]; draft:string; editing:boolean }
export type PracticePhase = 'active'|'review'
export type Start = {id:string; index:number; stage?:Stage; daily:boolean}
export type Progress = Start & {
  readTitle:string; previousScene?:number; full:boolean; step:number; phase:PracticePhase; seconds:number
  options:boolean; length?:number; chat?:ChatDraft; scroll:number
  feeling:string; note:string; details:boolean; expression:string; ease:string; challenge:string
}

// Android can recreate the WebView in a new process. Keep a single unfinished
// practice separate from history. Audio and microphone commands are never serialized.
const key='manmanshuo-v1-in-progress'
function storage() { return window.ManmanAndroid ? localStorage : sessionStorage }
export function clearProgress() {
  try { storage().removeItem(key) } catch { /* Storage may be disabled. */ }
}
export function saveProgress(progress:Progress) {
  try { storage().setItem(key,JSON.stringify({...progress,pairedCount:dailyCount})) } catch { /* In-memory state still works. */ }
}
function valid(p:Progress) {
  if(!p || !Object.hasOwn(exercises,p.id) || typeof p.daily!=='boolean')return false
  if(p.stage!==undefined && ![0,1,4].includes(p.stage))return false
  if(p.daily && (p.id!=='phrasing'||p.stage!==undefined))return false
  if(!p.daily && p.readTitle)return false
  const id=p.readTitle?'dialogue':p.id
  const material=pathSets(p.stage,id)[p.index]
  if(!Number.isInteger(p.index)||!material||(p.daily&&!p.readTitle&&p.index>=dailyCount))return false
  const steps=p.stage===0?pathSteps.start:p.stage===1?pathSteps.express:p.stage===4?pathSteps.life:exercises[id].steps
  if(!Number.isInteger(p.step)||!steps[p.step] || ((p.daily||id==='dialogue')&&p.step!==0))return false
  if(!['active','review'].includes(p.phase)||!Number.isSafeInteger(p.seconds)||p.seconds<0||!Number.isFinite(p.scroll))return false
  if(![p.readTitle,p.feeling,p.note,p.expression,p.ease,p.challenge].every(v=>typeof v==='string'))return false
  if(![p.options,p.full,p.details].every(v=>typeof v==='boolean'))return false
  if(p.length!==undefined && ![0,1,2,3,4,5].includes(p.length))return false
  const previous=p.previousScene
  if(previous!==undefined && (!p.daily || id!=='phrasing' || !Number.isInteger(previous) || !exercises.dialogue.materials[previous]))return false
  const chat=p.chat
  return !chat || ((id==='dialogue'||previous!==undefined) && typeof chat.draft==='string' && Array.isArray(chat.lines)
    && chat.lines.length%2===1 && chat.lines.every((line,i)=>line.mine===(i%2===1)&&typeof line.text==='string')
    && typeof chat.editing==='boolean')
}
export function restoreProgress():Progress|undefined {
  try {
    const stored=storage().getItem(key)
    if(!stored)return
    const progress=JSON.parse(stored)
    // Resume an unfinished practice paused by an older version.
    if(progress?.phase==='paused')progress.phase='active'
    // The classic and dialogue-only items follow the paired scenes in each list.
    // Preserve their original positions when an upgrade adds more pairs.
    const previous=progress?.pairedCount??90
    if(Number.isInteger(previous)&&previous>0&&previous<dailyCount){
      if(progress.stage!==0&&progress.stage!==4&&progress.index>=previous)progress.index+=dailyCount-previous
      if(progress.previousScene>=previous)progress.previousScene+=dailyCount-previous
    }
    if(valid(progress))return progress
  } catch { /* Ignore unavailable or damaged drafts without touching history. */ }
  clearProgress()
}

export function useBackground() {
  const [background,setBackground]=useState(document.hidden)
  useLayoutEffect(()=>{
    const hide=()=>setBackground(true)
    const show=()=>setBackground(document.hidden)
    document.addEventListener('visibilitychange',show)
    window.addEventListener('pagehide',hide)
    window.addEventListener('pageshow',show)
    return ()=>{
      document.removeEventListener('visibilitychange',show)
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('pageshow',show)
    }
  },[])
  return background
}
