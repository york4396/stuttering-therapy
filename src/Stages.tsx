import { useState, useEffect } from 'react'
import { ArrowRight, Check, ChevronRight, Route, Shuffle, Pause, Play } from 'lucide-react'
import { Modal } from './ui'
import { stages, pictures, type Stage } from './path'
import type { Entry } from './data'
import { BusFront, Backpack, Coffee, CakeSlice, Sprout, Armchair, LampDesk, BookOpen, Flower2, Droplets, Soup, Milk } from 'lucide-react'

export function PathHome({stage,start,records}:{stage:Stage; start:(n:Stage)=>void; records:Entry[]}) {
  const [open,setOpen]=useState(false)
  const selected=stages[stage]
  return <div className="card path-home">
    <div className="spread"><h2 className="inline"><Route size={19}/>渐进练习</h2>
      <button className="text-button link" onClick={()=>setOpen(true)}>选择阶段<ChevronRight size={16}/></button></div>
    <button className="path-start" onClick={()=>start(stage)}>
      <span className="path-num">0{stage+1}</span>
      <span><b>{selected.title}</b><small>{selected.hint}</small></span><ArrowRight size={20}/>
    </button>
    {open && <Modal title="选择阶段" close={()=>setOpen(false)}>
      <p>从今天想练的地方开始。随时可以返回、重复或跳过。</p>
      {stages.map(({title,hint},i)=><button key={title} className="path-start" aria-current={stage===i?'step':undefined} onClick={()=>{setOpen(false);start(i as Stage)}}>
        <span className="path-num">0{i+1}</span>
        <span><b>{title}</b><small>{hint}</small></span>
        {records.some(r=>r.stage===i)?<Check size={18} aria-label="练过"/>:<ChevronRight size={18}/>}
      </button>)}
    </Modal>}
  </div>
}

const objects=[[Soup,Milk],[BusFront,Backpack],[Flower2,Droplets],[LampDesk,BookOpen],[Armchair,Sprout],[Coffee,CakeSlice]]
export function Picture({index}:{index:number}){
  const [a,b]=objects[index]
  const [title,first,last]=pictures[index]
  const A=a,B=b
  return <div className={'scene-art scene-'+index} role="img" aria-label={title+'，'+first+'和'+last}>
    <div className="scene-sun"/><div className="scene-hill"/>
    <A size={76} strokeWidth={1.35}/><B size={47} strokeWidth={1.5}/>
  </div>
}

export function ExpressionCue({question,change}:{question:string;change:()=>void}){
  return <button className="text-button" onClick={change} aria-label={'换个问题，当前是'+question}><Shuffle size={15}/>换个问题</button>
}

export function Pace({groups,stopped}:{groups:string[];stopped:boolean}){
  const [gap,setGap]=useState(1500)
  const [position,setPosition]=useState<number>()
  useEffect(()=>{if(stopped)setPosition(undefined)},[stopped])
  useEffect(()=>{
    if(position===undefined||stopped||!groups.length)return
    const timer=setTimeout(()=>setPosition(position+1===groups.length?undefined:position+1),gap)
    return ()=>clearTimeout(timer)
  },[position,gap,stopped,groups.length])
  if(!groups.length)return null
  return <div className="pace">
    <div className="spread">
      <button type="button" className="text-button link" onClick={()=>setPosition(position===undefined?0:undefined)}>
        {position===undefined?<><Play size={15}/>逐组提示</>:<><Pause size={15}/>停止提示</>}
      </button>
      <label>每组停留 <select aria-label="每组停留" value={gap} onChange={e=>setGap(Number(e.target.value))}>
        {[1000,1500,2000,3000,5000].map(g=><option key={g} value={g}>{g/1000} 秒</option>)}
      </select></label>
    </div>
    {position!==undefined && <div className="pace-live"><strong>{groups[position]}</strong><small>{position+1} / {groups.length}</small></div>}
  </div>
}
