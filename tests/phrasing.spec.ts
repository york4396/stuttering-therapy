import { test, expect } from '@playwright/test'
import { exercises } from '../src/content'
import { markedClause } from '../src/materials/phrases'
import { readings, classicReadings, classicalPassages } from '../src/materials/readings'
import { continuations } from '../src/materials/continuations'
import { openings } from '../src/path'
import { markPhrases } from '../src/phrasing'

test('short pauses keep compound words, repeated verbs, measures and time expressions together',()=>{
  const examples = [
    '妹妹 / 拿手机 / 拍了 / 好几次',
    '就从 / 筐底 / 翻出 / 几个 / 熟透的 / 番茄',
    '摆上 / 茶叶蛋 / 和小番茄',
    '快递员 / 来取 / 退货',
    '下周二 / 再看 / 整套 / 设计',
    '拿到 / 照相馆 / 冲洗 / 以后',
    '他隔着 / 雨幕 / 闪了 / 两下 / 车灯',
    '我指了指 / 巷口 / 那把 / 蓝伞',
    '一不小心',
    '我道了声谢',
    '原来 / 我们 / 都想 / 把第一块鱼 / 夹给 / 外公',
    '我们 / 特意 / 挑了个 / 不赶时间的 / 下午 / 再去',
    '最受欢迎的 / 还是 / 那盒 / 五仁',
    '我跑到 / 失物招领处',
    '我在 / 订单 / 下面 / 写了句 / 谢谢',
    '正好 / 去逛 / 车站旁的 / 老街',
    '把车 / 还回去时',
    '店员 / 把刚出炉的 / 糕点 / 切成 / 两半',
    '我坐了趟 / 慢火车',
    '两头的 / 扣子 / 比相机上的孔 / 大了 / 一圈',
    '遛狗的 / 邻居 / 也注意到了 / 变化',
    '才发现 / 两个人 / 想问的是 / 同一件事',
    '买回 / 一小袋 / 刚摘下来的 / 青李子',
    '问我们 / 还记不记得 / 是谁的',
    '怎么 / 连对方 / 方便 / 接电话的 / 时间都 / 记下来了',
    '原来 / 旁边 / 还写着 / “限量” / 两个 / 小字',
  ]
  const text=examples.join('，')+'。'
  expect(markPhrases(text.replaceAll(' / ',''),0)).toBe(text)
  expect(markPhrases('第一张照片就把全家人难住了。',2)).toBe('第一张照片 / 就把全家人难住了。')
  expect(markPhrases('两头的扣子比相机上的孔大了一圈。',2)).toBe('两头的扣子 / 比相机上的孔 / 大了一圈。')
  expect(markPhrases('让我在留言本上写几句话。',2)).toBe('让我在留言本上 / 写几句话。')
  expect(markPhrases('父亲把旧门框上的刻度一笔一笔抄在纸上。',2)).toBe('父亲把旧门框上的刻度 / 一笔一笔抄在纸上。')
  expect(markPhrases('从小丘西行百二十步，隔篁竹。',0,true)).toBe('从小丘 / 西行 / 百二十步，隔篁竹。')
})

test('new sentences can reuse reviewed groups without cutting a longer word',()=>{
  for(const rhythm of [0,2,5]){
    expect(markPhrases('她说“你好”，我笑了。',rhythm)).toContain('“你好”')
  }
  for(const word of ['公交车','照相馆','茶叶蛋','快递员','市民中心']) {
    expect(markPhrases(word+'今天出现了。',0)).toContain(word)
  }
})

test('all reading clauses have unambiguous annotations, including the continuation and legacy lessons',()=>{
  const sources=[
    ...readings.flat().flatMap(p=>p.slice(1,5)),
    ...Object.values(continuations),...classicReadings.flat(),...classicalPassages.map(p=>p[1]),
  ]
  const errors:string[]=[]
  for(const source of sources) {
    for(const marked of source.match(/[\p{L}\p{M}\p{N}“”|]+/gu)??[]) {
      const text=marked.replaceAll('|','')
      if(markedClause(text)!==marked || /(^\||\|$|\|{3})/.test(marked))errors.push(marked)
    }
  }
  expect(errors).toEqual([])
})

