// Exercise the exact embedded HTML without a network or physical microphone.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const file = process.argv[2] ?? '慢慢说.apk'
const play = process.argv.includes('--play')
const expected = process.argv.find(arg=>arg.startsWith('https://api.github.com/repos/'))
if (expected) {
  const dex = execFileSync('unzip',['-p',file,'classes*.dex'],{maxBuffer:32e6})
  assert.ok(dex.includes(expected), '更新地址与目标仓库不一致')
  assert.ok(dex.includes('https://api.deepseek.com'))
  assert.ok(dex.includes('AndroidKeyStore'))
  assert.ok(dex.includes('/v1/tools/asr'))
  assert.ok(dex.includes('multipart/form-data'))
  assert.ok(!dex.includes('com/k2fsa/sherpa') && !dex.includes('com/google/ai/edge/litertlm'))
  assert.ok(!dex.includes('huggingface.co/litert-community/'))
}
if (play || expected) {
  const sdk = process.env.ANDROID_HOME || '.android-build/sdk'
  const permissions = execFileSync(sdk+'/build-tools/35.0.0/aapt2',['dump','permissions',file],{encoding:'utf8'})
  assert.equal(permissions.includes('android.permission.REQUEST_INSTALL_PACKAGES'), !play)
  if (!play) assert.ok(permissions.includes('android.permission.INTERNET'))
}
const entries = execFileSync('unzip', ['-Z1',file], {encoding:'utf8'}).split('\n')
assert.ok(!entries.some(name=>/^(assets\/(asr|mandarin)\/)|sherpa|onnx|litertlm|qwen|\.gguf/i.test(name)),
  'Offline model or inference runtime is still packaged')
