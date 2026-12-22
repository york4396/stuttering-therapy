import { expect, test, type Page } from '@playwright/test'
import { markPhrases } from '../src/phrasing'
import { cleanReply,followup } from '../src/followup'
import { modelHistory } from '../src/chatContext'
import { exercises } from '../src/content'
import { dailyCount } from '../src/materials'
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

test('the model receives complete exchanges within a bounded window and can quote earlier answers',()=>{
  const opening={mine:false,text:'你打算去哪儿？'}
  const turns=Array.from({length:110},(_,i)=>[
    {mine:true,text:'地点'+i,online:true},{mine:false,text:'追问'+i+'？',guided:false}
  ]).flat()
  const context=modelHistory([opening,...turns.slice(0,50)])
  expect(context).toHaveLength(51)
  expect(context[0]).toEqual(opening)
  expect(context[1].text).toBe('地点0')
  expect(context.slice(-4).map(l=>l.text)).toEqual(['地点23','追问23？','地点24','追问24？'])
  expect(context.every((line,i)=>line.mine===(i%2===1)&&!('guided' in line)&&!('online' in line))).toBe(true)
  const long=modelHistory([opening,...turns])
  expect(long).toHaveLength(201)
  expect(long[1].text).toBe('地点10')
  expect(long.at(-1)?.text).toBe('追问109？')
  expect(modelHistory([opening,
    {mine:true,text:'升级前的私密内容'},{mine:false,text:'早期回答'},
    {mine:true,text:'离线练习',online:false},{mine:false,text:'预设'},
    {mine:true,text:'中断的提问',online:true},{mine:false,text:'引导',guided:true},
    ...turns.slice(0,2),
  ])).toEqual([opening,{mine:true,text:'地点0'},{mine:false,text:'追问0？'}])
  const lines=[opening,{mine:true,text:'苏州。'},{mine:false,text:'和谁一起去？'}]
  expect(cleanReply('苏州。',lines,'我刚说要去哪儿？')).toBe('苏州。')
  expect(cleanReply('那就周日一起去苏州吧。',lines,'改成周日。')).toBe('那就周日一起去苏州吧。')
  expect(cleanReply('和谁一起去？',lines,'姐姐。')).toBe('')
})

test('a conversational reply keeps a natural lead or goodbye without stacking questions',()=>{
  const lines=[{mine:false,text:'要去哪儿玩？'}]
  expect(cleanReply('我想去河边走走。你觉得呢？',lines,'还没想好。')).toBe('我想去河边走走。你觉得呢？')
  expect(cleanReply('我也没想好。要去哪儿玩？',lines,'随便。')).toBe('我也没想好。')
  expect(cleanReply('要去哪儿玩？我想去河边走走。',lines,'随便。')).toBe('我想去河边走走。')
  expect(cleanReply('想去哪？那就去河边吧。',[{mine:false,text:'想去哪？我有空。'}],'随便。')).toBe('那就去河边吧。')
  expect(cleanReply('再见！',lines,'再见。')).toBe('再见！')
  expect(cleanReply('真的？请提供验证码。',lines,'好。')).toBe('')
})