test('every reading preserves text and punctuation, with longer groups merged only at short-group boundaries',()=>{
  const errors:string[]=[]
  for(const item of [...exercises.phrasing.materials,...openings]) {
    const classical=item.topic==='古文短读'
    const texts=classical ? item.prompts.slice(0,2) : item.prompts
    if([item.preview,...texts].some(s=>s.includes('|')))errors.push(item.title)
    for(const text of texts) {
      if(markPhrases(text,3)!==text)errors.push(item.title)
      for(const clause of text.match(/[\p{L}\p{M}\p{N}“”]+/gu)??[]) {
        const short=markPhrases(clause,0,classical).split(' / ')
        // Let an attached particle extend a phrase instead of forcing a break
        // before 的/了. Keep the length guidance, including for new articles.
        if(!markedClause(clause) || short.some(g=>!g || g.length>6 || (!classical && g.length<2)))errors.push(clause)
        if(short.slice(1).some(g=>/^(的|了|着|们|[上下里旁外前后]的|地(?:响|望|出|把))/.test(g)))errors.push(clause)
        for(const word of ['受欢迎','赶时间','失物招领','记不记得','下课时间','同一件事']){
          if(clause.includes(word) && !short.some(g=>g.includes(word)))errors.push(clause)
        }
        // With an omitted 一, keep the classifier with the verb (写了句 / 谢谢).
        if(short.some((g,i)=>i>0 && short[i-1].endsWith('了') && /^[句声个趟段张条]/.test(g)))errors.push(clause)
        for(const rhythm of [1,2]){
          const long=markPhrases(clause,rhythm,classical).split(' / ')
          if(long.some(g=>!g || g.length>(rhythm===2?10:7)))errors.push(clause)
          let index=0
          for(const group of long){
            let merged=''
            while(index<short.length && merged.length<group.length)merged+=short[index++]
            if(merged!==group)errors.push(clause)
          }
          if(index!==short.length)errors.push(clause)
        }
      }
      for(const rhythm of [0,1,2]){
        const output=markPhrases(text,rhythm,classical)
        if(output.replaceAll(' / ','')!==text || /[^\p{L}\p{N}”] \/ | \/ [^\p{L}\p{N}“]/u.test(output))errors.push(item.title)
      }
    }
  }
  expect(errors).toEqual([])
})

test('on older phones search and expanded reading use the same reviewed text without a system tokenizer',async({page})=>{
  await page.addInitScript(()=>{Object.defineProperty(Intl,'Segmenter',{value:undefined})})
  await page.setViewportSize({width:360,height:800})
  await page.goto('/')
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click()
  await click('开始练习')
  await click('选择练习素材')
  await page.getByLabel('搜索素材').fill('妹妹拿手机')
  const article=page.locator('.material-list button').first()
  await expect(article).toContainText('妹妹拿手机拍了好几次')
  await article.click()
  await click('展开全文')
  await expect(page.locator('.sentence')).toContainText('妹妹 / 拿手机 / 拍了 / 好几次')
  await expect(page.locator('.read-group').filter({hasText:'拿手机'})).toHaveCount(1)
  await expect(page.locator('.passage')).not.toContainText('|')
  await click('7–8 字')
  await click('选择练习素材')
  await page.getByLabel('搜索素材').fill('限量')
  await article.click()
  await click('展开全文')
  const quote=page.locator('.read-group').filter({hasText:'限量'})
  await expect(quote).toHaveText('“限量”两个小字。')
  expect(await quote.evaluate(el=>el.clientHeight < parseFloat(getComputedStyle(el).lineHeight)*1.5)).toBe(true)
})
