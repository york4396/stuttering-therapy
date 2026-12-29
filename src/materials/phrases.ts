import { continuations } from './continuations'
import { classicalPassages, classicReadings, readings } from './readings'

export const plainReading = (text:string) => text.replaceAll('|','')

// Index whole clauses, not individual words. For example 拿手 in 拿手机
// is not the same word as in 拿手菜. Keep quoted words in their clause so pauses can sit outside the quotes.
const groups = new Map<string,string>()
function indexReading(text:string) {
  for(const clause of text.match(/[\p{L}\p{M}\p{N}“”|]+/gu) ?? []) {
    groups.set(plainReading(clause),clause)
  }
}
for(const theme of readings) {
  for(const passage of theme) passage.slice(1,5).forEach(indexReading)
}
Object.values(continuations).forEach(indexReading)
classicReadings.flat().forEach(indexReading)
for(const [,text] of classicalPassages) indexReading(text)

export function markedClause(clause:string) {
  return groups.get(clause)
}

// A system tokenizer can return 公 / 交 / 车 even for a familiar noun.
// For new sentences we can join complete tokens, never cut inside one.
let knownGroups: Set<string> | undefined
export function joinKnownGroups(tokens:string[]) {
  knownGroups ??= new Set(Array.from(groups.values()).flatMap(s=>s.split(/\|+/)))
  const result:string[]=[]
  for(let i=0;i<tokens.length;){
    let candidate=tokens[i], end=i+1
    for(let j=end;j<tokens.length;j++){
      candidate+=tokens[j]
      if(candidate.length>4)break
      if(knownGroups.has(candidate))end=j+1
    }
    result.push(tokens.slice(i,end).join(''))
    i=end
  }
  return result
}