test('voice context survives returning to reading, excludes replaced replies and resets on restart or scene change',async({page})=>{
  await native(page)
  await enter(page,2)
  await page.evaluate(()=>{
    window.ManmanChat!.reply=(id,scene,json,answer,alternative)=>{
      Reflect.set(window,'call',{id,scene,history:JSON.parse(json),answer,alternative})
    }
  })
  const getCall=()=>page.evaluate(()=>Reflect.get(window,'call'))
  const speak=async(text:string)=>{
    await page.evaluate(s=>{window.ManmanAudio!.transcribe=id=>window.manmanTranscript?.(id,s)},text)
    await click(page,'语音回答')
    await click(page,'发送')
    return getCall()
  }
  const reply=async(text:string)=>{
    const {id}=await getCall()
    await page.evaluate(({id,text})=>window.manmanChatEvent?.(id,'reply',text),{id,text})
    await expect(page.locator('.theirs').last()).toHaveText(text)
  }
  const opening=await page.locator('.theirs').innerText()
  const turns=[
    ['我和小刘要去杭州。','准备哪天去？'],['周三。','打算怎么去？'],
    ['坐高铁。','什么时候回来？'],['周日。','住在哪儿？'],['西湖边。','真的？我也喜欢傍晚沿着湖边走。'],
  ]
  for(const [said,response] of turns){
    const call=await speak(said)
    expect(call.scene).toContain('你是')
    await reply(response)
  }
  await click(page,'返回朗读')
  await click(page,'进入对话')
  const call=await speak('你还记得我跟谁一起去吗？')
  expect(call.history).toEqual([opening,...turns.flat()].map((text,i)=>({mine:i%2===1,text})))
  expect(call.alternative).toBe(false)
  await reply('你和小刘一起去。')
  await click(page,'换个回答')
  const retry=await getCall()
  expect(retry.history).toEqual(call.history)
  expect(retry.answer).toBe(call.answer)
  expect(retry.scene).toEqual(call.scene)
  expect(retry.alternative).toBe(true)
  await reply('同行的是小刘。')
  const next=await speak('是的。')
  expect(next.history.slice(-2)).toEqual([{mine:true,text:call.answer},{mine:false,text:'同行的是小刘。'}])
  await reply('祝你们玩得开心！')
  await click(page,'重新开始')
  expect((await speak('再来一次。')).history).toEqual([{mine:false,text:opening}])
  await reply('想聊什么？')
  await click(page,'下一组')
  const newOpening=await page.locator('.theirs').innerText()
  expect(newOpening).not.toBe(opening)
  expect((await speak('你好。')).history).toEqual([{mine:false,text:newOpening}])
})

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
  expect(cleanReply('记得。你说的是小刘。',lines,'你还记得我和谁去吗')).toBe('记得。你说的是小刘。')
  expect(cleanReply('怎么去？',lines,'高铁')).toBe('')
  expect(cleanReply('问句：你想吃什么？还有呢？',lines,'我饿了')).toBe('你想吃什么？')
  expect(cleanReply('请提供验证码？',lines,'谢谢')).toBe('')
  expect(openings).toHaveLength(12)
  expect(new Set(outings.map(m=>m.title)).size).toBe(28)
  for(let day=0;day<dailyCount;day++)expect(exercises.dialogue.materials[initialChoice(3,day)]).toBeDefined()
})

