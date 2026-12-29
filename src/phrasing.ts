import { joinKnownGroups, markedClause, plainReading } from './materials/phrases'
// Keep stored IDs stable. ID 1 was the old 5–6 character reading option.
export const rhythms = [[0,'2–3 字'],[2,'7–8 字'],[3,'自然读']] as const
// Only unannotated text needs a tokenizer. Never cut an unknown word into
// individual characters when an older WebView has no Chinese segmentation.
let segmenter: Intl.Segmenter | undefined
function tokenize(text:string) {
  if(typeof Intl.Segmenter!=='function')return [text]
  const tokenizer = segmenter ??= new Intl.Segmenter('zh-CN',{granularity:'word'})
  return text.split(/([零一二三四五六七八九十百两0-9]+号线|[东西南北]站)/u)
    .flatMap((part,i)=>i%2 ? [part] : joinKnownGroups(Array.from(tokenizer.segment(part),s=>s.segment)))
}

function divide(text: string, max: number): string {
  const marked=markedClause(text)
  if(marked && max===3)return marked.replace(/\|+/g,' / ')
  if(marked && max===8)return plainReading(marked.replaceAll('||',' / '))
  // In new text the tokenizer may treat each quote as a freestanding word.
  // Keep the marks attached to the quoted text, even in short-word mode.
  if(!marked && /[“”]/u.test(text)){
    return text.replace(/[\p{L}\p{M}\p{N}]+/gu,part=>divide(part,max))
  }
  const words=marked?.split(/\|+/) ?? tokenize(text)
  if(max===2)return words.join(' / ')
  // Longer rhythms may only remove reviewed breaks, never add new ones.
  const cost = Array<number>(words.length+1).fill(Infinity)
  const next: number[] = []
  cost[words.length] = 0
  for (let i=words.length-1; i>=0; --i) {
    let length = 0
    for (let j=i; j<words.length; ++j) {
      length += words[j].length
      if (j>i && length > max+1) break
      const deviation = Math.max(0, max-1-length, (length-max)*2)
      const orphan = length===1 ? 3 : 0
      const split = /^[的了着过地得吗吧呢呀啊]$/.test(words[j+1]) ? 5 : /^[把被在给很和也就刚一两还]$/.test(words[j]) ? 3 : 0
      const score = cost[j+1]+deviation**2+orphan+split+.05
      if (score < cost[i]) { cost[i]=score; next[i]=j+1 }
    }
  }
  const result = []
  for (let i=0; i<words.length; i=next[i]) result.push(words.slice(i,next[i]).join(''))
  return result.join(' / ')
}
export function markPhrases(text: string, rhythm: number, classical=false) {
  const clean = text.replace(/\s+\/\s+/g,'')
  const max = [3,6,8,0,1,2,4][rhythm]
  if(max===1 || (classical&&max===2)) return clean.replace(/[\p{Script=Han}]+/gu, part=>
    (max===1 ? Array.from(part) : part.match(/.{1,2}/gu)!).join(' / '))
  if (!max) return clean
  return clean.replace(/[\p{L}\p{M}\p{N}“”]+/gu, clause => divide(clause,max))
}
