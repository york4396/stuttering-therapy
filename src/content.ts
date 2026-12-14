import { materialList, type Material } from './materials'
type OriginalExercise = {
  name: string
  intro: string
  group: '发声技巧' | '朗读表达' | '日常沟通'
  minutes: number
  art: number
  sets: string[]
  steps: { title: string; hint: string; prompts: string[]; question?: boolean }[]
  transfer: string
}
const originals: Record<string, OriginalExercise> = {
  onset: {
    name: '轻柔起音', intro: '从一个音到日常用语，感受轻松开口', group: '发声技巧', minutes: 3, art: 0,
    sets: ['啊 · 早安', '哦 · 发现', '爱 · 日常'],
    steps: [
      { title: '从一个音开始', hint: '保持自然呼吸。呼气时，试着把声音从很轻带到平常的音量。轻轻试一次就好。', prompts: ['啊', '哦', '爱'] },
      { title: '带进一个词或短语', hint: '让第一个音轻轻开始，再自然接上后面的字。不用拖长，也不用一口气说完。', prompts: ['阿姨', '哦，原来', '爱好'] },
      { title: '连成短句', hint: '把这个开头放进一句话里。按舒服的音量说，如果觉得费力，停一停再继续。', prompts: ['阿姨，早上好。', '哦，原来是这样。', '爱好可以有很多种。'] },
      { title: '像聊天一样说', hint: '想象在和熟悉的人聊天。把注意力放回想说的内容，按自己的习惯说就好。', prompts: ['阿姨，今天也去公园散步吗？', '哦，我发现了一条新路线。', '爱看书的朋友，推荐了这本小说。'] },
    ],
    transfer: '下次和熟人打招呼时，如果愿意，可以试试让第一个音轻轻出来。'
  },
  phrasing: {
    name: '分句朗读', intro: '在意思完整的地方停一停，找到自己的节奏', group: '朗读表达', minutes: 4, art: 1,
    sets: ['湖边散步', '周末来信', '一杯热茶'],
    steps: [
      { title: '试读一个短句', hint: '斜线是可以停顿的位置。读完一个意思，想停就停，准备好再往下说。', prompts: ['清晨 / 我来到湖边。', '周末 / 我收到一封信。', '午后 / 我泡了一杯茶。'] },
      { title: '接上下一句', hint: '想象有人在听你描述眼前的画面。自然换气，不必让每次停顿一样长。', prompts: ['远处的山 / 还笼着一层薄雾。', '信封的右上角 / 贴着一张小小的邮票。', '阳光透过窗帘 / 落在木桌上。'] },
      { title: '读一小段', hint: '可以借助斜线，也可以自己选择停顿的位置。出现重复或停顿时，从原处接着说即可。', prompts: ['我沿着湖岸往前走。/ 风吹过树梢，/ 一只小鸟飞向了对岸。', '我慢慢展开信纸。/ 好久不见的朋友，/ 邀请我春天一起去看花。', '茶叶在杯子里舒展开来。/ 我捧起杯子，/ 闻到了一阵淡淡的清香。'] },
      { title: '自己安排停顿', hint: '这次没有斜线。按照你想传达的意思来读，也可以换成自己的话。', prompts: ['再往前走一小段，就能看到一座木桥。桥上有人在静静地看风景。', '我拿出纸和笔，写下最近的生活。我已经开始期待下一次见面了。', '这一刻很安静。我把书翻到昨天读过的那一页，继续读了起来。'] },
    ],
    transfer: '下次发语音消息时，可以先说一件事，停一下，再说下一件。'
  },
  dialogue: {
    name: '情景对话', intro: '模拟生活中的对话，练习说出自己的想法', group: '日常沟通', minutes: 3, art: 2,
    sets: ['咖啡店点单', '电话预约', '会议发言', '问路'],
    steps: [
      { title: '开口打招呼', hint: '想象自己就在这个场景里。先打个招呼，等你准备好了再提出需求。', prompts: ['你好，我想点杯咖啡。', '您好，我想预约理发。', '大家好，我想分享一个想法。', '你好，打扰一下，我想问个路。'] },
      { title: '听听对方怎么问', hint: '这是对方的话。想一想你要传达的重点，试着自己回答，也可以看下一步的例句。', prompts: ['您想喝什么？在店里喝吗？', '您打算哪天过来？', '你觉得从哪里开始比较好？', '您想去哪里？'], question: true },
      { title: '说出具体想法', hint: '这是一种答法。把例句改成自己喜欢的说法，停顿和重复都没关系。', prompts: ['一杯热拿铁，谢谢。我在这里喝。', '周六下午三点左右，还有空位吗？', '我建议先听听大家的需求，再决定下一步。', '我想去图书馆，走路大概要多久？'] },
      { title: '自然地结束', hint: '试着确认一件事，或简单道谢。愿意的话，从开头到结尾再演一遍。', prompts: ['请问在哪里取咖啡？谢谢。', '好的，那我们周六见。', '这就是我的想法。大家怎么看？', '沿着这条路直走，对吗？谢谢！'] },
    ],
    transfer: '选一个你觉得压力较小的场合，试着完成一次简短交流。也可以先和朋友排练。'
  },
  contact: {
    name: '轻触发音', intro: '留意双唇的用力，尝试更轻的接触', group: '发声技巧', minutes: 3, art: 3,
    sets: ['八 · 时间', '包 · 出门', '拍 · 照片'],
    steps: [
      { title: '注意双唇', hint: '试着轻轻合上双唇，然后松开说出这个字。无需紧抿双唇，也不用使劲送气。', prompts: ['八', '包', '拍'] },
      { title: '说一个词', hint: '保持自然的音量，留意双唇刚好碰到又分开的感觉。感觉不自在就换回平时的说法。', prompts: ['八点', '包里', '拍照'] },
      { title: '放进短句', hint: '说完整个意思。只在你觉得有帮助的时候轻触一下，没必要检查每个音。', prompts: ['八点出门。', '包里有把伞。', '拍照留个纪念吧。'] },
      { title: '随意聊一聊', hint: '想象在和朋友做计划。说完后留意一下，嘴唇和下巴感觉怎么样？', prompts: ['八点见，我们一起吃早饭吧。', '包里还有水，你要喝点吗？', '拍张照片吧，今天的光线真好。'] },
    ],
    transfer: '日常交谈时，如果感觉双唇紧绷，可以试着减轻一点力气。'
  },
  story: {
    name: '自由讲述', intro: '围绕熟悉的话题，用自己的话讲一件事', group: '朗读表达', minutes: 4, art: 4,
    sets: ['一顿美食', '喜欢的地方', '最近的爱好'],
    steps: [
      { title: '先说一个关键词', hint: '选一个想聊的答案，一个词就好。也可以借用今天的朗读故事，想象自己在场。', prompts: ['最近吃到什么好吃的？', '你最喜欢去哪里？', '最近喜欢做什么？'], question: true },
      { title: '说说细节', hint: '挑一个细节，用自己的话说一两句。你可以停下来想想。', prompts: ['它尝起来是什么味道？', '在那里，你能看到什么？', '你是怎么开始的？'], question: true },
      { title: '分享一段回忆', hint: '想象朋友在听你的故事。可以讲自己的经历，也可以虚构一段。', prompts: ['你第一次吃到它，是什么时候？', '在那里发生过什么有趣的事？', '哪一次让你觉得很有成就感？'], question: true },
      { title: '把故事串起来', hint: '把刚才的答案连起来说给朋友听。可以重复、停顿，也可以临时改变主意。', prompts: ['向朋友推荐这道美食吧。', '邀请朋友一起去这个地方吧。', '和朋友分享这项爱好的乐趣吧。'], question: true },
    ],
    transfer: '今天如果想和人聊聊，可以把故事里自己最喜欢的一句话分享出去。'
  },
  support: {
    name: '表达需要', intro: '练习告诉对方，怎样倾听会让你更自在', group: '日常沟通', minutes: 2, art: 5,
    sets: ['需要时间', '被打断时', '主动说明'],
    steps: [
      { title: '给自己留点时间', hint: '选一句你愿意说的话。是否提到口吃，完全由你决定。', prompts: ['我想一下。', '我还没说完。', '我说话时有时会口吃。'] },
      { title: '说出需要', hint: '想象面前是一位信任的人，告诉对方怎样做能让你更舒服。', prompts: ['请给我一点时间。', '请先听我把这句话讲完。', '我有时会停顿，等我一下就好。'] },
      { title: '继续表达', hint: '回到原本的话题。可以从下面这句话开始，然后接上自己的内容。', prompts: ['谢谢你等我。我想说的是……', '我接着说刚才的事……', '今天我想和你聊一聊……'] },
    ],
    transfer: '如果你愿意，可以先和一个信任的人说说，你希望对方怎样倾听。'
  },
}
type Exercise = Omit<OriginalExercise, 'sets' | 'steps'> & {
  materials: Material[]
  steps: { title: string; hint: string; question?: boolean }[]
}
export const exercises: Record<string, Exercise> = Object.fromEntries(
  Object.entries(originals).map(([id, original]) => [id, {
    name: original.name, intro: original.intro, group: original.group, minutes: original.minutes, art: original.art,
    steps: original.steps.map(({title,hint,question}) => ({title,hint,question})),
    transfer: original.transfer, materials: materialList(id, original),
  }])
)
export const materialCount = Object.values(exercises).reduce((n, ex) => n + ex.materials.length, 0)
export const defaultPlan = ['onset', 'phrasing', 'dialogue']
export const tips = [
  '说话时可以留一点空白。停顿也是表达的一部分。',
  '卡住时，不必从头再说。等你准备好了，从刚才的地方继续。',
  '试着想一想，今天有什么话是你想说、也说出来了的？',
  '可以告诉熟悉的人：“我需要一点时间，请等我说完。”',
  '今天只想练一句也很好。疲惫的时候，允许自己休息。',
  '交流时，把注意力放在想分享的内容和对方的回应上。',
  '同一句话，每次说出来都可以不同。不必反复练到完全流利。'
]
export const sources = [
  ['美国言语语言听力协会（ASHA）', '轻柔起音、轻触发音、停顿和日常沟通', 'https://www.asha.org/practice-portal/clinical-topics/fluency-disorders/'],
  ['美国国家耳聋和其他沟通障碍研究所（NIDCD）', '口吃概述、分步练习和治疗的局限', 'https://www.nidcd.nih.gov/health/stuttering'],
  ['英国国家医疗服务体系（NHS）', '成人口吃的支持与治疗选择', 'https://www.nhs.uk/conditions/stammering/treatment/'],
  ['美国疾病控制与预防中心（CDC）', '突发说话困难等卒中警示信号', 'https://www.cdc.gov/stroke/signs-symptoms/index.html'],
]
