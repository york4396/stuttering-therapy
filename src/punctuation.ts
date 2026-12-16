// The offline recognizer usually emits plain Chinese. Add punctuation only to
// speech, without treating hesitations, repeated words or numbers as breaks.
const terminal = /[。！？!?…]$/u
const greeting = /^(大家好|早上好|早安|下午好|晚上好|您好|你好|喂|好的|好啊|没问题|没关系|不好意思|打扰一下|对不起|谢谢您|谢谢你|谢谢)(?=我|咱|你|您|想|请|麻烦|可以|能|帮|这|那|今天|明天|现在|刚才|有|去|要|不用|不需要|再见|等一下)/u
const lead = /^(我想咨询一下|我想问一下|我想请问一下|想问一下|麻烦问一下|请问一下|请问)(?=[\p{Script=Han}\d])/u
const connector = /然后|但是|不过|所以|因为|后来|另外|接下来|首先|其次|最后我|可是我|请问|麻烦您|我还想|还想问一下/gu
const questionWord = /怎么|怎样|如何|为什么|几点|几号|几楼|几路|几站|几次|多少|哪|多远|多久|多长时间|什么时候|什么地方|什么时间|谁来|什么价|什么车|什么情况|什么原因|要什么|什么样|什么东西/u

function ending(clause:string) {
  if(/[吗呢嘛]$|是不是|能不能|可不可以|行不行|有没有|要不要|好不好|对不对|方便不方便/u.test(clause))return '？'
  if(/不知道|不清楚|没想好|不确定|忘了|记不清|不管|无论|不论|没什么|不怎么样/u.test(clause))return '。'
  if(/(?:什么名字|几个人|几位|几份|几分糖|谁一起|谁去|什么)(?:来着|啊|呀)?$/u.test(clause))return '？'
  if(questionWord.test(clause)||/(?:谁|什么|多大|多高|多贵|多晚)$/u.test(clause))return '？'
  return '。'
}

function punctuateClause(text:string) {
  let result=text.replace(greeting,'$1，').replace(lead,'$1，')
  result=result.replace(connector,(word,index,s)=>{
    const before=s.slice(0,index).split(/[，。！？、,!?；;]/u).at(-1)!
    if(index+word.length===s.length || /[之只]$/u.test(before))return word
    if(before.endsWith('吗'))return '？'+word
    if(before.length<4)return word
    return (before.length>=18?'。':'，')+word
  })
  return result.replace(/([\p{Script=Han}\d])(?=谢谢[您你]?$|辛苦了$|麻烦您了$)/u,
    (_,last,i,s)=>i<2 || /(?:非常|特别|真的|真是|好好|想|先|要|多多)$/u.test(s.slice(0,i+1)) ? last : last+(['吗','呢'].includes(last)?'？':'，'))
}

export function punctuateSpeech(raw:string) {
  const text=raw.trim()
  if(!/\p{Script=Han}/u.test(text)||terminal.test(text))return text
  const formatted=text.replace(/[^，。！？、,!?；;：:\n]+/gu,punctuateClause)
  // Keep the original words within LocalChat's 300-character input limit.
  if(text.length<=300 && formatted.length>=300)return text
  if(/[，、,；;：:.」”）)]$/u.test(formatted))return formatted
  if(/(?:^|[，。！？])请问/u.test(formatted.split(/[。！？]/u).at(-1)!))return formatted+'？'
  const last=formatted.split(/[，。！？,!?；;]/u).at(-1)!
  return formatted+ending(last)
}