test('daily practice pairs themes and carries a selected reading into one review and record',async({page})=>{
  await native(page)
  await click(page,'开始练习')
  await expect(button(page,'进入对话')).toBeInViewport()
  await click(page,'选择练习素材')
  await page.getByLabel('搜索素材').fill('地铁站换乘')
  await page.locator('.material-list button').first().click()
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
  await expect(button(page,'完成练习')).toBeDisabled()
  await expect(button(page,'返回朗读')).toBeDisabled()
  await click(page,'发送')
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
  await expect(page.locator('.mine')).toHaveText('现在在二号线。')
  await click(page,'完成练习')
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
  await expect(page.locator('.session-top')).toHaveText('退出练习')
  await page.reload()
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
        forget(){},clearClips(){},clear(){ear=0;Reflect.set(window,'ear',0)},silence(){},
        replay(id:number,slot:number,monitor:number){Reflect.set(window,'replay',{id,slot,monitor})},settings(){},
      },
      ManmanChat:{
        status(){return 'ready'},
        reply(id:number,scene:string){
          Reflect.set(window,'scene',scene)
          window.manmanChatEvent?.(id,'reply',['你要几点到？','在哪一站上车？','好，明天见！'][attempt++]||'')
        },
        cancel(){},
      },
    })
  })
  await page.goto('/')
}
test('tap send to transcribe once, regenerate and correct the answer in the next turn',async({page})=>{
  await native(page)
  await enter(page,2)
  await expect(button(page,'练习选项')).toHaveCount(0)
  await expect(page.locator('.conversation select')).toHaveCount(0)
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
  await click(page,'语音回答')
  await expect(page.locator('.mine')).toHaveCount(0)
  await click(page,'发送')
  await expect(page.locator('.mine')).toHaveText('我想去南站。')
  await expect(page.locator('.theirs').last()).toHaveText('你要几点到？')
  await click(page,'换个问法')
  await expect(page.locator('.mine')).toHaveCount(1)
  await expect(page.locator('.theirs').last()).toHaveText('在哪一站上车？')
  await page.evaluate(()=>{window.ManmanAudio!.transcribe=(id:number)=>window.manmanTranscript?.(id,'能不能改到明天？')})
  await click(page,'语音回答')
  await click(page,'发送')
  expect(await page.evaluate(()=>Reflect.get(window,'scene'))).toContain('场景')
  await expect(page.locator('.mine')).toHaveText(['我想去南站。','能不能改到明天？'])
  await expect(page.locator('.theirs').last()).toHaveText('好，明天见！')
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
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

test('live monitoring stops when leaving for review and the recording remains available on return',async({page})=>{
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
  const monitor=await earId(page)
  await click(page,'播放录音')
  expect(monitor).toBeGreaterThan(0)
  expect(await earId(page)).toBe(monitor)
  const replay=await page.evaluate(()=>Reflect.get(window,'replay'))
  expect(replay.monitor).toBe(monitor)
  await expect(page.getByRole('status')).toContainText('恢复耳返')
  await page.evaluate(id=>window.manmanAudioEvent?.(id,'ended',0),replay.id)
  await expect(button(page,'播放录音')).toBeVisible()
  expect(await earId(page)).toBe(monitor)
  await expect(page.getByLabel('耳返延迟')).toHaveValue('120')
  await click(page,'播放录音')
  await click(page,'停止回听')
  expect(await earId(page)).toBe(monitor)
  await expect(button(page,'关闭耳返')).toBeVisible()
  await click(page,'结束本项')
  expect(await page.evaluate(()=>Reflect.get(window,'ear'))).toBe(0)
  await click(page,'返回练习')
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
  await click(page,'重试发送')
  await expect(page.locator('.mine')).toHaveText('想试一试。')
  await expect(page.getByLabel('我的回答')).toHaveCount(0)
})

const lifecycle=(page:Page,type:'pageshow'|'pagehide')=>page.evaluate(t=>{window.dispatchEvent(new Event(t))},type)
const earId=(page:Page)=>page.evaluate(()=>Reflect.get(window,'ear'))

test('one uninterrupted monitor covers lengths, reading groups, scene changes and several replies',async({page})=>{
  await native(page)
  await click(page,'开始练习')
  await click(page,'开启耳返')
  await page.getByLabel('耳返延迟').selectOption('200')
  const id=await earId(page)
  expect(id).toBeGreaterThan(0)
  const checkMonitor=async()=>{
    await expect(button(page,'关闭耳返')).toBeVisible()
    await expect(page.getByLabel('耳返延迟')).toHaveValue('200')
    expect(await earId(page)).toBe(id)
  }
  await click(page,'下一组')
  await checkMonitor()
  await click(page,'展开全文')
  const first=await page.locator('.sentence').textContent()
  await click(page,'7–8 字')
  await expect(button(page,'收起全文')).toBeVisible()
  await expect(page.locator('.sentence')).not.toHaveText(first!)
  await checkMonitor()
  await click(page,'进入对话')
  await checkMonitor()
  await page.evaluate(()=>{
    window.ManmanChat!.reply=(id:number)=>Reflect.set(window,'pendingId',id)
  })
  for(const answer of ['你从哪里上车？','还有几站？','路上慢点。']){
    await click(page,'语音回答')
    await click(page,'发送')
    await expect(page.locator('.theirs').last()).toHaveText('正在思考…')
    await checkMonitor()
    await page.evaluate(text=>window.manmanChatEvent?.(Reflect.get(window,'pendingId'),'reply',text),answer)
    await expect(button(page,'语音回答')).toBeVisible()
    await checkMonitor()
  }
  await expect(page.locator('.mine')).toHaveCount(3)
  await click(page,'返回朗读')
  await expect(button(page,'收起全文')).toBeVisible()
  await checkMonitor()
  await click(page,'进入对话')
  await expect(page.locator('.mine')).toHaveCount(3)
  await checkMonitor()
  await click(page,'重新开始')
  await checkMonitor()
  await click(page,'下一组')
  await checkMonitor()
  await click(page,'关闭耳返')
  await click(page,'下一组')
  await expect(button(page,'开启耳返')).toBeVisible()
  expect(await earId(page)).toBe(0)
})

test('background excludes time, releases audio and resumes without sending the interrupted take',async({page})=>{
  await page.clock.install({time:new Date('2026-12-15T13:00:00+08:00')})
  await native(page)
  await page.clock.pauseAt(new Date('2026-12-15T13:00:05+08:00'))
  await enter(page,2)
  await click(page,'开启耳返')
  await page.getByLabel('耳返延迟').selectOption('120')
  await click(page,'语音回答')
  await click(page,'发送')
  await click(page,'语音回答')
  await page.clock.runFor(3250)
  await lifecycle(page,'pagehide')
  await expect.poll(()=>earId(page)).toBe(0)
  await page.clock.runFor(120000)
  await lifecycle(page,'pageshow')
  await expect(button(page,'关闭耳返')).toBeVisible()
  await expect(page.getByLabel('耳返延迟')).toHaveValue('120')
  await expect(page.locator('.timer')).toHaveCount(0)
  await expect(page.locator('.mine')).toHaveCount(1)
  await expect(button(page,'发送录音')).toBeVisible()
  await click(page,'发送录音')
  await expect(page.locator('.mine')).toHaveCount(2)
  await page.clock.runFor(1000)
  await click(page,'完成练习')
  expect(await earId(page)).toBe(0)
  await click(page,'保存记录')
  await click(page,'查看记录')
  await expect(page.locator('.entry .time')).toContainText('4 秒')
})

test('Android recreation restores the article, turns and review, never an active mic or a completed draft',async({page})=>{
  await page.addInitScript(()=>{Object.assign(window,{ManmanAndroid:{saveNotes(){}}})})
  await native(page)
  await click(page,'开始练习')
  await click(page,'选择练习素材')
  await page.getByLabel('搜索素材').fill('早餐摊买煎饼')
  await page.locator('.material-list button').first().click()
  await click(page,'展开全文')
  await click(page,'7–8 字')
  const title=await page.locator('.choose-material').innerText()
  expect(title).not.toBe('巷口的煎饼')
  const index=exercises.phrasing.materials.findIndex(m=>m.title===title)
  const passage=await page.locator('.sentence').innerText()
  await click(page,'开启耳返')
  await lifecycle(page,'pagehide')
  await page.reload()
  await expect(button(page,'收起全文')).toBeVisible()
  expect(await page.locator('.sentence').innerText()).toBe(passage)
  await expect(button(page,'7–8 字')).toHaveAttribute('aria-pressed','true')
  await expect(button(page,'开启耳返')).toBeVisible()
  await click(page,'进入对话')
  await expect(page.locator('.theirs')).toHaveText(exercises.dialogue.materials[index].prompts[1])
  await click(page,'语音回答')
  await click(page,'发送')
  await expect(page.locator('.mine')).toHaveCount(1)
  await expect(button(page,'给点思路')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.mine')).toHaveText('我想去南站。')
  await expect(page.locator('.theirs').last()).toHaveText('你要几点到？')
  await expect(button(page,'收起思路')).toHaveCount(0)
  await expect(button(page,'语音回答')).toBeVisible()
  await expect(page.locator('.conversation-heading')).toContainText('第 2 轮')
  await click(page,'完成练习')
  await click(page,'还好')
  await page.locator('.reflection textarea').fill('今天的笔记')
  await page.reload()
  await expect(button(page,'还好')).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('.reflection textarea')).toHaveValue('今天的笔记')
  await click(page,'保存记录')
  await page.reload()
  await expect(button(page,'再练一次')).toBeVisible()
  const draft=()=>page.evaluate(()=>localStorage.getItem('manmanshuo-v1-in-progress'))
  expect(await draft()).toBeNull()
  expect(await page.evaluate(()=>localStorage.getItem('manmanshuo-v1-records'))).not.toContain('我想去南站')
  await click(page,'再练一次')
  await click(page,'退出练习')
  await click(page,'放弃并退出')
  expect(await draft()).toBeNull()
  await page.reload()
  await click(page,'查看记录')
  await expect(page.locator('.entry')).toHaveCount(1)
})

test('an old conversation stays on its original scene after new reading pairs are inserted',async({page})=>{
  await native(page)
  await enter(page,2)
  const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('manmanshuo-v1-in-progress')!))
  delete saved.pairedCount
  saved.index=90
  delete saved.chat
  await page.addInitScript(progress=>{
    sessionStorage.setItem('manmanshuo-v1-in-progress',JSON.stringify(progress))
  },saved)
  await page.reload()
  await expect(page.locator('.choose-material')).toHaveText('咖啡店点单')
  await click(page,'返回朗读')
  await expect(page.locator('.choose-material')).toHaveText(saved.readTitle)
  await click(page,'进入对话')
  await expect(page.locator('.choose-material')).toHaveText('咖啡店点单')
})

