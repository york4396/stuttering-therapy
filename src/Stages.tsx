import { Shuffle, BusFront, Backpack, Coffee, CakeSlice, Sprout, Armchair, LampDesk, BookOpen, Flower2, Droplets, Soup, Milk } from 'lucide-react'
import { pictures } from './path'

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
