import { expect, test, type Page } from '@playwright/test'
import { markPhrases } from '../src/phrasing'
import { cleanReply,followup } from '../src/followup'
import { exercises } from '../src/content'
import { initialChoice,openings,outings } from '../src/path'

const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true})
const click=(p:Page,name:string)=>button(p,name).click()
const enter=async(p:Page,n:number)=>{
  await click(p,'选择阶段')
  await p.locator('dialog .path-start').nth(n).click()
}
test.use({viewport:{width:360,height:800}})

test('short words and couplets have different boundaries and the dialogue has a safe fallback',()=>{
  const text=markPhrases('去南站，我现在在二号线。',5)
  expect(text).toContain('南站')
  expect(text).toContain('二号线')
  expect(text.replaceAll(' / ','')).toBe('去南站，我现在在二号线。')
  expect(markPhrases('山不在高，有仙则名。',5,true)).toBe('山不 / 在高，有仙 / 则名。')
  const lines=[{mine:false,text:'怎么去？'}]
  const scene=exercises.dialogue.materials[0]
  const {question}=followup(scene,lines,'周六坐高铁去')
  expect(question).toContain('到站')
  expect(followup(scene,lines,'周六坐高铁去',1).question).not.toEqual(question)
  expect(followup(scene,lines,'可以明天来吗').target).toBe('回答')
  expect(cleanReply('好的。第二句话。',lines,'可以明天来吗')).toBe('好的。')
  expect(cleanReply('怎么去？',lines,'高铁')).toBe('')
  expect(cleanReply('问句：你想吃什么？还有呢？',lines,'我饿了')).toBe('你想吃什么？')
  expect(cleanReply('请提供验证码？',lines,'谢谢')).toBe('')
  expect(openings).toHaveLength(12)
  expect(new Set(outings.map(m=>m.title)).size).toBe(28)
  for(let day=0;day<90;day++)expect(exercises.dialogue.materials[initialChoice(3,day)]).toBeDefined()
})

test('path on a phone stays compact, remembers stages and keeps the daily plan independent',async({page})=>{
  await page.goto('/')
  await page.locator('.path-home .path-start').click()
  await expect(button(page,'下一步')).toBeInViewport()
  await expect(button(page,'逐组提示')).toBeHidden()
  await click(page,'练习选项')
  await click(page,'双字')
  await page.getByLabel('每组停留').selectOption('5000')
  await click(page,'逐组提示')
  await expect(page.locator('.pace-live')).toBeVisible()
  await click(page,'暂停')
  await click(page,'继续练习')
  await expect(page.locator('.pace-live')).toBeHidden()
  await click(page,'结束本项')
  await expect(button(page,'说清楚了')).toBeHidden()
  await click(page,'多记一点')
  await click(page,'说清楚了')
  await click(page,'更自在')
  await click(page,'保存并继续')
  await expect(page.locator('.scene-art')).toBeVisible()
  await page.getByLabel('选择练习素材').selectOption('0')
  await click(page,'下一步')
  await expect(page.locator('.sentence')).toContainText('豆浆')
  await click(page,'下一步')
  const first=await page.locator('.sentence').innerText()
  await page.getByRole('button',{name:/换个问题/}).click()
  await expect(page.locator('.sentence')).not.toHaveText(first)
  await expect(page.locator('.instruction')).toContainText('聊个话题')
  await click(page,'结束本项')
  await click(page,'保存并继续')
  await expect(page.locator('.draft-cue')).toBeVisible()
  await page.getByLabel('我的回答').fill('刚下高铁')
  await click(page,'继续聊')
  await click(page,'结束本项')
  await click(page,'保存并继续')
  await expect(page.locator('h1')).toHaveText('自然表达')
  await expect(page.locator('.draft-cue')).toBeHidden()
  await expect(page.locator('.mine')).toHaveCount(0)
  await click(page,'结束本项')
  await click(page,'保存并继续')
  await click(page,'下一步')
  await expect(button(page,'录音回听')).toBeHidden()
  await click(page,'下一步')
  await expect(button(page,'录音回听')).toBeVisible()
  await click(page,'完成练习')
  await click(page,'保存并继续')
  await expect(page.locator('.entry')).toHaveCount(5)
  await expect(page.locator('.entry').last()).toContainText('说清楚了 · 更自在')
  await expect(page.locator('.comparison')).toContainText('1 次说清楚了')
  await page.reload()
  await expect(page.locator('.path-home')).toContainText('生活实践')
  await expect(page.locator('.count')).toHaveText('0 / 2')
  await enter(page,5)
  await expect(page.locator('.entry')).toHaveCount(5)
  expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(360)
})

