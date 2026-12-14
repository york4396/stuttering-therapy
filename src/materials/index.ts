import { dialogues } from './dialogues'
import { readings } from './readings'
import { words } from './words'

export const themes = ['三餐买菜', '通勤出行', '快递购物', '小区生活', '工作沟通', '公共服务', '亲友往来', '家乡节庆', '学习休闲']
export const classics = '经典素材'
export const dailyCount = themes.length * 10
export type Material = { title: string; topic: string; scene: string; prompts: string[]; preview: string }

// Compute the local calendar day independently of elapsed hours or number of records.
// The same index always addresses all six parts of the same scene.
export function dayIndex(date: Date) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  const offset = (day - Date.UTC(2026, 11, 14)) / 86400000
  return ((offset % dailyCount) + dailyCount) % dailyCount
}

const retell = [
  '假如要给朋友发条微信语音，你会怎样讲这件事？',
  '试着从最有意思的那个瞬间讲起，再说说之前发生了什么。',
  '想象有人问“后来呢”，你会怎么接着讲？',
  '把这个故事讲给第一次听说它的朋友，补上一点背景。',
  '试试用三句话，说说起因、经过和你印象最深的地方。',
  '假如再遇到这样的事，你会怎么做？把想法也讲进去。',
  '讲完事情的经过，再补一句当时自己的感受。',
  '用一句话概括这个故事，再选一个细节展开讲。',
  '试着换成另一个在场的人，讲讲你看到的事。',
  '把故事讲给熟人听，最后也问问对方的经历吧。',
]

// Interleave themes so two consecutive days do not ask for the same kind of interaction.
function sceneForDay(index: number): Record<string, Material> {
  const group = index % themes.length
  const row = Math.floor(index / themes.length)
  const topic = themes[group]
  const [scene, open, question, reply, ending, interruption, request] = dialogues[group][row]
  const [title, first, second, third, last, cue, expand, memory] = readings[group][row]
  const [soft, short, sentence, lip, brief, line] = words[group][row]
  const pack = (title: string, preview: string, ...prompts: string[]): Material => ({title, topic, scene, preview, prompts})
  return {
    onset: pack(soft, sentence, soft[0], soft, short, sentence),
    contact: pack(lip, line, lip[0], lip, brief, line),
    dialogue: pack(scene, open, open, question, reply, ending),
    phrasing: pack(title, first.replaceAll(' / ', '，'), first, second, third, last),
    story: pack(title, cue, cue, expand, memory, retell[(row + group) % retell.length]),
    support: pack(scene, request, interruption, request, reply),
  }
}

const days = Array.from({length: dailyCount}, (_, index) => sceneForDay(index))
export function materialList(id: string, original: {sets: string[], steps: {prompts: string[]}[]}): Material[] {
  const legacy = original.sets.map((title,i) => {
    const prompts = original.steps.map(s => s.prompts[i])
    return {title, topic: classics, scene: title, prompts, preview: prompts[id === 'onset' || id === 'contact' ? 3 : 0]}
  })
  return [...days.map(day => day[id]), ...legacy]
}

export const requestSteps = [
  {title:'听听对方怎么说',hint:'想象你正要表达自己的意思，对方插了一句话。你希望对方怎么听？试着回应一下。',question:true},
  {title:'说出你需要的支持',hint:'下面是一种回应。你可以换成自己的语气，也可以选择不解释。'},
  {title:'回到原本的话题',hint:'接着说出你原本想表达的内容。可以参照这句，也可以把它改得更贴近自己的情况。'},
]
