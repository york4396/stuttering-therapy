import http from 'node:http'
import os from 'node:os'
import { randomBytes,randomInt,createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import QRCode from 'qrcode'
import assert from 'node:assert/strict'

const ports = execFileSync('/usr/sbin/networksetup',['-listallhardwareports'],{encoding:'utf8'})
const name = ports.match(/Hardware Port: Wi-Fi\s+Device: (en\d+)/)?.[1] || 'en0'
const wifi = os.networkInterfaces()[name]?.find(x=>x.family==='IPv4' && !x.internal)
if(!wifi || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(wifi.address)) {
  console.error('请先连接可信的私人 Wi-Fi，或直接把「慢慢说.apk」复制到手机。')
  process.exit(1)
}
const apk=readFileSync('慢慢说.apk')
const checksum=createHash('sha256').update(apk).digest('hex')
const token='/'+randomBytes(20).toString('base64url')+'/'
const code=String(randomInt(100000,1000000))
let failures=0
const filename='manmanshuo.apk'
const expires=Date.now()+20*60*1000
const until=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(expires)
const network=ip=>ip.split('.').reduce((n,v,i)=>(n<<8)|(Number(v)&Number(wifi.netmask.split('.')[i])),0)
const page = (body) => `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>慢慢说 · 安卓下载</title>
<style>body{margin:0;background:#f5f8f5;color:#1b4338;font:16px/1.7 system-ui,sans-serif}main{max-width:440px;margin:6vh auto;padding:28px}h1{font-size:28px;margin:12px 0 6px}a{display:block;text-align:center;color:white;background:#14745f;font-weight:bold;text-decoration:none;border-radius:30px;padding:13px;margin:24px 0}small,p{color:#526a62}img{width:min(100%,320px);display:block;margin:20px auto;border-radius:12px}code{overflow-wrap:anywhere;font-size:12px}</style><main>${body}</main></html>`
const phone=Buffer.from(page(`<strong>慢慢说 · 安卓版</strong><h1>把练习装进口袋</h1>
<p>朗读、录音和耳返可离线使用。语音识别和在线对话共用一个 DeepSeek 密钥。</p>
<a download="${filename}" href="./${filename}">下载安卓安装包 · ${(apk.length/1048576).toFixed(1)} MB</a>
<p>下载后，从手机「文件管理 → 下载」打开 ${filename}，按系统提示安装。若内置浏览器不能下载，试试手机系统浏览器。</p>
<small>仅在可信网络使用。请核对来源，如果系统提示风险，请勿绕过警告。下载将于北京时间 ${until} 结束。</small>
<details><summary>安装包 SHA-256</summary><code>${checksum}</code></details>`))
const enterCode=page(`<h1>输入取件码</h1><p>请填入电脑上显示的 6 位数字。</p>
<form method="get" action="/"><input name="code" type="text" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required autocomplete="off" placeholder="6 位取件码" aria-label="取件码" style="width:100%;box-sizing:border-box;border:1px solid #a9bdaf;border-radius:14px;padding:14px;font-size:22px">
<button type="submit" style="width:100%;margin:18px 0;background:#14745f;color:white;border:none;border-radius:28px;padding:16px;font-size:17px">打开下载页</button></form>`)
const server=http.createServer((req,res)=>{
  const client=req.socket.remoteAddress
  const file=req.url===token+filename
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'")
  if(!client || network(client)!==network(wifi.address) || req.headers.host!==server.address().address+':'+server.address().port ||
      !['HEAD','GET'].includes(req.method) || Date.now()>=expires) {
    res.writeHead(404).end()
    return
  }
  if(req.url==='/' || /^\/(?:\?code=)?\d{6}\/?$/.test(req.url)) {
    if (failures>=12) return res.writeHead(429,{'Content-Type':'text/plain;charset=utf-8'}).end('取件码输错次数过多，请在电脑上重新启动下载。')
    if (req.url==='/'+code || req.url==='/'+code+'/' || req.url==='/?code='+code) {
      return res.writeHead(302,{Location:token}).end()
    }
    if(req.url!=='/') failures++
    return res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(req.url==='/' ? enterCode : enterCode.replace('输入取件码','取件码不正确，请重试'))
  }
  if(!file && req.url!==token) return res.writeHead(404).end()
  const contents=file?apk:phone
  res.setHeader('Content-Type',file?'application/vnd.android.package-archive':'text/html; charset=utf-8')
  if(file) res.setHeader('Content-Disposition','attachment; filename="'+filename+'"')
  res.setHeader('Content-Length',contents.length)
  res.end(req.method==='HEAD'?undefined:contents)
})
server.listen(0,wifi.address)
await once(server,'listening')
const origin='http://'+wifi.address+':'+server.address().port
const url=origin+token
const timeout=setTimeout(()=>{server.close(); server.closeAllConnections()},expires-Date.now())
try {
  assert.match(await (await fetch(origin+'/')).text(), /输入取件码/)
  assert.equal((await fetch(origin+'/000000',{redirect:'manual'})).status,200)
  assert.equal((await fetch(origin+'/'+code)).url,url)
  assert.equal((await fetch(origin+'/?code='+code)).url,url)
  assert.equal((await fetch(url+'package.json')).status,404)
  assert.equal((await fetch(url)).status,200)
  const check=await fetch(url+filename)
  assert.equal(check.status,200)
  assert.equal(createHash('sha256').update(new Uint8Array(await check.arrayBuffer())).digest('hex'),checksum)
  const png=await QRCode.toBuffer(url,{errorCorrectionLevel:'M',scale:7,margin:4})
  mkdirSync('.android-build',{recursive:true})
  if(!process.argv.includes('--check')) writeFileSync('.android-build/安卓下载.png',png)
  const help=page(`<strong>慢慢说 · 安卓安装包</strong><h1>在手机浏览器输入</h1>
    <code style="font-size:19px">${origin}</code><h2>取件码　${code}</h2>
    <p>手机与 Mac 连接同一个可信 Wi-Fi，保持电脑唤醒。手机下载后打开 manmanshuo.apk。</p>
    <img alt="下载二维码" src="data:image/png;base64,${png.toString('base64')}">
    <p>北京时间 ${until} 前有效。关闭终端窗口会停止下载服务。</p>
    <small>也可以直接输入</small><br><code>${origin}/${code}</code>`)
  if(!process.argv.includes('--check')) writeFileSync('.android-build/安卓下载.html',help)
  console.log('已校验下载包，SHA-256',checksum)
  if(!process.argv.includes('--check')) console.log('手机浏览器地址',origin,'取件码',code,'，仅在同一 Wi-Fi 网段有效，截止北京时间',until,'。按 Control+C 提前结束。')
  if(process.argv.includes('--open')) execFileSync('/usr/bin/open',['.android-build/安卓下载.html'])
  if(process.argv.includes('--check')) {
    console.log('本机下载、校验和访问限制测试通过')
    clearTimeout(timeout); server.close()
  }
} catch(error) {
  clearTimeout(timeout); server.close(); throw error
}
