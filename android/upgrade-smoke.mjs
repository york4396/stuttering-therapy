// Compare signed APKs and exercise a real v1 -> next page transition. This
// simulates WebView storage, not Android's package installer or a real phone.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { chromium } from 'playwright'

const [before, after] = process.argv.slice(2)
assert.ok(before && after, '用法：node android/upgrade-smoke.mjs 旧版.apk 新版.apk')
const tools = process.env.ANDROID_HOME
  ? join(process.env.ANDROID_HOME, 'build-tools', '35.0.0')
  : '.android-build/android-15'
function run(bin, ...args) {
  return execFileSync(bin, args, {encoding:'utf8', maxBuffer: 12e6})
}
function inspect(apk) {
  const cert = run(join(tools,'apksigner'),'verify','--print-certs',apk)
    .match(/Signer #1 certificate SHA-256 digest: ([a-f0-9]{64})/i)?.[1]
  const manifest = run(join(tools,'aapt2'),'dump','badging',apk)
  const info = manifest.match(/^package: name='([^']+)' versionCode='(\d+)'/)
  assert.equal(info?.[1], 'local.manmanshuo.practice', '不是原应用的直接升级包')
  assert.ok(cert, '无法核验签名')
  const html = run('unzip','-p',apk,'assets/index.html')
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/)
  assert.ok(execFileSync('unzip',['-p',apk,'classes*.dex'],{maxBuffer:32e6}).includes('https://appassets.androidplatform.net/'), '本地网页来源发生变化')
  return {cert, code:Number(info[2]), html}
}
const old = inspect(before)
const next = inspect(after)
assert.equal(next.cert, old.cert, '签名不匹配，不能覆盖更新')
assert.ok(next.code > old.code, '新版版本号必须递增')
const browser = await chromium.launch({channel:'chrome'})
try {
  const ctx = await browser.newContext({locale:'zh-CN',isMobile:true,hasTouch:true,viewport:{width:360,height:780}})
  const page = await ctx.newPage()
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(()=>{
    window.ManmanAudio = {
      record(id) { window.manmanAudioEvent(id,'recording',0) },
      stop(id) { window.manmanAudioEvent(id,'ready',250) },
      sampleRate() { return 16000 },
      sampleChunk(slot,offset) { return offset?'':btoa(String.fromCharCode(0).repeat(8000)) },
      clear(){}, silence(){}, forget(){},
    }
    window.ManmanAndroid = {
      saveNotes(text){window.saved = text}
    }
  })
  const origin = 'https://appassets.androidplatform.net/'
  let html = old.html
  await ctx.route(origin, route => route.fulfill({contentType:'text/html;charset=utf-8',body:html}))
  await ctx.setOffline(true)
  const click = name => page.getByRole('button',{name,exact:true}).click()
  const records = async () => page.evaluate(() => JSON.parse(localStorage.getItem('manmanshuo-v1-records')))
  const prefs = async () => page.evaluate(() => JSON.parse(localStorage.getItem('manmanshuo-v1-prefs')))
  async function practice(note,keepAudio=false) {
    await click(/^((开始|继续)练习|再练一次)$/)
    if(keepAudio) {
      await click('录音回听')
      await click(/停止录音/)
      await click('选作对比录音')
    }
    if(await page.getByRole('button',{name:'进入对话',exact:true}).count()){
      await click('进入对话')
      await click(/^(回顾练习|完成练习)$/)
    }else await click('结束本项')
    await page.locator('textarea:visible').fill(note)
    // Only the final remaining item has no next exercise.
    await click(/^(保存并退出|保存记录)$/)
    await page.getByRole('button',{name:'设置',exact:true}).waitFor()
  }
  await page.goto(origin)
  await click('设置')
  if(old.code<11)await page.getByRole('switch',{name:'显示练习计时'}).click()
  await page.locator('select').selectOption(old.code<=6 ? '0.75' : old.code<=9 ? '1' : '2')
  await click('完成')
  await practice('升级前的笔记',old.code>=8)
  const prior = await records()
  const settings = await prefs()
  assert.equal(prior.length, 1)
  if(old.code<11)assert.equal(settings.showTimer, false)
  if (old.code<=6) assert.equal(settings.speed, 0.75)
  else assert.equal(settings.rhythm,old.code<=9?1:2)
  const pausedUpgrade=old.code===10 && next.code>=11
  if(pausedUpgrade) {
    await click('再练一次')
    await click('进入对话')
    await click('给点思路')
    await click('暂停')
    await page.locator('.pause-card').waitFor()
  }
  html = next.html
  await page.reload()
  if(pausedUpgrade) {
    await page.getByRole('button',{name:'返回朗读'}).waitFor()
    assert.equal(await page.getByRole('button',{name:/给点思路|收起思路|暂停|继续练习/}).count(),0)
    await click('退出练习')
    await click('放弃并退出')
    console.log('旧版暂停中的语音对话可以继续。')
  }
  assert.equal(await page.getByText('轻柔起音',{exact:true}).count(),0)
  if(next.code>=10 && old.code>=7) {
    await click('设置')
    assert.equal(await page.getByLabel('每组长度').inputValue(),'2')
    assert.equal(await page.getByRole('option',{name:'5–6 字'}).count(),0)
    await click('完成')
  }
  await click('练习记录')
  if (old.code<=6) assert.match(await page.locator('.entry').innerText(),/轻柔起音/)
  assert.match(await page.locator('.entry').innerText(),/升级前的笔记/)
  if(old.code>=8) {
    assert.ok(prior[0].sample)
    await click(/回听录音/)
    await page.waitForFunction(()=>document.querySelector('audio.kept-clip')?.duration===0.25)
    console.log('旧版保存的对比录音可读取。')
  }
  assert.deepEqual(await records(), prior)
  assert.deepEqual(await prefs(), settings)
  await click('今日练习')
  await practice('升级后的笔记')
  await page.reload()
  await click('练习记录')
  await click('导出全部')
  const exported = await page.evaluate(()=>window.saved)
  assert.match(exported,/升级前的笔记/)
  assert.match(exported,/升级后的笔记/)
  assert.deepEqual((await records()).slice(1), prior)
  assert.deepEqual(await prefs(), settings)
  assert.deepEqual(errors,[])
  console.log('升级检查通过：同包名、同证书、版本 ' + old.code + ' → ' + next.code + '，旧笔记、偏好、新记录和导出正常。')
} finally {
  await browser.close()
}
