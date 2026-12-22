import { useState } from 'react'
import { Check, Search, ChevronRight, X } from 'lucide-react'
import { exercises } from './content'
import { themes, classics, dayIndex, dailyCount, practiceOrder } from './materials'
import { Art, Modal } from './ui'

const catalog = Object.entries(exercises).flatMap(([id, exercise]) => exercise.materials.map((material,index) => ({
  id, index, material, exercise,
  text: [exercise.name, material.title, material.scene, ...material.prompts].join(' '),
})))

type Props = {
  lesson?: string; active?: number; paired?:boolean; date?:Date
  close: () => void
  choose: (id: string, index: number) => void
}

export function MaterialPicker({lesson,active,paired,date=new Date(),close,choose}: Props) {
  const [topic,setTopic] = useState('')
  const [filter,setFilter] = useState(lesson || '')
  const [query,setQuery] = useState('')
  const [limit,setLimit] = useState(30)
  const daily = dayIndex(date)
  const count=paired?dailyCount:filter?exercises[filter].materials.length:Math.max(...Object.values(exercises).map(e=>e.materials.length))
  const rank:number[]=[]
  practiceOrder(date,count).forEach((index,i)=>{rank[index]=i})
  const terms = query.trim().split(/\s+/)
  const matches = catalog.filter(item =>
    (!paired || item.index<dailyCount) && (!filter || item.id === filter) && (!topic || item.material.topic === topic) &&
    terms.every(word => item.text.includes(word) || item.material.topic === word)
  ).sort((a,b) => rank[a.index] - rank[b.index])
  function sample(preview: string, prompts: string[]) {
    const term = terms.find(word => word && !preview.includes(word) && prompts.some(p => p.includes(word)))
    return term ? prompts.find(p => p.includes(term)) : preview
  }
  return <Modal wide title={lesson ? exercises[lesson].name + ' · 换素材' : '查找素材'} close={close}>
    <div className="picker">
      <div className="search-field">
        <Search size={18}/>
        <input aria-label="搜索素材" type="text" value={query} placeholder="搜索场景、词语或句子" onChange={e => {setQuery(e.target.value); setLimit(30)}}/>
        {query && <button className="icon-btn" aria-label="清空搜索" onClick={() => {setQuery(''); setLimit(30)}}><X size={17}/></button>}
      </div>
      <div className="picker-filters">
        <select value={topic} aria-label="筛选主题" onChange={e => {setTopic(e.target.value); setLimit(30)}}>
          <option value="">全部主题</option>
          {(paired?themes:[...themes,classics]).map(t => <option key={t}>{t}</option>)}
        </select>
        {!lesson && <select aria-label="筛选练习" value={filter} onChange={e => {setFilter(e.target.value);setLimit(30)}}>
          <option value="">全部练习</option>
          {Object.entries(exercises).map(([id,ex]) => <option key={id} value={id}>{ex.name}</option>)}
        </select>}
        <span role="status">共 {matches.length} 组</span>
      </div>
      <div className="material-list" key={filter+topic+query}>
        {matches.slice(0,limit).map(({id,index,material:m,exercise:ex}) =>
          <button key={id+index} aria-current={index === active || undefined} onClick={() => choose(id,index)}>
            {!lesson && <Art index={ex.art}/>}
            <span className="material-info">
              <span className="material-meta">{!lesson && ex.name + ' · '}{m.topic}{index === daily && <em>今日推荐</em>}</span>
              <b>{m.title}</b>
              <span className="sample">{sample(m.preview,m.prompts)}</span>
            </span>
            {index === active ? <Check aria-label="已选" size={19}/> : <ChevronRight size={18}/>}
          </button>
        )}
        {matches.length > limit && <button className="more" onClick={() => setLimit(limit+30)}>查看更多素材</button>}
        {!matches.length && <div className="no-match"><p>没找到合适的素材，试试更短的关键词。</p>
          <button className="secondary" onClick={() => {setTopic(''); setFilter(lesson || ''); setQuery('');setLimit(30)}}>清除筛选</button>
        </div>}
      </div>
    </div>
  </Modal>
}
