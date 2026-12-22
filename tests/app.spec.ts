import { markPhrases } from '../src/phrasing'
import { punctuateSpeech } from '../src/punctuation'
import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import { exercises, materialCount } from '../src/content'
import { dayIndex, dailyCount, practiceOrder, themes, classics } from '../src/materials'
import { dayKey, weekDays } from '../src/data'

const btn = (page: Page,name: string) => page.getByRole('button',{name,exact:true})
const go = (page: Page,name: string) => btn(page,name).click()
async function home(page: Page){
  await page.goto('/')
  await expect(page.locator('.daily-preview')).toHaveCount(2)
}
async function openLesson(page:Page,lesson:string){
  await go(page,'练习库')
  await page.locator('.library-card').filter({hasText:lesson}).click()
}
test('local date and week across the year boundary',()=>{
  expect(weekDays(new Date(2027,0,3)).map(dayKey)).toEqual(['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03'])
})
test('one daily reading and conversation, one reflection, history, export and deletion',async ({page})=>{
  const errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  await home(page)
  await go(page,'开始练习')
  await expect(page.locator('h1')).toHaveText('分句朗读')
  await expect(page.locator('.session-top')).toHaveText('退出练习')
  await expect(page.locator('.material-details')).not.toContainText(/\d\s*\/\s*\d/)
  const title=await page.locator('.choose-material').innerText()
  await go(page,'下一组')
  await expect(page.locator('.choose-material')).not.toHaveText(title)
  await expect(page.locator('.material-details')).not.toContainText(/\d\s*\/\s*\d/)
  await go(page,'自然读')
  await expect(btn(page,'换成自己的话')).toHaveCount(0)
  await expect(page.locator('.sentence')).not.toBeEmpty()
  await go(page,'进入对话')
  await expect(page.locator('h1')).toHaveText('语音对话')
  await expect(page.locator('.session-top')).toHaveText('退出练习')
  await expect(page.locator('.material-details')).not.toContainText(/\d\s*\/\s*\d/)
  await expect(btn(page,'给点思路')).toHaveCount(0)
  await expect(btn(page,'回顾练习')).toHaveCount(0)
  await expect(page.locator('.reflection')).toHaveCount(0)
  await go(page,'选择练习素材')
  await page.getByLabel('搜索素材').fill('电话预约')
  await page.locator('.material-list button').first().click()
  await expect(page.locator('.theirs')).toContainText('哪天')
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
  await go(page,'输入回答')
  await page.getByLabel('我的回答').fill('想约周日')
  await go(page,'继续聊')
  await expect(page.locator('.mine')).toHaveText('想约周日')
  await go(page,'完成练习')
  await go(page,'比较轻松')
  await page.locator('.reflection textarea').fill('说出了想说的话')
  await go(page,'保存记录')
  await expect(btn(page,'再练一次')).toBeVisible()
  await expect(page.locator('.week-days .checked')).toHaveCount(1)
  await page.reload()
  await go(page,'查看记录')
  await expect(page.locator('.entry')).toHaveCount(1)
  await expect(page.locator('.entry')).toContainText('今日练习')
  await expect(page.locator('.entry').last()).toContainText('说出了想说的话')
  const download = page.waitForEvent('download')
  await go(page,'导出全部')
  const data=readFileSync(await (await download).path(),'utf8')
  expect(data).toContain('电话预约')
  expect(data).toContain('说出了想说的话')
  expect(data).not.toContain('想约周日')
  await go(page,'上一周')
  await expect(page.locator('.entry')).toHaveCount(0)
  await go(page,'下一周')
  await btn(page,'删除这条记录').first().click()
  await go(page,'确认删除')
  await expect(page.locator('.entry')).toHaveCount(0)
  await page.reload()
  await expect(btn(page,'开始练习')).toBeVisible()
  expect(errors).toEqual([])
})
test('old plan does not create a second path and personal settings survive',async({page})=>{
  await home(page)
  await page.evaluate(()=>localStorage.setItem('manmanshuo-v1-prefs',JSON.stringify({plan:['story','contact'],showTimer:true,rhythm:1})))
  await page.reload()
  await expect(btn(page,'调整计划')).toHaveCount(0)
  await expect(btn(page,'选择阶段')).toHaveCount(0)
  await go(page,'设置')
  await expect(page.getByRole('switch',{name:'显示练习计时'})).toHaveCount(0)
  await expect(page.getByLabel('每组长度')).toHaveValue('2')
  await page.getByLabel('每组长度').selectOption('0')
  await page.getByLabel('每组长度').selectOption('2')
  await go(page,'完成')
  await page.reload()
  await go(page,'开始练习')
  await expect(page.locator('h1')).toHaveText('分句朗读')
  await expect(page.locator('.timer')).toHaveCount(0)
  await expect(btn(page,'5–6 字')).toHaveCount(0)
  await expect(btn(page,'7–8 字')).toHaveAttribute('aria-pressed','true')
  await go(page,'进入对话')
  await go(page,'退出练习')
  await go(page,'放弃并退出')
  await expect(btn(page,'开始练习')).toBeVisible()
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('manmanshuo-v1-prefs')!).plan)).toEqual(['story','contact'])
  expect(await page.evaluate(()=>localStorage.getItem('manmanshuo-v1-records'))).toBeNull()
})
test('microphone denial is optional, does not block exercise', async ({page,context})=>{
  await context.grantPermissions([])
  await home(page)
  await openLesson(page,'分句朗读')
  await go(page,'录音回听')
  await expect(page.locator('.audio-tools p')).toContainText('未能使用麦克风')
  await go(page,'下一步')
  await expect(page.locator('.instruction')).toContainText('接着读下去')
})
test('record and play an actual synthetic audio clip, stop track, delete, leave',async({page,context})=>{
  await context.grantPermissions(['microphone'])
  const external:string[]=[]
  page.on('request',req=>{ if(req.url().startsWith('http')&&!req.url().startsWith('http://127.0.0.1:4181/')) external.push(req.url()) })
  await page.addInitScript(()=>{
    const start = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia=async args=>{
      const stream=await start(args)
      Object.assign(window,{testStream:stream})
      return stream
    }
  })
  await home(page)
  await openLesson(page,'分句朗读')
  const active=()=>page.evaluate(()=>Reflect.get(window,'testStream').active)
  await go(page,'录音回听')
  await expect.poll(() => page.locator('.recording').textContent()).toMatch(/00:0[1-9]/)
  expect(await active()).toBe(true)
  await page.locator('.recording').click()
  await expect(page.locator('audio')).toHaveAttribute('src',/^blob:/)
  expect(await active()).toBe(false)
  await go(page,'播放录音')
  await expect.poll(()=>page.locator('audio').evaluate((a: HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(0)
  const first = await page.locator('audio').getAttribute('src')
  await go(page,'下一步')
  await expect(page.locator('audio')).toHaveCount(0)
  await go(page,'录音回听')
  await expect(page.locator('.recording')).toBeVisible()
  await page.waitForTimeout(300)
  await page.locator('.recording').click()
  await expect(btn(page,'重录')).toBeVisible()
  expect(await page.locator('audio').getAttribute('src')).not.toBe(first)
  await go(page,'上一步')
  await expect(page.locator('audio')).toHaveAttribute('src',first!)
  await go(page,'删除录音')
  await expect(page.locator('audio')).toHaveCount(0)
  await go(page,'录音回听')
  await expect(page.locator('.recording')).toBeVisible()
  await go(page,'退出练习')
  await expect.poll(active).toBe(false)
  await go(page,'放弃并退出')
  await go(page,'今日练习')
  await go(page,'开始练习')
  await expect(page.locator('audio')).toHaveCount(0)
  expect(external).toEqual([])
})
test('offline App shell after closing tab',async({page,context})=>{
  await home(page)
  await page.evaluate(async()=>{await navigator.serviceWorker.ready})
  const offline=await context.newPage()
  await page.close()
  await context.setOffline(true)
  await home(offline)
  await go(offline,'开始练习')
  await expect(offline.locator('.slash').first()).toBeVisible()
  await go(offline,'选择练习素材')
  await offline.getByLabel('搜索素材').fill('地铁站换乘')
  await offline.locator('.material-list button').first().click()
  await expect(offline.locator('.choose-material')).toHaveText('换乘通道的琴声')
})
test('portable file loads offline in Chrome and retains records', async({page, context})=>{
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('慢慢说.html')).href)
  await expect(page.locator('.logo')).toBeVisible()
  expect(await page.locator('.hero').evaluate(el=>getComputedStyle(el).backgroundImage.startsWith('url("data:image/png'))).toBe(true)
  await go(page,'开始练习')
  await go(page,'进入对话')
  await go(page,'完成练习')
  await go(page,'保存记录')
  await page.reload()
  await expect(btn(page,'再练一次')).toBeVisible()
})
test('mobile library, guide, all materials and exit flow',async({page})=>{
  await page.setViewportSize({width:360,height:760})
  await home(page)
  await go(page,'练习指南')
  await expect(page.locator('.source')).toHaveCount(4)
  await page.keyboard.press('Escape')
  await go(page,'练习库')
  await go(page,'日常沟通')
  await expect(page.locator('.library-card')).toHaveCount(2)
  await go(page,'全部')
  for (const ex of Object.values(exercises)) {
    await page.locator('.library-card').filter({hasText:ex.name}).click()
    await expect(page.locator('h1')).toHaveText(ex.name)
    for (const i of [0, dailyCount-1, ex.materials.length-1]) {
      const target = ex.materials[i]
      await go(page,'选择练习素材')
      await page.getByLabel('筛选主题').selectOption({label:target.topic})
      await page.locator('.material-list').getByText(target.title,{exact:true}).click()
      if(ex.name==='情景对话') await expect(page.locator('.theirs')).toHaveText(target.prompts[1])
      else if(ex.name==='分句朗读') expect((await page.locator('.sentence').innerText()).replaceAll(' / ','')).toBe(target.prompts[0])
      else await expect(page.locator('.sentence')).toHaveText(target.prompts[0])
    }
    await go(page,'退出练习')
    await go(page,'放弃并退出')
  }
  await go(page,'今日练习')
  for (const width of [320,375,390,430,680,701,825,980,1280,1440]){
    await page.setViewportSize({width,height:810})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }
})
test('background time is excluded from history, local midnight resets plan but keeps history', async({page})=>{
  await page.clock.install({ time: new Date('2026-12-13T23:58:00+08:00') })
  await home(page)
  await page.clock.pauseAt(new Date('2026-12-13T23:59:00+08:00'))
  await go(page,'开始练习')
  await page.clock.runFor(5000)
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
  await page.clock.runFor(20000)
  await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
  await page.clock.runFor(5000)
  await go(page,'进入对话')
  await go(page,'完成练习')
  await page.clock.runFor(1000)
  await go(page,'保存记录')
  await expect(btn(page,'再练一次')).toBeVisible()
  await page.clock.runFor(60000)
  await expect(page.locator('.today')).toContainText('12月14日')
  await expect(btn(page,'开始练习')).toBeVisible()
  await go(page,'查看记录')
  await go(page,'上一周')
  await expect(page.locator('.entry')).toContainText('10 秒')
})
test('blocked storage warns and still allows immediate export',async ({page})=>{
  await page.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{get(){throw new Error('blocked')}})
  })
  await home(page)
  await expect(page.getByRole('alert')).toContainText('记录可能无法保留')
  await go(page,'开始练习')
  await go(page,'进入对话')
  await go(page,'完成练习')
  await go(page,'保存记录')
  await go(page,'查看记录')
  await expect(page.locator('.entry')).toHaveCount(1)
  await expect(btn(page,'导出全部')).toBeEnabled()
})
test('three reading lengths change passages, keep words and preserve the current step', async({page})=>{
  await home(page)
  await openLesson(page,'分句朗读')
  await expect(btn(page,'听例句')).toHaveCount(0)
  await expect(page.locator('.rhythm-options button')).toHaveText(['2–3 字','7–8 字','自然读'])
  const plain = async()=> (await page.locator('.sentence').textContent())!.replaceAll(' / ','')
  for (const name of ['2–3 字','7–8 字','自然读']) {
    await expect(btn(page,name)).toHaveAttribute('aria-pressed','true')
    if (name!=='自然读') await go(page,'下一步')
  }
  const texts = new Set([await plain()])
  for (const name of ['2–3 字','自然读','7–8 字']) {
    const before = await page.locator('.choose-material').textContent()
    await go(page,name)
    await expect(page.locator('.choose-material')).not.toHaveText(before!)
    await expect(page.locator('.instruction')).toContainText('3 / 3')
    const passage = await plain()
    expect(texts.has(passage)).toBe(false)
    texts.add(passage)
    await go(page,name)
    expect(await plain()).toBe(passage)
  }
  await page.reload()
  await expect(btn(page,'7–8 字')).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('.instruction')).toContainText('3 / 3')
  await go(page,'退出练习')
  await go(page,'放弃并退出')
  await go(page,'今日练习')
  await go(page,'开始练习')
  await expect(btn(page,'7–8 字')).toHaveAttribute('aria-pressed','true')
  expect(markPhrases('公交车今天来了。',0)).toContain('公交车')
})
test('583 coherent sets, including 108 distinct recommendations in each lesson',()=>{
  expect(materialCount).toBe(583)
  expect(dailyCount).toBe(108)
  const start = new Date(2026,11,14)
  const cycle = Array.from({length:dailyCount},(_,d)=>dayIndex(new Date(2026,11,14+d)))
  expect(new Set(cycle).size).toBe(108)
  for(const offset of [-dailyCount,0,dailyCount]) {
    const sequence=Array.from({length:dailyCount},(_,d)=>dayIndex(new Date(2026,11,14+d+offset)))
    expect(new Set(sequence).size).toBe(dailyCount)
    expect(sequence.every((v,i)=>!i||v%themes.length!==sequence[i-1]%themes.length)).toBeTruthy()
    if(offset)expect(sequence).not.toEqual(cycle)
  }
  for(const size of [dailyCount,exercises.phrasing.materials.length,exercises.dialogue.materials.length]) {
    const order=practiceOrder(start,size)
    expect(order[0]).toBe(dayIndex(start))
    expect(order).toEqual(practiceOrder(new Date(2026,11,14,23,59),size))
    expect([...order].sort((a,b)=>a-b)).toEqual(Array.from({length:size},(_,i)=>i))
    expect(order.slice(1)).not.toEqual(practiceOrder(new Date(2026,11,15),size).slice(1))
  }
  for (const [id,ex] of Object.entries(exercises)) {
    const items = ex.materials
    expect(items.filter(m=>m.topic===classics)).toHaveLength(id==='dialogue'?4:3)
    expect(new Set(items.map(m=>m.title)).size).toBe(items.length)
    expect(new Set(items.map(m=>m.prompts.join('/'))).size).toBe(items.length)
    for(const topic of themes) expect(items.filter(m=>m.topic===topic)).toHaveLength(id==='dialogue'?15:12)
    for(const m of items) {
      expect(m.prompts).toHaveLength(ex.steps.length)
      expect([m.title,m.scene,m.topic,m.preview,...m.prompts].every(line=>line.trim().length>0)).toBe(true)
      if(m.topic===classics) continue
      if(id==='contact') {
        expect(m.prompts[0]).toBe(m.title[0])
        expect(m.prompts.slice(1).every(s=>s.startsWith(m.title))).toBe(true)
      }
      if(id==='phrasing') {
        expect(m.prompts[2].length).toBeGreaterThan(100)
        expect(m.prompts[2]).not.toContain('undefined')
        const lengths = [0,1,2].map(r=>markPhrases(m.prompts[2],r).split(' / ').length)
        expect(lengths[0]).toBeGreaterThan(lengths[1])
        expect(lengths[1]).toBeGreaterThanOrEqual(lengths[2])
        expect(m.prompts[2]).not.toContain('/')
      }
    }
  }
  for (const d of cycle) {
    const scenes=Object.values(exercises).map(ex=>ex.materials[d].scene)
    expect(new Set(scenes).size).toBe(1)
    expect(exercises.support.materials[d].prompts[2]).toBe(exercises.dialogue.materials[d].prompts[2])
  }
})
test('daily theme changes at local midnight even without a saved record', async({page})=>{
  await page.clock.install({time:new Date('2026-12-14T23:59:30+08:00')})
  await home(page)
  const [first,second]=practiceOrder(new Date(2026,11,14),dailyCount)
  const tomorrow=dayIndex(new Date(2026,11,15))
  const reading=(index:number)=>exercises.phrasing.materials[index].title
  await expect(page.locator('.today-plan')).toContainText(exercises.dialogue.materials[first].title)
  await go(page,'开始练习')
  await expect(page.locator('.choose-material')).toHaveText(reading(first))
  await expect(page.locator('.passage').getByRole('button',{name:'展开全文'})).toBeVisible()
  await expect(page.locator('.practice-bottom')).not.toContainText('展开全文')
  await go(page,'展开全文')
  await go(page,'下一组')
  await expect(btn(page,'展开全文')).toBeVisible()
  await expect(page.locator('.choose-material')).toHaveText(reading(second))
  await go(page,'退出练习')
  await go(page,'放弃并退出')
  await go(page,'开始练习')
  await expect(page.locator('.choose-material')).toHaveText(reading(first))
  await page.clock.runFor(43000)
  await expect(page.locator('.choose-material')).toHaveText(reading(first))
  await go(page,'退出练习')
  await go(page,'放弃并退出')
  await expect(page.locator('.today-plan')).toContainText(exercises.dialogue.materials[tomorrow].title)
  await go(page,'开始练习')
  await expect(page.locator('.choose-material')).toHaveText(reading(tomorrow))
})
test('mobile keyword and topic filters, selecting a scenario, supported response and legacy history', async({page})=>{
  await page.setViewportSize({width:350,height:700})
  await page.goto('/')
  await page.evaluate(()=>localStorage.setItem('manmanshuo-v1-records',JSON.stringify([{
    id:'legacy',date:'2026-09-01',at:1788220800000,lesson:'dialogue',set:'电话预约',feeling:'还好',note:'以前的笔记',seconds:46,
  }])))
  await page.reload()
  await go(page,'练习库')
  await go(page,'查找素材')
  await expect(page.getByRole('status')).toHaveText('共 583 组')
  await page.getByLabel('筛选主题').selectOption('快递购物')
  await expect(page.getByRole('status')).toHaveText('共 63 组')
  await page.getByLabel('筛选练习').selectOption('support')
  await expect(page.getByRole('status')).toHaveText('共 12 组')
  await page.getByLabel('搜索素材').fill('找不到的主题')
  await go(page,'清除筛选')
  await page.getByLabel('搜索素材').fill('表达需要 快递驿站')
  await expect(page.getByRole('status')).toHaveText('共 1 组')
  await expect(page.locator('dialog')).toBeVisible()
  expect(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth)).toBeTruthy()
  await page.locator('.material-list button').click()
  await expect(page.locator('.question-label')).toHaveText('对方说')
  await expect(page.locator('.context-line')).toContainText('三杠一八')
  await go(page,'下一步')
  await expect(page.locator('.sentence')).toContainText('分开报')
  await go(page,'下一步')
  await expect(page.locator('.sentence')).toContainText('三杠一八')
  await go(page,'完成练习')
  await go(page,'保存记录')
  await go(page,'练习记录')
  await go(page,'全部记录')
  await expect(page.locator('.entry')).toHaveCount(2)
  await expect(page.locator('.entry').first()).toContainText('快递驿站取件')
  await expect(page.locator('.entry').last()).toContainText('以前的笔记')
})
test('offline single file supports full text search, exact matched phrase and phone layout', async({page,context})=>{
  await page.setViewportSize({width:320,height:685})
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('慢慢说.html')).href)
  await go(page,'练习库')
  await go(page,'查找素材')
  await page.getByLabel('搜索素材').fill('工作沟通 面试')
  await expect(page.getByRole('status')).toHaveText('共 5 组')
  await page.getByLabel('筛选练习').selectOption('dialogue')
  await page.getByLabel('搜索素材').fill('取件码')
  await expect(page.locator('.sample').first()).toContainText('取件码')
  await page.locator('.material-list button').first().click()
  await expect(page.locator('.theirs')).toHaveText('取件码是多少？')
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
})
test('old plans with a retired lesson keep history and a usable practice plan',async({page})=>{
  await page.goto('/')
  await page.evaluate(()=>{
    localStorage.setItem('manmanshuo-v1-prefs',JSON.stringify({plan:['onset'],speed:.75,showTimer:false}))
    localStorage.setItem('manmanshuo-v1-records',JSON.stringify([{
      id:'old',date:'2026-10-04',at:1791057600000,seconds:25,lesson:'onset',set:'旧素材',feeling:'还好',note:'原笔记',
    }]))
  })
  await page.reload()
  await expect(page.locator('.daily-preview')).toHaveCount(2)
  await go(page,'练习记录')
  await go(page,'全部记录')
  await expect(page.locator('.entry')).toContainText('轻柔起音')
  await expect(page.locator('.entry')).toContainText('原笔记')
  await go(page,'今日练习')
  await go(page,'开始练习')
  await expect(page.locator('.timer')).toHaveCount(0)
})