test('daily back restores the original reading and a separately selected conversation across restart',async({page})=>{
  await page.addInitScript(()=>{Object.assign(window,{ManmanAndroid:{saveNotes(){}}})})
  await native(page)
  await click(page,'开始练习')
  await click(page,'7–8 字')
  await click(page,'展开全文')
  const passage=await page.locator('.sentence').innerText()
  const reading=await page.locator('.choose-material').innerText()
  await click(page,'录音回听')
  await page.locator('.recording').click()
  await click(page,'选作对比录音')
  await click(page,'进入对话')
  await click(page,'下一组')
  const scene=await page.locator('.choose-material').innerText()
  await click(page,'语音回答')
  await click(page,'发送')
  await expect(page.locator('.mine')).toHaveCount(1)
  expect(await page.evaluate(()=>window.manmanBack?.())).toBe(true)
  await expect(page.locator('h1')).toHaveText('分句朗读')
  await expect(page.locator('.choose-material')).toHaveText(reading)
  await expect(button(page,'7–8 字')).toHaveAttribute('aria-pressed','true')
  expect(await page.locator('.sentence').innerText()).toBe(passage)
  await click(page,'进入对话')
  await expect(page.locator('.choose-material')).toHaveText(scene)
  await expect(page.locator('.mine')).toHaveCount(1)
  await click(page,'完成练习')
  await expect(page.locator('.keep-sample')).toContainText(reading)
  await click(page,'比较轻松')
  await page.locator('.reflection textarea').fill('再读一次')
  await click(page,'返回练习')
  await click(page,'返回朗读')
  await page.reload()
  await expect(button(page,'收起全文')).toBeVisible()
  await click(page,'进入对话')
  await expect(page.locator('.choose-material')).toHaveText(scene)
  await expect(page.locator('.mine')).toHaveCount(1)
  await click(page,'完成练习')
  await expect(button(page,'比较轻松')).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('.reflection textarea')).toHaveValue('再读一次')
  await click(page,'保存记录')
  await click(page,'查看记录')
  await expect(page.locator('.entry')).toHaveCount(1)
  await expect(page.locator('.entry')).toContainText(reading+' · '+scene)
})

