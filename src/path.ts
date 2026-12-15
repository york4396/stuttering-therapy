import { exercises } from './content'
import { topics } from './materials/topics'
import { type Material } from './materials'

export const stages = [
  { title:'短句起步', lesson:'phrasing', hint:'从一两个字开始，自己决定停多久' },
  { title:'分词表达', lesson:'story', hint:'看图、造句，再用自己的话讲一件事' },
  { title:'渐进对话', lesson:'dialogue', hint:'分几次说，准备好再把整句发出去' },
  { title:'自然表达', lesson:'dialogue', hint:'放下字数提示，跟着话题来回聊' },
  { title:'生活实践', lesson:'support', hint:'挑一件小事，和身边的人说几句' },
  { title:'长期回顾', lesson:'', hint:'对比以前的录音，看看哪些场合更自在' },
] as const
export type Stage = 0|1|2|3|4|5
export const validStage = (v:number):v is Stage=>Number.isInteger(v)&&v>=0&&v<stages.length
export const nextStage = (n:Stage) => Math.min(n+1,5) as Stage

const passages = [
  ['小石潭记','从小丘西行百二十步，隔篁竹，闻水声，如鸣珮环，心乐之。','水声','你在什么地方听过好听的水声？'],
  ['桃花源记','忽逢桃花林，夹岸数百步，中无杂树，芳草鲜美，落英缤纷。','桃花','春天你想去哪里走一走？'],
  ['陋室铭','山不在高，有仙则名。水不在深，有龙则灵。','山水','你更喜欢爬山还是看海？'],
  ['记承天寺夜游','庭下如积水空明，水中藻、荇交横，盖竹柏影也。','月光','晚上散步时，你见到了什么？'],
  ['爱莲说','予独爱莲之出淤泥而不染，濯清涟而不妖。','莲花','闻到花香时，你会想起谁？'],
  ['岳阳楼记','沙鸥翔集，锦鳞游泳，岸芷汀兰，郁郁青青。','湖边','在湖边坐一会儿，你会看什么？'],
  ['兰亭集序','是日也，天朗气清，惠风和畅。','春风','天气好时，你想约谁出门？'],
  ['醉翁亭记','野芳发而幽香，佳木秀而繁阴。','树荫','夏天你喜欢去哪儿乘凉？'],
  ['论语','有朋自远方来，不亦乐乎？','朋友','外地的朋友来了，你会带他去哪？'],
  ['观沧海','水何澹澹，山岛竦峙。树木丛生，百草丰茂。','大海','你记忆里的海是什么样？'],
  ['山中与裴秀才迪书','寒山远火，明灭林外。深巷寒犬，吠声如豹。','灯火','夜里从窗户望出去，你看见什么？'],
  ['归去来兮辞','云无心以出岫，鸟倦飞而知还。','回家','回到家你想先做什么？'],
]
export const openings:Material[]=passages.map(([title,passage,word,question])=>({
  title,scene:title,topic:'古文短读',preview:passage,prompts:[passage,passage,word,question],
}))

const tasks = [
  ['家人','问问今天吃了什么，分享一下自己的一餐。','说一件今天碰到的小事，听听对方怎么想。','商量周末要不要一起吃饭。','问问最近睡得怎么样，等对方说完。','聊一聊家里最近要添置的东西。','问一道家常菜的做法，确认一个步骤。','分享一张老照片，说说你记得的场景。'],
  ['朋友','约个时间散步，一起定个碰面地点。','推荐最近听到的一首歌，问问朋友的感受。','问问周末计划，看看能否一起参加。','给朋友打个简短电话，说一件趣事。','问问附近有什么好吃的，再聊聊口味。','和朋友说说最近试过的一件新事。','请朋友帮你在两个选项之间拿主意。'],
  ['同事','问问中午想吃什么，提一个建议。','简单同步手头的进度，确认下一步。','问一下方便沟通的时间，商定地点。','向同事确认一个细节，再用自己的话复述。','聊聊通勤路线，问对方路上花多久。','说一件今天需要协助的事。','感谢同事帮忙，告诉对方具体帮到了哪里。'],
  ['陌生人','买东西时问一下价格，听完道谢。','点单时说出自己的口味，确认能否调整。','取件时说明来意，离开时道别。','需要问路时，听完再确认一个路口。','结账前问能否用自己习惯的方式付款。','等车时向工作人员确认行驶方向。','买水果时问问哪种适合今天吃。'],
]
export const outings:Material[]=Array.from({length:28},(_,i)=>{
  const [who,...ideas]=tasks[i%4], task=ideas[Math.floor(i/4)]
  return {title:who+' · '+task.split(/[，。]/)[0],scene:who,topic:'生活实践',preview:task,
    prompts:[task,'想好开场的一句话，给对方留出回答的时间。','对方说了什么？你怎样接的？还有什么想补充的？']}
})

export const pathSteps = {
  start:[
    {title:'一个字也可以',hint:'试着让字音自然落下，再停一停。可调整每组长度。'},
    {title:'合起来读',hint:'把相邻的字连起来，在哪里停由你决定。'},
    {title:'用这个词说句话',hint:'现在放下原文，想到什么就说什么。'},
    {title:'说说自己的经历',hint:'用自己的话回答。短短一句也可以。',question:true},
  ],
  express:[
    {title:'看图说一说',hint:'找一个细节，说说你看到了什么。'},
    {title:'拿两个词造句',hint:'用下面的词说一句话，也可以换个说法。'},
    {title:'聊个话题',hint:'给自己留足时间，想一想再回答。',question:true},
    {title:'展开说一说',hint:'加入一个细节，像给朋友发语音一样说。',question:true},
  ],
  life:[
    {title:'选一件真的想办的事',hint:'可以先排练。今天没有合适的机会，换个任务也可以。'},
    {title:'去和对方聊几句',hint:'练习计时已暂停。收起手机再交流，回来后点下一步。'},
    {title:'刚才聊得怎么样',hint:'回想这次交流，也可以记下下次想尝试的事。'},
  ],
}
export const pictures=[
  ['早餐铺','包子','豆浆'],['车站','公交车','背包'],['窗台','绿植','水壶'],
  ['夜读','台灯','书本'],['公园','长椅','小树'],['下午茶','咖啡','蛋糕'],
]
export const pathSets=(stage:Stage|undefined,id:string) => stage===0 ? openings : stage===4 ? outings : exercises[id].materials
export const initialChoice=(stage:Stage|undefined,day:number) =>
  stage===0 ? day%openings.length : stage===4 ? day%outings.length : stage===3 ? exercises.dialogue.materials.length-topics.length+day%topics.length : day