test('online conversation sends on one tap and drops stale replies after changing scenes',async({page})=>{
  await page.addInitScript(()=>{
    let configured=false
    Object.assign(window,{
      ManmanChat:{
        status(){return configured ? 'ready':'missing'},
        configure(){
          configured=true
          window.dispatchEvent(new Event('manman-key-changed'))
        },
        reply(token:number,scene:string,history:string,answer:string){
          Object.assign(window,{replyRequest:{token,scene,history,answer}})
        },
        cancel(){},
      },
      ManmanAudio:{
        record(token:number){window.manmanAudioEvent?.(token,'recording',0)},
        stop(token:number){window.manmanAudioEvent?.(token,'ready',1300)},
        transcribe(token:number){window.manmanTranscript?.(token,'我想加个鸡蛋')},
        replay(token:number){window.manmanAudioEvent?.(token,'ended',0)},
        clear(){},silence(){},forget(){},settings(){},
      },
    })
  })
  await home(page)
  await openLesson(page,'情景对话')
  await expect(page.getByText('下载模型')).toHaveCount(0)
  await go(page,'配置在线 AI')
  await expect(page.locator('.conversation-heading')).toContainText('DeepSeek')
  await go(page,'语音回答')
  expect(await page.evaluate(()=>Reflect.has(window,'replyRequest'))).toBe(false)
  await go(page,'发送')
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
  await expect(page.locator('.mine')).toHaveText('我想加个鸡蛋。')
  const request=()=>page.evaluate(()=>Reflect.get(window,'replyRequest'))
  const first=await request()
  expect(first.answer).toBe('我想加个鸡蛋。')
  await page.evaluate(id=>window.manmanChatEvent?.(id,'reply','两个鸡蛋，要葱吗？'),first.token)
  await expect(page.locator('.theirs').last()).toHaveText('两个鸡蛋，要葱吗？')
  await expect(btn(page,'语音回答')).toBeVisible()
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
  await go(page,'语音回答')
  await page.evaluate(()=>{window.ManmanAudio!.transcribe=(id:number)=>window.manmanTranscript?.(id,'不要葱')})
  await go(page,'发送')
  const second=await request()
  expect(second.history).toContain('两个鸡蛋，要葱吗？')
  expect(second.answer).toBe('不要葱。')
  await go(page,'下一组')
  await page.evaluate(id=>window.manmanChatEvent?.(id,'reply','过期回复'),second.token)
  await expect(page.locator('.chat-log')).not.toContainText('过期回复')
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
  await expect(page.locator('.mine')).toHaveCount(0)
})