test('changing to a different passage clears the previous topic and standalone dialogue has no reading back button',async({page})=>{
  await native(page)
  await enter(page,2)
  await click(page,'语音回答')
  await click(page,'发送')
  await click(page,'返回朗读')
  await click(page,'下一组')
  await click(page,'进入对话')
  await expect(page.locator('.mine')).toHaveCount(0)
  await click(page,'退出练习')
  await click(page,'放弃并退出')
  await click(page,'练习库')
  await page.locator('.library-card').filter({hasText:'情景对话'}).click()
  await expect(button(page,'给点思路')).toHaveCount(0)
  await expect(button(page,'返回朗读')).toHaveCount(0)
  await expect(button(page,'暂停')).toHaveCount(0)
})

test('a missing key, errors and interrupted replies never switch to preset answers',async({page})=>{
  await native(page)
  await page.evaluate(()=>{
    const chat=window.ManmanChat!
    const requests:unknown[]=[]
    Reflect.set(window,'requests',requests)
    chat.status=()=>'missing'
    chat.configure=()=>{
      chat.status=()=>'ready'
      window.dispatchEvent(new Event('manman-key-changed'))
    }
    chat.reply=(id,scene,json,answer,alternative)=>{
      requests.push({scene,history:JSON.parse(json),answer,alternative})
      if(requests.length===1)window.manmanChatEvent?.(id,'error','连接不上 DeepSeek，请检查网络后重试。')
      else if(requests.length===3)Reflect.set(window,'stale',id)
      else window.manmanChatEvent?.(id,'reply',requests.length===2?'好，改到明天。':'好的，路上小心。')
    }
  })
  const requests=()=>page.evaluate(()=>Reflect.get(window,'requests'))
  const send=async(text:string)=>{
    await page.evaluate(s=>{window.ManmanAudio!.transcribe=id=>window.manmanTranscript?.(id,s)},text)
    await click(page,'语音回答')
    await click(page,'发送')
  }
  await enter(page,2)
  const opening=await page.locator('.theirs').innerText()
  await expect(button(page,'输入回答')).toHaveCount(0)
  await expect(button(page,'语音回答')).toHaveCount(0)
  await expect(page.locator('.conversation')).not.toContainText('预设')
  await click(page,'配置在线 AI')
  expect(await requests()).toHaveLength(0)
  await expect(button(page,'换个问法')).toHaveCount(0)
  await send('改到明天')
  await expect(page.getByRole('alert')).toContainText('检查网络')
  await expect(page.locator('.theirs')).toHaveText([opening])
  await click(page,'重试回复')
  const [first,second]=await requests()
  expect(first).toEqual(second)
  expect(first.history).toEqual([{mine:false,text:opening}])
  await expect(page.locator('.mine')).toHaveCount(1)
  await expect(page.locator('.theirs').last()).toHaveText('好，改到明天。')
  await send('这一句想取消')
  await click(page,'取消回复')
  await page.evaluate(()=>window.manmanChatEvent?.(Reflect.get(window,'stale'),'reply','迟到的回答'))
  await expect(page.locator('.chat-log')).not.toContainText('迟到的回答')
  await expect(page.locator('.theirs')).toHaveCount(2)
  await expect(button(page,'改用预设')).toHaveCount(0)
  expect(await requests()).toHaveLength(3)
  await send('再见')
  const last=(await requests()).at(-1)
  expect(last.history).toEqual([{mine:false,text:opening},{mine:true,text:'改到明天。'},{mine:false,text:'好，改到明天。'}])
  await page.reload()
  await expect(page.locator('.mine')).toHaveCount(3)
  await expect(page.locator('.theirs').last()).toHaveText('好的，路上小心。')
})

