import type { Line } from './followup'

// Only completed online exchanges belong in a request. Restored older drafts,
// preset practice and interrupted sends are private, even after a key is added.
export function modelHistory(lines:Line[]) {
  if(!lines.length)return []
  const history=[lines[0]]
  for(let i=Math.max(1,lines.length-200);i+1<lines.length;i+=2) {
    if(lines[i].online===true && lines[i+1].text && !lines[i+1].guided)history.push(lines[i],lines[i+1])
  }
  // Bound unusually long readings by whole pairs, keeping the opening and newest turns.
  let remaining=120000
  for(let i=history.length-1;i>0;i-=2) {
    remaining-=history[i].text.length+history[i-1].text.length
    if(remaining<0){history.splice(1,i);break}
  }
  return history.map(({mine,text})=>({mine,text}))
}