const html = execFileSync('unzip', ['-p',file,'assets/index.html'], {encoding:'utf8',maxBuffer:8e6})
assert.match(html, /Content-Security-Policy" content="default-src 'none'/)
const browser = await chromium.launch({channel:'chrome'})
const ctx = await browser.newContext({locale:'zh-CN',isMobile:true,hasTouch:true,viewport:{width:384,height:800}})
const errors = []
try {
  const p = await ctx.newPage()
  p.on('pageerror',err => errors.push(err.message))
  p.on('console',e=>{if(e.type()==='error') errors.push(e.text())})
  await p.addInitScript(({isPlay, direct})=>{
    window.ManmanAudio = {
      forget(){},
      transcribe(token,slot) {
        if (!direct || !window.configured || slot!==4) throw Error('Unexpected speech upload')
        window.manmanTranscript(token,'加点辣椒。')
      },
      silence(){},
      record(token,slot) {
        window.recordSlot = slot
        window.micId = token
        if (window.micState !== 'pending') window.manmanAudioEvent(token,window.micState || 'recording',0)
      },
      listen(token,delay) {
        window.ear=token
        window.manmanAudioEvent(token,'listening',0)
        window.manmanInput(token,'bluetooth')
      },
      setDelay(token,delay) { if(token===window.ear)window.delay=delay },
      stop(token) {
        if(window.ear===token)window.ear=0
        else window.manmanAudioEvent(token,'ready',1600)
      },
      replay(token,slot,monitor) { window.playbackEar=monitor; window.replaySlot=slot; window.replayId = token },
      clearClips(){ window.clipResets=(window.clipResets||0)+1 },
      clear(){ window.ear=0; window.cleared = true },
      settings(){ window.openSettings = true },
    }
    window.ManmanAndroid = {
      saveNotes(text){window.saved = text}
    }
    if (direct) {
      window.ManmanAndroid.version=()=>'1.1.4'
      window.ManmanChat={
        status(){return window.configured?'ready':'missing'},
        configure(){
          window.configured=true
          window.dispatchEvent(new Event('manman-key-changed'))
        },
        reply(id,scene,json,answer){
          window.lastHistory=JSON.parse(json)
          window.manmanChatEvent(id,'reply',window.lastHistory.length===1?'好的，放一点辣椒。':'记住了。')
        },
        cancel(){},
      }
      window.checks = 0
      window.ManmanUpdate = {start: () => window.checks++}
    }
    if (isPlay) {
      window.checks = 0
      window.ManmanPlay = {version: () => '1.1.0', checkForUpdate: () => window.checks++}
    }
  }, {isPlay:play, direct:!!expected})
  await ctx.route('https://appassets.androidplatform.net/', route=>route.fulfill({contentType:'text/html;charset=utf-8',body:html}))
  await ctx.setOffline(true)
  await p.goto('https://appassets.androidplatform.net/')
  const click = name=>p.getByRole('button',{name,exact:true}).click({timeout:3500})
  await click('设置')
  assert.equal(await p.getByRole('link',{name:'查看新版'}).count(),0)
  assert.equal(await p.getByRole('button',{name:'一键更新'}).count(),expected ? 1 : 0)
  if (expected) {
    await click('配置密钥')
    assert.ok(await p.getByRole('button',{name:'管理密钥'}).isVisible())
    assert.equal(await p.evaluate(()=>window.checks),0)
    await click('一键更新')
    assert.equal(await p.evaluate(()=>window.checks),1)
    assert.equal(p.url(),'https://appassets.androidplatform.net/')
    assert.equal(ctx.pages().length,1)
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
  }
  const check = p.getByRole('button',{name:'检查更新'})
  if (play) {
    assert.equal(await p.getByText('Google Play · v1.1.0').count(),1)
    assert.equal(await p.evaluate(()=>window.checks),0)
    await click('检查更新')
    assert.equal(await p.evaluate(()=>window.checks),1)
    assert.ok(await check.isVisible())
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
  } else assert.equal(await check.count(),0)
  await click('完成')
  await click('练习库')
  await click('查找素材')
  assert.equal(await p.getByRole('status').innerText(),'共 583 组')
  await p.evaluate(()=>window.manmanBack())
  await p.getByRole('dialog').waitFor({state:'hidden',timeout:1800})
  await p.locator('.library-card').filter({hasText:'分句朗读'}).click()
  assert.equal(await p.getByRole('button',{name:'听例句'}).count(),0)
  assert.equal(await p.getByRole('button',{name:'换成自己的话'}).count(),0)
  await click('开启耳返')
  await p.getByLabel('耳返延迟').selectOption('120')
  assert.equal(await p.evaluate(()=>window.delay),120)
  assert.match(await p.locator('.audio-tools [role=status]').innerText(),/蓝牙麦克风/)
  await click('关闭耳返')
  assert.equal(await p.getByRole('button',{name:'播放录音'}).count(),0)
  await p.evaluate(()=>window.micState='denied')
  await click('录音回听')
  await click('打开应用设置')
  assert.ok(await p.evaluate(()=>window.openSettings))
  await p.evaluate(()=>window.micState='muted')
  await click('录音回听')
  assert.match(await p.locator('.audio-tools [role=status]').innerText(),/麦克风已关闭/)
  await p.evaluate(()=>window.micState='pending')
  await click('录音回听')
  await click('取消录音')
  await p.evaluate(()=>window.manmanAudioEvent(window.micId,'recording',0))
  await p.evaluate(()=>window.micState='recording')
  await click('录音回听')
  assert.equal(await p.evaluate(()=>window.recordSlot),0)
  await p.getByRole('button',{name:/停止录音/}).click()
  await click('播放录音')
  await click('停止回听')
  await click('播放录音')
  await p.evaluate(()=>window.manmanAudioEvent(window.replayId,'ended',0))
  for (let step=1; step<3; step++) {
    await click('下一步')
    assert.equal(await p.getByRole('button',{name:'播放录音'}).count(),0)
    await click('录音回听')
    await p.getByRole('button',{name:/停止录音/}).click()
    await click('播放录音')
    assert.deepEqual(await p.evaluate(()=>[window.recordSlot,window.replaySlot]),[step,step])
    await click('停止回听')
  }
  await click('上一步')
  await click('播放录音')
  assert.equal(await p.evaluate(()=>window.replaySlot),1)
  await click('停止回听')
  await click('重录')
  await p.getByRole('button',{name:/停止录音/}).click()
  await click('删除录音')
  await click('录音回听')
  await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
  await p.getByRole('button',{name:'播放录音',exact:true}).waitFor({timeout:3000})
  await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
  await click('播放录音')
  await click('停止回听')
  await p.evaluate(()=>window.cleared=false)
  await click('结束本项')
  await click('保存记录')
  await click('今日练习')
  await click('开始练习')
  assert.deepEqual(await p.locator('.rhythm-options button').allTextContents(),['2–3 字','7–8 字','自然读'])
  const first=await p.locator('.choose-material').innerText()
  await click('开启耳返')
  const ear=await p.evaluate(()=>window.ear)
  await click('7–8 字')
  assert.notEqual(await p.locator('.choose-material').innerText(),first)
  await click('下一组')
  const reading=await p.locator('.choose-material').innerText()
  assert.equal(await p.locator('.session-top').innerText(),'退出练习')
  assert.doesNotMatch(await p.locator('.material-details').innerText(),/\d\s*\/\s*\d/)
  assert.ok(await p.locator('.passage').getByRole('button',{name:'展开全文'}).isVisible())
  await click('录音回听')
  await p.getByRole('button',{name:/停止录音/}).click()
  await click('播放录音')
  assert.equal(await p.evaluate(()=>window.playbackEar),ear)
  await p.evaluate(()=>window.manmanAudioEvent(window.replayId,'ended',0))
  assert.equal(await p.evaluate(()=>window.ear),ear)
  await click('进入对话')
  const opening=await p.locator('.theirs').innerText()
  assert.doesNotMatch(await p.locator('.conversation').innerText(),/改用预设|上传本段语音/)
  assert.doesNotMatch(await p.locator('.material-details').innerText(),/\d\s*\/\s*\d/)
  assert.equal(await p.getByRole('button',{name:'给点思路'}).count(),0)
  assert.equal(await p.getByRole('button',{name:'练习选项'}).count(),0)
  for(let i=1;i<=2;i++) {
    if(expected) {
      await click('语音回答')
      assert.equal(await p.evaluate(()=>window.recordSlot),4)
      assert.match(await p.locator('.audio-tools [role=status]').innerText(),/录音中/)
      assert.doesNotMatch(await p.locator('.conversation').innerText(),/上传|预设|话题引导/)
      await click('发送')
    } else {
      await click('输入回答')
      await p.getByLabel('我的回答').fill('加点辣椒。')
      await click('继续聊')
    }
    assert.equal(await p.getByLabel('我的回答').count(),0)
    assert.equal(await p.locator('.mine').count(),i)
    assert.equal(await p.locator('.mine').last().innerText(),'加点辣椒。')
    assert.equal(await p.evaluate(()=>window.ear),ear)
  }
  if(expected) {
    assert.deepEqual(await p.evaluate(()=>window.lastHistory),[
      {mine:false,text:opening},{mine:true,text:'加点辣椒。'},{mine:false,text:'好的，放一点辣椒。'},
    ])
    assert.equal(await p.locator('.theirs').last().innerText(),'记住了。')
  }
  await click('返回朗读')
  assert.equal(await p.locator('.choose-material').innerText(),reading)
  await click('进入对话')
  assert.equal(await p.locator('.mine').count(),2)
  assert.equal(await p.evaluate(()=>window.ear),ear)
  assert.ok(await p.evaluate(()=>window.clipResets>=4))
  await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
  await p.waitForFunction(()=>window.ear===0)
  await p.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
  await p.waitForFunction(()=>window.ear>0)
  await p.reload()
  assert.equal(await p.locator('.mine').count(),2)
  await click('完成练习')
  assert.ok(await p.locator('.reflection textarea').isVisible())
  await click('保存记录')
  await p.getByRole('button',{name:'设置',exact:true}).waitFor()
  assert.ok(await p.evaluate(()=>window.cleared))
  await p.reload()
  await click('练习记录')
  await click('导出全部')
  assert.match(await p.evaluate(()=>window.saved),/分句朗读/)
  assert.match(await p.evaluate(()=>window.saved),/今日练习/)
  assert.deepEqual(errors,[])
  console.log('APK OK: no local models, 583 sets, storage, simulated conversation, permission, recording, replay, cleanup, export, '+(play?'Play update bridge':expected?'in-app update bridge':'no Play controls'))
} finally {
  await browser.close()
}