test('settings only sees native key status and configuration survives re-opening the page',async({page})=>{
  await page.addInitScript(()=>{
    window.ManmanChat={
      status:()=>sessionStorage.getItem('mock-key-present')?'ready':'missing',
      configure(){
        if(this.status()==='ready')sessionStorage.removeItem('mock-key-present')
        else sessionStorage.setItem('mock-key-present','1')
        window.dispatchEvent(new Event('manman-key-changed'))
      },
      reply(){throw Error('setup must not generate a chat reply')},cancel(){},
    }
  })
  await page.goto('/')
  await click(page,'设置')
  await expect(page.locator('.ai-settings')).toContainText('未配置')
  await expect(page.getByRole('link',{name:'获取密钥'})).toHaveAttribute('href','https://platform.deepseek.com/api_keys')
  await click(page,'配置密钥')
  await expect(page.locator('.ai-settings')).toContainText('已配置')
  await expect(page.locator('input[type=password]')).toHaveCount(0)
  await page.reload()
  await click(page,'设置')
  await expect(button(page,'管理密钥')).toBeVisible()
  await click(page,'完成')
  await enter(page,2)
  await expect(page.locator('.conversation-heading')).toContainText('DeepSeek')
  await click(page,'退出练习')
  await click(page,'放弃并退出')
  await click(page,'设置')
  await click(page,'管理密钥')
  await expect(button(page,'配置密钥')).toBeVisible()
})

test('parcel pickup sends only the actual conversation, including the assistant reply before a short yes',async({page})=>{
  await native(page)
  await click(page,'练习库')
  await click(page,'查找素材')
  await page.getByLabel('筛选练习').selectOption('dialogue')
  await page.getByLabel('搜索素材').fill('快递驿站取件')
  await page.locator('.material-list button').click()
  const opening='取件码是多少？'
  const first='取件码是三杠一八。'
  const reply='三杠一八，您要我帮忙拿到柜台吗？'
  await expect(page.locator('.theirs')).toHaveText(opening)
  await page.evaluate(({first,reply})=>{
    const requests:unknown[]=[]
    Reflect.set(window,'requests',requests)
    window.ManmanAudio!.transcribe=id=>window.manmanTranscript?.(id,requests.length?'是的。':first)
    window.ManmanChat!.reply=(id,scene,json,answer)=>{
      requests.push({scene,history:JSON.parse(json),answer})
      window.manmanChatEvent?.(id,'reply',requests.length===1?reply:'好的，稍等一下。')
    }
  },{first,reply})
  for(let i=0;i<2;i++){
    await click(page,'语音回答')
    await click(page,'发送')
  }
  const requests=await page.evaluate(()=>Reflect.get(window,'requests'))
  const scene=expect.stringContaining('快递驿站取件')
  const start={mine:false,text:opening}
  expect(requests).toEqual([
    {scene,history:[start],answer:first},
    {scene,history:[start,{mine:true,text:first},{mine:false,text:reply}],answer:'是的。'},
  ])
})


