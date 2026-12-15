import { expect, test, type Page } from '@playwright/test'
import { markPhrases } from '../src/phrasing'
import { cleanReply,followup } from '../src/followup'
import { exercises } from '../src/content'
import { initialChoice,openings,outings } from '../src/path'

const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true})
const click=(p:Page,name:string)=>button(p,name).click()
const enter=async(p:Page,n:number)=>{
  if(n===2){
    await click(p,'开始练习')
    await click(p,'进入对话')
    return
  }
  await click(p,'练习库')
  await p.locator('.extras button').nth(n===4?2:n).click()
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

test('daily practice pairs themes and carries a selected reading into one review and record',async({page})=>{
  await native(page)
  await click(page,'开始练习')
  await expect(button(page,'进入对话')).toBeInViewport()
  await click(page,'选择练习素材')
  await page.getByLabel('搜索素材').fill('地铁站换乘')
  await page.locator('.material-list button').first().click()
  await click(page,'5–6 字')
  const short=await page.locator('.sentence').innerText()
  await click(page,'展开全文')
  expect((await page.locator('.sentence').innerText()).length).toBeGreaterThan(short.length)
  await click(page,'收起全文')
  await expect(page.locator('.sentence')).toHaveText(short)
  await click(page,'录音回听')
  await expect(button(page,'进入对话')).toBeDisabled()
  await page.locator('.recording').click()
  await click(page,'选作对比录音')
  await click(page,'进入对话')
  await expect(page.locator('.theirs')).toContainText('南站')
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
  await click(page,'语音回答')
  await expect(button(page,'回顾练习')).toBeDisabled()
  await page.locator('.recording').click()
  await expect(page.locator('.conversation .primary')).toHaveText('发送')
  await expect(page.getByLabel('我的回答')).toHaveValue('现在在二号线')
  await page.getByLabel('我的回答').fill('我想去南站')
  await click(page,'发送')
  await expect(page.locator('.mine')).toHaveText('我想去南站')
  await click(page,'回顾练习')
  await expect(page.locator('.keep-sample')).toContainText('换乘通道的琴声')
  expect(await page.evaluate(()=>localStorage.getItem('manmanshuo-v1-records'))).toBeNull()
  await expect(button(page,'说清楚了')).toBeHidden()
  await click(page,'多记一点')
  await click(page,'说清楚了')
  await click(page,'更自在')
  await click(page,'保存记录')
  await expect(button(page,'再练一次')).toBeVisible()
  await page.reload()
  await click(page,'查看记录')
  await expect(page.locator('.entry')).toHaveCount(1)
  await expect(page.locator('.entry')).toContainText('换乘通道的琴声 · 地铁站换乘')
  await expect(page.locator('.entry')).toContainText('说清楚了 · 更自在')
  await expect(page.locator('.comparison')).toContainText('1 次说清楚了')
  await page.getByRole('button',{name:/回听录音/}).click()
  await expect.poll(()=>page.locator('audio.kept-clip').first().evaluate((el:HTMLAudioElement)=>el.duration)).toBe(.25)
})

test('optional readings, picture prompts and real-life practice are available separately',async({page})=>{
  await page.goto('/')
  await enter(page,0)
  await expect(button(page,'下一步')).toBeInViewport()
  await expect(button(page,'逐组提示')).toBeHidden()
  await click(page,'练习选项')
  await click(page,'双字')
  await click(page,'暂停')
  await click(page,'继续练习')
  await expect(button(page,'双字')).toHaveAttribute('aria-pressed','true')
  await expect(button(page,'逐组提示')).toHaveCount(0)
  await expect(page.getByLabel('每组停留')).toHaveCount(0)
  await expect(button(page,'换成自己的话')).toHaveCount(0)
  await click(page,'结束本项')
  await click(page,'保存记录')
  await enter(page,1)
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
  await click(page,'保存记录')
  await enter(page,4)
  await click(page,'下一步')
  await expect(button(page,'录音回听')).toBeHidden()
  await click(page,'下一步')
  await expect(button(page,'录音回听')).toBeVisible()
  await click(page,'完成练习')
  await click(page,'保存记录')
  await click(page,'今日练习')
  await expect(button(page,'开始练习')).toBeVisible()
  await click(page,'查看记录')
  await expect(page.locator('.entry')).toHaveCount(3)
  expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(360)
})

async function native(page:Page) {
  await page.addInitScript(()=>{
    let i=0,attempt=0,ear=0
    Object.assign(window,{
      ManmanAudio:{
        listen(id:number,delay:number){
          ear=id
          Object.assign(window,{ear,delay})
          window.manmanAudioEvent?.(id,'listening',0)
          window.manmanInput?.(id,'bluetooth')
        },
        setDelay(id:number,delay:number){if(id===ear)Reflect.set(window,'delay',delay)},
        record(id:number){
          i++
          Reflect.set(window,'takes',i)
          window.manmanAudioEvent?.(id,'recording',0)
          window.manmanInput?.(id,'bluetooth')
        },
        stop(id:number){
          if(id===ear){ear=0;Reflect.set(window,'ear',ear)}
          else window.manmanAudioEvent?.(id,'ready',250)
        },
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
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
  await expect(button(page,'发送')).toHaveCount(0)
  await page.getByLabel('回答分组').selectOption('-1')
  await page.getByLabel('对话身份').selectOption('朋友')
  await click(page,'练习选项')
  await click(page,'语音回答')
  await page.locator('.recording').click()
  expect(await page.evaluate(()=>Reflect.get(window,'ear'))).toBeUndefined()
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
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
  await click(page,'语音回答')
  await page.locator('.recording').click()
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
    await click(page,'保存记录')
    await expect(page.locator('.extras')).toBeVisible()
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

test('live headphones operate independently, including recording alongside them and pausing',async({page})=>{
  await native(page)
  await enter(page,0)
  await click(page,'开启耳返')
  await expect(page.getByRole('status')).toContainText('蓝牙麦克风 · 仅耳返')
  await expect(page.getByLabel('耳返延迟')).toHaveValue('0')
  await page.getByLabel('耳返延迟').selectOption('120')
  expect(await page.evaluate(()=>Reflect.get(window,'delay'))).toBe(120)
  await click(page,'下一步')
  await expect(button(page,'关闭耳返')).toBeVisible()
  await click(page,'关闭耳返')
  expect(await page.evaluate(()=>Reflect.get(window,'takes'))).toBeUndefined()
  await expect(button(page,'播放录音')).toHaveCount(0)
  await click(page,'录音回听')
  await click(page,'开启耳返')
  await expect(page.getByLabel('耳返延迟')).toHaveValue('120')
  await expect(page.locator('.recording')).toBeVisible()
  await click(page,'关闭耳返')
  await expect(page.locator('.recording')).toBeVisible()
  await click(page,'开启耳返')
  await page.locator('.recording').click()
  await expect(button(page,'播放录音')).toBeVisible()
  await expect(button(page,'关闭耳返')).toBeVisible()
  await click(page,'播放录音')
  expect(await page.evaluate(()=>Reflect.get(window,'ear'))).toBe(0)
  await click(page,'停止回听')
  await click(page,'开启耳返')
  await click(page,'暂停')
  expect(await page.evaluate(()=>Reflect.get(window,'ear'))).toBe(0)
  await click(page,'继续练习')
  await expect(button(page,'开启耳返')).toBeVisible()
  await expect(button(page,'播放录音')).toBeVisible()
})

test('route changes, disconnect and failed transcription leave the voice flow recoverable',async({page})=>{
  await native(page)
  await enter(page,2)
  await click(page,'开启耳返')
  await page.evaluate(()=>{
    const id=Reflect.get(window,'ear')
    window.manmanInput?.(id,'phone')
  })
  await expect(page.getByRole('status')).toContainText('手机麦克风')
  await page.evaluate(()=>{
    const id=Reflect.get(window,'ear')
    window.manmanAudioEvent?.(id,'headphones',0)
    window.manmanAudioEvent?.(id,'listening',0)
    window.ManmanAudio!.transcribe=(token:number)=>window.manmanAudioEvent?.(token,'noText',0)
  })
  await expect(button(page,'开启耳返')).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('耳返已关闭')
  await click(page,'语音回答')
  await page.locator('.recording').click()
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
  await expect(button(page,'发送')).toHaveCount(0)
  await expect(button(page,'播放录音')).toBeVisible()
  await page.evaluate(()=>{window.ManmanAudio!.transcribe=(id:number)=>window.manmanTranscript?.(id,'想试一试')})
  await click(page,'重新识别')
  const draft=page.getByLabel('我的回答')
  await expect(draft).toHaveValue('想试一试')
  await draft.fill('')
  await expect(draft).toBeVisible()
  await expect(button(page,'发送')).toBeDisabled()
  await draft.fill('明天再试')
  await click(page,'删除录音')
  await expect(draft).toHaveCount(0)
  await expect(page.locator('.mine')).toHaveCount(0)
})
