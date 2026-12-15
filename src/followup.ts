import type { Material } from './materials'

export type Line = { mine:boolean; text:string; guided?:boolean }
type Cue=[RegExp,string,string]
const cues:Cue[]=[
  [/豆浆|奶茶|咖啡|拿铁|饮料/,'饮品的口味','你喜欢喝甜一点的还是原味的？'],
  [/煎饼|薄脆|鸡蛋|油条/,'是否加辣','辣酱给你刷一点吗？'],
  [/高铁|火车|动车/,'预计几点到站','你预计几点到站？'],
  [/取件|包裹|快递|来取/,'方便取件的时间','你几点方便过来取？'],
  [/鱼|红烧|清蒸|做饭|做菜/,'这道菜怎么做','这道菜你平时怎么做？'],
  [/薄荷|叶子|绿植|盆栽/,'平时多久浇一次水','你平时多久浇一次水？'],
  [/堵车|堵在|坐过|晚点|迟到/,'后来怎么处理的','后来你是怎么处理的？'],
  [/加班|下班|开会|项目|进度|同事/,'工作中最费时间的事','今天哪件事最费时间？'],
  [/爬山|公园|散步|旅行|逛街|旅游/,'同行的人','你想跟谁一起去？'],
  [/骑车|跑步|打球|健身|游泳/,'平时在哪里运动','你一般在哪儿运动？'],
  [/约|周末|周六|周日|明天/,'具体的时间安排','你觉得几点合适？'],
  [/地铁|公交|打车|开车/,'路上要花多少时间','路上大概需要多久？'],
  [/书|电影|电视剧|小说/,'印象最深的片段','哪一段让你印象最深？'],
  [/猫|狗|宠物/,'它平时爱干什么','它平时最喜欢干什么？'],
  [/累|担心|烦|害怕|紧张/,'当时的感受','哪一刻让你最有这种感觉？'],
  [/开心|高兴|喜欢|不错/,'最喜欢的细节','你最喜欢其中哪一点？'],
]
const spares=[
  ['刚提到的事情中最重要的细节','这里面你最在意的是什么？'],
  ['下一步打算','接下来你想怎么安排？'],
  ['选择的原因','你怎么想到这个主意的？'],
  ['还有什么想补充的','还有什么想补充的吗？'],
  ['有没有其他选择','还有别的选择吗？'],
]
const normalize=(s:string)=>s.replace(/[\s\p{P}]/gu,'')
export function repeated(text:string,lines:Line[]){
  const key=normalize(text)
  return !key||lines.some(l=>{
    const old=normalize(l.text)
    return old===key||(!l.mine&&Math.min(old.length,key.length)>=5&&(old.endsWith(key)||key.endsWith(old)))
  })
}
export const asksQuestion=(text:string)=>/[？?]|[吗么呢][。！!\s]*$|能不能|行不行|有没有|可不可以|多少钱|怎么走|在哪[儿里]|几点开/.test(text)
export function followup(material:Material,lines:Line[],input:string,alternative=0){
  const past=lines.filter(l=>l.mine).slice(-2).map(l=>l.text).reverse()
  const candidates=[input,...past,material.title].flatMap(v=>cues.filter(([match])=>match.test(v)).map(([,target,question])=>[target,question]))
  if(material.prompts[0]===material.title)candidates.push(['这个话题的另一个细节',material.prompts[3]])
  const round=(lines.length-1)/2%spares.length
  candidates.push(...spares.slice(round),...spares.slice(0,round))
  const recent=lines.slice(-8)
  const unique=[...new Map(candidates.map(pair=>[pair[1],pair])).values()].filter(([,q])=>!repeated(q,recent))
  const [target,question]=unique[alternative%unique.length]??spares[round]
  return {target:asksQuestion(input)?'回答':target,question}
}

// Replies are for conversation only. An invalid or looping generation gets a labelled prompt.
export function cleanReply(value:string,lines:Line[],answer:string) {
  const replying=asksQuestion(answer)
  const text=value.trim().replace(/^(?:问句|回复|回答|追问|问题|助手|我问|你问|店员|摊主|对方|朋友)[：:]\s*/,'')
    .replace(/^[“「"]|[”」"]$/g,'').split(replying?/(?<=[。！？!?])/ : /(?<=[？?])/)[0].trim()
  if(text.length>88||text.length<2||(!replying&&!/[?？]/.test(text))||/\n|<|>|输出|问句|提问|你是(?!不是)|身份|和你聊天的人|语音识别|口吃|发音训练|确诊|治愈|请提供|银行卡|验证码|身份证/.test(text))return ''
  if(repeated(text,[...lines,{mine:true,text:answer}]))return ''
  if(replying)return text
  if(/怎么去|怎么走|什么交通/.test(text)&&/地铁|高铁|打车|公交|骑车|走路|步行|开车/.test(answer))return ''
  if(/几个.*蛋/.test(text)&&/[一二两三四五\d]个.*蛋/.test(answer))return ''
  if(/几点|什么时间/.test(text)&&/\d点|[一二三四五六七八九十两]点|\d:\d/.test(answer))return ''
  return text
}
