// Exercise the exact embedded HTML without a network or physical microphone.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const file = process.argv[2] ?? '慢慢说.apk'
const play = process.argv.includes('--play')
const expected = process.argv.find(arg=>arg.startsWith('https://github.com/'))
if (expected) {
  const dex = execFileSync('unzip',['-p',file,'classes.dex'],{maxBuffer:12e6})
  assert.ok(dex.includes(expected), '更新地址与目标私有仓库不一致')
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
  await p.addInitScript(({isPlay, updatePage})=>{
    window.ManmanAndroid = {
      speak(text, rate, token) {
        window.sample = text
        window.manmanSpeechEnd(token,true)
      },
      silence(){},
      saveNotes(text){window.saved = text}
    }
    if (updatePage) {
      window.ManmanAndroid.version=()=>'1.1.1'
      window.ManmanAndroid.updatePage=()=>updatePage
    }
    if (isPlay) {
      window.checks = 0
      window.ManmanPlay = {version: () => '1.1.0', checkForUpdate: () => window.checks++}
    }
  }, {isPlay:play, updatePage:expected})
  await ctx.route('https://appassets.androidplatform.net/', route=>route.fulfill({contentType:'text/html;charset=utf-8',body:html}))
  await ctx.setOffline(true)
  await p.goto('https://appassets.androidplatform.net/')
  const click = name=>p.getByRole('button',{name,exact:true}).click({timeout:3500})
  await click('设置')
  if (expected) {
    const link = p.getByRole('link',{name:'查看新版'})
    assert.equal(await link.getAttribute('href'),expected)
    assert.equal(await link.getAttribute('rel'),'noreferrer')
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
  await click('结束本项')
  await click('保存并退出')
  await p.reload()
  await click('练习记录')
  await click('导出全部')
  assert.match(await p.evaluate(()=>window.saved),/轻柔起音/)
  assert.deepEqual(errors,[])
  console.log('Offline APK HTML OK: 559 sets, local storage, simulated back, speech and export bridge, '+(play?'Play update bridge':expected?'private release link':'no Play controls'))
} finally {
  await browser.close()
}