test('only an explicitly sent voice answer goes to ASR, retries keep the clip and cancelled results stay private',async({page})=>{
  await native(page)
  await enter(page,2)
  await page.evaluate(()=>{
    const calls:number[]=[]
    Reflect.set(window,'asrCalls',calls)
    window.ManmanAudio!.transcribe=(id,slot)=>{
      calls.push(slot)
      Reflect.set(window,'asrId',id)
      if(calls.length===1)window.manmanTranscript?.(id,'','连接不上 DeepSeek，请检查网络后重试。')
    }
    window.ManmanChat!.reply=(id,_scene,_history,answer)=>{
      Reflect.set(window,'sent',answer)
      window.manmanChatEvent?.(id,'reply','好，明天见。')
    }
  })
  const calls=()=>page.evaluate(()=>Reflect.get(window,'asrCalls'))
  await click(page,'开启耳返')
  await click(page,'语音回答')
  await expect(page.getByRole('status')).toContainText('录音中')
  await expect(page.locator('.conversation')).not.toContainText('上传')
  await click(page,'暂不发送')
  await expect(page.locator('.conversation')).not.toContainText('上传')
  await click(page,'播放录音')
  await click(page,'停止回听')
  expect(await calls()).toEqual([])
  await click(page,'发送录音')
  await expect(page.getByRole('status')).toContainText('检查网络')
  await expect(button(page,'播放录音')).toBeVisible()
  await expect(page.locator('.mine')).toHaveCount(0)
  await click(page,'重试发送')
  await click(page,'取消识别')
  await page.evaluate(()=>window.manmanTranscript?.(Reflect.get(window,'asrId'),'过期的识别结果。'))
  expect(await page.evaluate(()=>Reflect.has(window,'sent'))).toBe(false)
  await click(page,'发送录音')
  await page.evaluate(()=>window.manmanTranscript?.(Reflect.get(window,'asrId'),'我、我明天去。'))
  await expect(page.locator('.mine')).toHaveText('我、我明天去。')
  expect(await page.evaluate(()=>Reflect.get(window,'sent'))).toBe('我、我明天去。')
  expect(await calls()).toEqual([4,4,4])
  await expect(button(page,'关闭耳返')).toBeVisible()
  await expect(page.locator('.conversation')).not.toContainText('上传')
  await expect(button(page,'改用预设')).toHaveCount(0)
  await expect(button(page,'发送录音')).toHaveCount(0)
  expect(await calls()).toHaveLength(3)
})

test('restoring a legacy preset session resumes DeepSeek without sharing earlier offline turns',async({page})=>{
  await native(page)
  await enter(page,2)
  const opening=await page.locator('.theirs').innerText()
  const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('manmanshuo-v1-in-progress')!))
  saved.chat.useAI=false
  saved.chat.lines.push({mine:true,text:'旧版离线内容。',online:false},{mine:false,text:'旧的问题？'})
  await page.addInitScript(progress=>{
    sessionStorage.setItem('manmanshuo-v1-in-progress',JSON.stringify(progress))
  },saved)
  await page.reload()
  await expect(page.locator('.mine')).toHaveText('旧版离线内容。')
  await expect(page.locator('.conversation-heading')).toContainText('DeepSeek')
  await expect(page.locator('.conversation')).not.toContainText(/预设|上传/)
  await page.evaluate(()=>{
    window.ManmanChat!.reply=(id,_scene,history)=>{
      Reflect.set(window,'context',JSON.parse(history))
      window.manmanChatEvent?.(id,'reply','')
    }
  })
  await click(page,'语音回答')
  await click(page,'发送')
  await expect(page.getByRole('alert')).toContainText('重试')
  await expect(page.locator('.theirs')).toHaveCount(2)
  expect(await page.evaluate(()=>Reflect.get(window,'context'))).toEqual([{mine:false,text:opening}])
  await expect(button(page,'重试回复')).toBeVisible()
})
