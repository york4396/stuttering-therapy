import { useEffect, useState } from 'react'
import { stages, validStage } from './path'
import { defaultPlan, exercises, historyLesson } from './content'

export type Entry = {
  id: string
  lesson: string
  set: string
  date: string
  at: number
  seconds: number
  feeling: string
  note: string
  stage?: number
  daily?: boolean
  expression?: string
  ease?: string
  sample?: string
  challenge?: string
}
export type Settings = { showTimer: boolean; plan: string[]; rhythm?: number }
export const defaults: Settings = { showTimer: true, rhythm: -1, plan: defaultPlan }
export const pad = (v: number) => String(v).padStart(2, '0')
export const elapsed = (seconds: number) => pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60)
export const dayKey = (d: Date) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
export const localDate = (k: string) => new Date(k + 'T12:00:00')
export const dateText = (d: Date) => (d.getMonth() + 1) + '月' + d.getDate() + '日'
export const weekday = (d: Date) => '星期' + '日一二三四五六'[d.getDay()]
export function weekDays(date: Date, offset = 0) {
  const start = date.getDate() - (date.getDay() + 6) % 7 + offset * 7
  return Array.from({ length: 7 }, (_, i) => new Date(date.getFullYear(), date.getMonth(), start + i, 12))
}
export function duration(s: number) {
  const rest = s % 60
  if (s < 60) return s + ' 秒'
  return Math.floor(s / 60) + (rest ? ' 分 ' + rest + ' 秒' : ' 分钟')
}
export function totalTime(entries: Entry[]) {
  return entries.reduce((n, entry) => n + entry.seconds, 0)
}
export function useDate() {
  const [date, setDate] = useState(() => new Date())
  useEffect(() => {
    const refresh = () => setDate(new Date())
    const timer = window.setInterval(refresh, 20000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])
  return date
}

export function useLocal<T>(name: string, initial: T, valid: (value: T) => boolean, migrate?: (value: T) => T) {
  const key = 'manmanshuo-v1-' + name
  const read = () => {
    try {
      const raw = localStorage.getItem(key)
      if (!raw) return { value: initial, warning: false }
      const value: T = JSON.parse(raw)
      if (valid(value)) return { value: migrate ? migrate(value) : value, warning: false }
    } catch { /* local storage can be unavailable in private mode */ }
    return { value: initial, warning: true }
  }
  const [state, setState] = useState(read)
  useEffect(() => {
    function onChange(event: StorageEvent) {
      if (event.key === key || !event.key) setState(read())
    }
    window.addEventListener('storage', onChange)
    return () => window.removeEventListener('storage', onChange)
  }, [key])
  function update(value: T) {
    let warning = false
    try { localStorage.setItem(key, JSON.stringify(value)) }
    catch { warning = true }
    setState({ value, warning })
    return !warning
  }
  return [state.value, update, state.warning] as const
}
export function migrateSettings(value: Settings): Settings {
  const plan = value.plan.filter(id => id !== 'onset')
  return {plan:plan.length ? plan : defaultPlan, showTimer:value.showTimer, rhythm:value.rhythm===1 ? 2 : value.rhythm ?? -1}
}
const known = (id: string) => id === 'onset' || Object.hasOwn(exercises,id)
export const entryTitle=(e:Entry)=>e.daily?'今日练习':e.stage!==undefined&&validStage(e.stage)?stages[e.stage].title:historyLesson(e.lesson).name
export function validEntries(entries: Entry[]) {
  return Array.isArray(entries) && entries.every(e => known(e.lesson)
    && [e.id,e.set,e.feeling,e.note,e.date].every(v => typeof v === 'string')
    && [e.expression,e.sample,e.challenge,e.ease].every(v=>v===undefined||typeof v==='string')
    && dayKey(localDate(e.date)) === e.date && Number.isFinite(e.at) && Number.isFinite(e.seconds) && e.seconds >= 0)
}
export function validSettings(value: Settings) {
  return Array.isArray(value.plan) && value.plan.length > 0 && new Set(value.plan).size === value.plan.length
    && value.plan.every(known) && typeof value.showTimer === 'boolean'
    && (value.rhythm === undefined || [-1,0,1,2,3].includes(value.rhythm))
}
export function downloadEntries(entries: Entry[]) {
  const data = entries.map(e => {
    const time = new Date(e.at)
    return [e.date + ' ' + pad(time.getHours()) + ':' + pad(time.getMinutes()), entryTitle(e) + ' · ' + e.set,
      '时长 ' + duration(e.seconds), e.feeling && '感受 ' + e.feeling,e.expression,e.ease,e.challenge,e.sample && '对比录音未导出', e.note].filter(Boolean).join('\n')
  }).join('\n\n')
  const text = '慢慢说 · 练习记录\n\n' + data
  if (window.ManmanAndroid) {
    window.ManmanAndroid.saveNotes(text)
    return
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = '慢慢说-练习记录-' + dayKey(new Date()) + '.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
