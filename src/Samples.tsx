import { useEffect, useState } from 'react'
import { Bookmark, Headphones } from 'lucide-react'
import { type Entry, pad } from './data'

export type Sample = { audio:Blob; label:string; key:string }
export type ChooseSample = (audio?:Blob)=>void
export type BindSample = (key:string,label:string)=>{onSample:ChooseSample;selected:boolean}

function store(action:(s:IDBObjectStore)=>IDBRequest):Promise<unknown> {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('manmanshuo-samples',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('clips')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      try {
        const tx=db.transaction('clips','readwrite')
        const req=action(tx.objectStore('clips'))
        tx.oncomplete=()=>resolve(req.result)
        tx.onabort=()=>reject(tx.error)
      } catch(e){ reject(e) } finally { db.close() }
    }
  })
}
export const saveSample=(id:string,value:Blob)=>store(s=>s.put(value,id))
export const deleteSample=(id?:string)=>store(s=>id?s.delete(id):s.clear())

// Read only the chosen excerpt. Never transfer minutes of PCM in one WebView call.
export function nativeSample(slot:number) {
  const audio=window.ManmanAudio!
  const rate=audio.sampleRate!(slot)
  if(![8000,16000,44100,48000].includes(rate))throw Error()
  const header=new ArrayBuffer(44), data=new DataView(header)
  const pieces:BlobPart[]=[header]
  let size=0
  for(let offset=0;offset<rate*30;offset+=24000){
    const part=atob(audio.sampleChunk!(slot,offset))
    if(!part.length)break
    pieces.push(Uint8Array.from(part,c=>c.charCodeAt(0)))
    size+=part.length
  }
  if(!size)throw Error()
  const put=(i:number,n:number)=>data.setUint32(i,n,true)
  put(0,0x46464952); put(4,36+size); put(8,0x45564157); put(12,0x20746d66)
  put(16,16); put(20,0x00010001); put(24,rate); put(28,2*rate)
  put(32,0x00100002); put(36,0x61746164); put(40,size)
  return new Blob(pieces,{type:'audio/wav'})
}

export function PickSample({get,select,selected}:{get:()=>Blob;select:ChooseSample;selected?:boolean}){
  const [status,setStatus]=useState('')
  return <button className="text-button link" onClick={()=>{
    try{ select(selected?undefined:get());setStatus('') } catch{setStatus('读取失败，点此重试')}
  }} aria-pressed={!!selected}><Bookmark size={15}/>{status||(selected?'已选作对比 · 取消':'选作对比录音')}</button>
}

function Player({entry}:{entry:Entry}){
  const [url,set]=useState('')
  useEffect(()=>{
    let active=true, src=''
    store(s=>s.get(entry.id)).then(blob=>{
      if(!active)return
      if(!(blob instanceof Blob))throw Error()
      src=URL.createObjectURL(blob)
      set(src)
    }).catch(()=>{if(active)set('error')})
    return ()=>{active=false;if(src)URL.revokeObjectURL(src)}
  },[entry.id])
  return url==='error'?<p>本机未找到这段录音。</p>:url?<audio className="kept-clip" controls preload="metadata" aria-label={entry.set+'的录音'} src={url}
    onPlay={e=>document.querySelectorAll('audio.kept-clip').forEach(el=>{if(el!==e.currentTarget)(el as HTMLAudioElement).pause()})}/>:<span>读取中…</span>
}
export function Playback({entry}:{entry:Entry}){
  const [open,setOpen]=useState(false)
  return <><button className="text-button" aria-expanded={open} onClick={()=>setOpen(!open)}><Headphones size={15}/>{open?'收起录音':'回听录音'} · {entry.sample}</button>
    {open&&<Player entry={entry}/>}</>
}
export function Compare({records}:{records:Entry[]}){
  const saved=records.filter(r=>r.sample)
  const [ids,setIds]=useState(['',''])
  const current=ids.map((id,i)=>saved.find(e=>e.id===id)??saved[i])
  const reflected=records.filter(r=>r.expression)
  return <section className="card comparison">
    <h2>长期回顾</h2>
    <p>{reflected.length ? '最近 '+Math.min(7,reflected.length)+' 次有反馈的练习中，'+reflected.slice(0,7).filter(r=>r.expression==='说清楚了').length+' 次说清楚了想说的话。' : '记录自己的感受，看看哪些场合更容易开口。'}</p>
    {saved.length<2 && <p className="small">练习时点「选作对比录音」再保存记录。留两段后，可以在这里对照听。</p>}
    {saved.length>=2 && <div className="compare-pair">{current.map((e,i)=><div key={i}>
      <label>{i===0?'录音 A':'录音 B'}
        <select aria-label={i===0?'录音 A':'录音 B'} value={e.id} onChange={ev=>{
          const v=ev.target.value
          setIds(current.map((item,j)=>i===j?v:item.id===v?e.id:item.id))
        }}>
          {saved.map(r=>{const t=new Date(r.at)
            return <option key={r.id} value={r.id}>{r.date} {pad(t.getHours())}:{pad(t.getMinutes())} · {r.set}</option>
          })}
        </select>
      </label>
      <Player entry={e} key={e.id}/>
      <p className="small">{[e.sample,e.feeling,e.expression,e.ease].filter(Boolean).join(' · ')}</p>
    </div>)}</div>}
  </section>
}