async function native(page:Page) {
  await page.addInitScript(()=>{
    let i=0,attempt=0
    Object.assign(window,{
      ManmanAudio:{
        monitor(_token:number,delay:number){Reflect.set(window,'delay',delay)},
        record(id:number){i++;window.manmanAudioEvent?.(id,'recording',0)},
        stop(id:number){window.manmanAudioEvent?.(id,'ready',250)},
        transcribe(id:number){window.manmanTranscript?.(id,i===1?'我想去南站':'现在在二号线')},
        sampleRate(){return 16000},
        sampleChunk(_slot:number,offset:number){return offset?'':btoa(String.fromCharCode(0).repeat(8000))},
        forget(){},clear(){},silence(){},replay(){},settings(){},
      },
      ManmanChat:{
        status(){return 'ready'},
        reply(id:number,scene:string){
          Reflect.set(window,'scene',scene)
          window.manmanChatEvent?.(id,'reply',['你要几点到？','在哪一站上车？','好，明天见！'][attempt++]||'')
        },
        leave(){},cancel(){},
      },
    })
  })
  await page.goto('/')
}
test('tap to add another utterance, verify before sending, regenerate in place and ask a question',async({page})=>{
  await native(page)
  await enter(page,2)
  await expect(page.getByLabel('耳返延迟')).toBeHidden()
  await click(page,'练习选项')
  await page.getByLabel('耳返延迟').selectOption('120')
  await page.getByLabel('对话身份').selectOption('朋友')
  await click(page,'练习选项')
  await click(page,'语音回答')
  await page.locator('.recording').click()
  expect(await page.evaluate(()=>Reflect.get(window,'delay'))).toBe(120)
  await click(page,'接着说')
  await page.locator('.recording').click()
  await click(page,'重新识别')
  await expect(page.getByLabel('我的回答')).toHaveValue('我想去南站现在在二号线')
  await expect(page.locator('.mine')).toHaveCount(0)
  await expect(page.locator('.draft-cue')).toContainText('二号线')
  await click(page,'发送')
  await expect(page.locator('.conversation')).toContainText('2–3 字一组')
  await click(page,'换个问法')
  await expect(page.locator('.mine')).toHaveCount(1)
  await expect(page.locator('.theirs').last()).toHaveText('在哪一站上车？')
  await page.getByLabel('我的回答').fill('能不能改到明天？')
  await click(page,'发送')
  expect(await page.evaluate(()=>Reflect.get(window,'scene'))).toContain('朋友|回答')
  await expect(page.locator('.theirs').last()).toHaveText('好，明天见！')
  expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(360)
})

test('retained recordings are opt-in, playable in pairs and deleted with history',async({page})=>{
  await native(page)
  for(const keep of [false,true,true]){
    await enter(page,0)
    await click(page,'录音回听')
    await page.locator('.recording').click()
    await click(page,'选作对比录音')
    if(!keep)await click(page,'删除录音')
    await click(page,'结束本项')
    await expect(page.locator('.keep-sample')).toHaveCount(keep?1:0)
    await click(page,'保存并退出')
    await expect(button(page,'选择阶段')).toBeVisible()
  }
  await page.reload()
  await click(page,'练习记录')
  const count=()=>page.evaluate(()=>new Promise(resolve=>{
    const open=indexedDB.open('manmanshuo-samples')
    open.onsuccess=()=>{
      const req=open.result.transaction('clips').objectStore('clips').count()
      req.onsuccess=()=>resolve(req.result)
      open.result.close()
    }
  }))
  await expect(page.locator('audio.kept-clip')).toHaveCount(2)
  expect(await count()).toBe(2)
  await expect.poll(()=>page.locator('audio.kept-clip').first().evaluate((el:HTMLAudioElement)=>el.duration)).toBe(.25)
  await button(page,'删除这条记录').first().click()
  await click(page,'确认删除')
  await expect.poll(count).toBe(1)
  await expect(page.locator('.compare-pair')).toHaveCount(0)
  await click(page,'设置')
  await click(page,'清空练习记录')
  await click(page,'确认清空')
  await expect.poll(count).toBe(0)
  await expect(page.locator('.entry')).toHaveCount(0)
})