test('fallback speech punctuation adds light Chinese phrasing without changing the words',()=>{
  for(const [raw,expected] of [
    ['你好我想要一套煎饼','你好，我想要一套煎饼。'],
    ['我想咨询一下明天下午三点还有号吗','我想咨询一下，明天下午三点还有号吗？'],
    ['可以帮我查一下订单吗','可以帮我查一下订单吗？'],
    ['我想预约九点的门诊','我想预约九点的门诊。'],
    ['请问去南站怎么走','请问，去南站怎么走？'],
    ['你好请问今天营业吗','你好，请问今天营业吗？'],
    ['你好'+'我'.repeat(297),'你好'+'我'.repeat(297)],
    ['我先坐地铁然后再换公交','我先坐地铁，然后再换公交。'],
    ['我刚才说我的猫叫什么名字','我刚才说我的猫叫什么名字？'],
    ['我们一共几个人','我们一共几个人？'],
    ['我我想去南站','我我想去南站。'],
    ['取件码是123456谢谢','取件码是123456，谢谢。'],
    ['明天下午三点可以吗谢谢','明天下午三点可以吗？谢谢。'],
    ['晚上7:30见','晚上7:30见。'],
    ['我还不知道几点到','我还不知道几点到。'],
    ['我想喝一杯3.5元的豆浆','我想喝一杯3.5元的豆浆。'],
    ['你好像很忙','你好像很忙。'],
    ['非常谢谢你','非常谢谢你。'],
    ['我去南站，您呢？','我去南站，您呢？'],
    ['   ',''],['123456','123456'],
  ]) {
    expect(punctuateSpeech(raw)).toBe(expected)
    expect(punctuateSpeech(expected)).toBe(expected)
  }
})
