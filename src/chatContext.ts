import type { Line } from './followup'

// The phone model has a 2048-token window. Leave room for the instructions,
// role delimiters, current utterance and reply. Budget whole exchanges.
export function modelHistory(lines:Line[], input:string) {
  if(!lines.length)return []
  const opening=lines[0]
  const rounds=Math.floor((lines.length-1)/2)
  let remaining=1050-input.length-opening.text.length
  const selected:Line[]=[]
  for(let i=rounds;i>0 && selected.length<24;i--){
    const user=lines[2*i-1], reply=lines[2*i]
    const size=user.text.length+reply.text.length
    if(size>remaining)break
    selected.unshift(user,reply)
    remaining-=size
  }
  // On a long chat retain the initial request as well as the recent turns.
  if(selected.length<2*rounds && selected.length>=4){
    const cost=lines[1].text.length+lines[2].text.length
    if(cost<=remaining+selected[0].text.length+selected[1].text.length){
      selected.splice(0,2,lines[1],lines[2])
    }
  }
  return [opening,...selected].map(({mine,text})=>({mine,text}))
}
