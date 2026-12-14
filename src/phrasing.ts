import { phrases } from './materials/phrases'
export const rhythms = ['2–3 字','5–6 字','7–8 字','自然读'] as const
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-CN',{granularity:'word'}) : null

// Prefer whole words and natural boundaries. A name or a number can exceed the target.
function divide(text: string, max: number) {
  const words:string[] = []
  const boundaries = new Map<number,string>()
  if (segmenter) for (const item of segmenter.segment(text)) boundaries.set(item.index,item.segment)
  for (let i=0; i<text.length;) {
    let word = ''
    for (let n=Math.min(5,text.length-i); n>=2; --n) {
      const candidate = text.slice(i,i+n)
      if (phrases.has(candidate)) { word=candidate; break }
    }
    if (!word) {
      const fallback = boundaries.get(i)
      const startsNextWord = [2,3,4].some(n=>phrases.has(text.slice(i+1,i+1+n)))
      word = fallback && !startsNextWord ? fallback : String.fromCodePoint(text.codePointAt(i)!)
    }
    words.push(word)
    i += word.length
  }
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
export function markPhrases(text: string, rhythm: number) {
  const clean = text.replace(/\s+\/\s+/g,'')
  const max = [3,6,8][rhythm]
  if (!max) return clean
  return clean.replace(/[\p{L}\p{M}\p{N}]+/gu, clause => divide(clause,max))
}
