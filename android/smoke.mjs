// Exercise the exact embedded HTML without a network or physical microphone.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const file = process.argv[2] ?? '慢慢说.apk'
const play = process.argv.includes('--play')
const expected = process.argv.find(arg=>arg.startsWith('https://api.github.com/repos/'))
if (expected) {
  const dex = execFileSync('unzip',['-p',file,'classes.dex'],{maxBuffer:12e6})
  assert.ok(dex.includes(expected), '更新地址与目标仓库不一致')
}
if (play || expected) {
  const sdk = process.env.ANDROID_HOME || '.android-build/sdk'
  const permissions = execFileSync(sdk+'/build-tools/35.0.0/aapt2',['dump','permissions',file],{encoding:'utf8'})
  assert.equal(permissions.includes('android.permission.REQUEST_INSTALL_PACKAGES'), !play)
  if (!play) assert.ok(permissions.includes('android.permission.INTERNET'))
}
const entries = execFileSync('unzip', ['-Z1',file], {encoding:'utf8'}).split('\n')
for (const name of ['zh_CN-xiao_ya-medium.onnx','tokens.txt','lexicon.txt','date.fst','number.fst','phone.fst']) {
  assert.ok(entries.includes('assets/mandarin/'+name), 'Missing voice asset '+name)
}
for (const abi of ['arm64-v8a','armeabi-v7a','x86_64','x86']) {
  assert.ok(entries.includes('lib/'+abi+'/libsherpa-onnx-jni.so'), 'Missing voice runtime '+abi)
}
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
      speak(text, rate, token) {
        window.sample = text
        window.manmanAudioEvent(token,'ended',0)
      },
      silence(){},
      record(token) {
        window.micId = token
        if (window.micState !== 'pending') window.manmanAudioEvent(token,window.micState || 'recording',0)
      },
      stop(token) { window.manmanAudioEvent(token,'ready',1600) },
      replay(token) { window.replayId = token },
      clear(){ window.cleared = true },
      settings(){ window.openSettings = true },
    }
    window.ManmanAndroid = {
      saveNotes(text){window.saved = text}
    }
    if (direct) {
      window.ManmanAndroid.version=()=>'1.1.4'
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
  assert.equal(await p.getByRole('status').innerText(),'共 559 组')
  await p.evaluate(()=>window.manmanBack())
  await p.getByRole('dialog').waitFor({state:'hidden',timeout:1800})
  await click('今日练习')
  await click('开始练习')
  await click('听例句')
  assert.equal(await p.evaluate(()=>window.sample),await p.locator('.sentence').innerText())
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
  assert.ok(await p.getByRole('button',{name:'听例句'}).isDisabled())
  await p.getByRole('button',{name:/停止录音/}).click()
  await click('播放录音')
  await click('停止回听')
  await click('播放录音')
  await p.evaluate(()=>window.manmanAudioEvent(window.replayId,'ended',0))
  await click('删除录音')
  await click('录音回听')
  await click('暂停')
  await click('继续')
  await click('播放录音')
  await click('停止回听')
  await p.evaluate(()=>window.cleared=false)
  await click('结束本项')
  await click('保存并退出')
  await p.getByRole('button',{name:'设置',exact:true}).waitFor()
  assert.ok(await p.evaluate(()=>window.cleared))
  await p.reload()
  await click('练习记录')
  await click('导出全部')
  assert.match(await p.evaluate(()=>window.saved),/轻柔起音/)
  assert.deepEqual(errors,[])
  console.log('APK OK: voice assets, 559 sets, storage, simulated speech, permission, recording, replay, cleanup, export, '+(play?'Play update bridge':expected?'in-app update bridge':'no Play controls'))
} finally {
  await browser.close()
}
