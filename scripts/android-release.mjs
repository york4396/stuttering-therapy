// Publish a locally signed APK from the exact revision on GitHub's main branch.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'

const root = fileURLToPath(new URL('../',import.meta.url))
const project = JSON.parse(readFileSync(new URL('../android/repository.json',import.meta.url),'utf8'))
const asset = '.android-build/manmanshuo.apk'
const sdk = process.env.ANDROID_HOME || '.android-build/sdk'
function gh(...args) {
  return execFileSync('gh',args,{encoding:'utf8',timeout:600000,
    env:{...process.env,GH_HOST:'github.com',GH_PROMPT_DISABLED:'1'}}).trim()
}

export function validateRepo(repo, name, id) {
  if (repo.full_name !== name || repo.private !== false || repo.visibility !== 'public'
      || repo.archived || repo.fork || !repo.permissions?.admin || !Number.isSafeInteger(id)
      || repo.id !== id) {
    throw new Error('仓库身份、公开状态或管理权限不符合要求。已停止上传。')
  }
}

function revision() {
  const git = (...args) => execFileSync('git',args,{encoding:'utf8'}).trim()
  if (git('status','--porcelain')) throw new Error('请先将要发布的源码提交到项目仓库，再发布对应的 APK。')
  const commit = git('rev-parse','HEAD')
  const remote = gh('api','repos/'+project.name+'/git/ref/heads/main','--jq','.object.sha')
  if (remote !== commit) throw new Error('本地提交和 GitHub main 不一致，请先同步项目源码。')
  return commit
}

async function publish() {
  process.chdir(root)
  const {name,id} = project
  const verify = () => validateRepo(JSON.parse(gh('api','repos/'+name)),name,id)
  verify()
  const commit = revision()
  const api = 'https://api.github.com/repos/'+name+'/releases/latest'
  console.log('将向公开仓库 '+name+' 发布对应源码 '+commit.slice(0,8)+' 的签名 APK。')
  if (!process.argv.includes('--publish')) {
    const rl = createInterface({input:process.stdin,output:process.stdout})
    let confirm
    try { confirm=await rl.question('输入“发布”继续，直接回车取消：') } finally { rl.close() }
    if (confirm.trim() !== '发布') return
  }
  mkdirSync('.android-build',{recursive:true})
  const releases = JSON.parse(gh('release','list','--repo',name,'--json','tagName,isLatest','--limit','100'))
  let minimum = 1
  for (const release of releases) {
    const code = release.tagName.match(/^android-(\d+)$/)
    if (code) minimum = Math.max(minimum, Number(code[1]))
  }
  if (!existsSync('慢慢说.apk') && releases.some(r=>r.isLatest)) {
    gh('release','download','--repo',name,'--pattern','manmanshuo.apk','--output','慢慢说.apk')
  }
  execFileSync('npm',['run','android'],{stdio:'inherit',
    env:{...process.env,DIRECT_MIN_VERSION:String(minimum),DIRECT_OUTPUT:asset}})
  const manifest = execFileSync(sdk+'/build-tools/35.0.0/aapt2',['dump','badging',asset],{encoding:'utf8'})
  const match = manifest.match(/^package: name='local\.manmanshuo\.practice' versionCode='(\d+)' versionName='([^']+)'/)
  if (!match || Number(match[1]) <= minimum) throw new Error('安装包版本检查失败。')
  execFileSync(process.execPath, ['android/smoke.mjs',asset,api], {stdio:'inherit'})
  const sha = createHash('sha256').update(readFileSync(asset)).digest('hex')
  const tag = 'android-'+match[1]
  const download = 'https://github.com/'+name+'/releases/download/'+tag+'/manmanshuo.apk'
  const highlights = match[1]==='18' ? '逐篇校对 111 篇分句朗读和 12 篇古文的词组停顿。短组尽量保留完整词语，长组只合并相邻短组。不同手机离线打开时看到相同的分组。自然读和原有练习记录保持不变。\n\n'
    : match[1]==='17' ? '修复开启耳返并录音后，回听可能被媒体音量提示拦住的问题。回听时只播放录音，结束后恢复原来的耳返延迟。每天重新打乱朗读和对话的顺序，新增 18 组配套场景。「展开全文」移到了朗读框右上角。覆盖安装保留记录。\n\n'
    : match[1]==='16' ? '语音对话只使用 DeepSeek，移除了模式切换和录音区的重复提示。回复中断时可以直接重试，不会再插入预设问题。原有练习记录和密钥可继续使用。\n\n'
    : match[1]==='15' ? '语音识别和对话统一使用 DeepSeek，沿用已配置的密钥。点「发送」会将本段语音上传给 DeepSeek 转写，再根据在线对话文字回复，两项分别计费。覆盖安装会移除内置语音模型，首次打开新版会自动清理旧版千问模型、未完成的下载和模型缓存。断网时可用预设文字练习。朗读、录音回听和耳返仍可离线使用。请覆盖安装保留记录。\n\n'
    : match[1]==='14' ? '在线 AI 对话更主动了一点。没想好说什么时，AI 会顺着话题分享一个小细节或提个建议，减少连续追问。也修复了问句后面的回应被截掉、道别时又跳出预设问题的情况。覆盖安装保留练习记录和已配置的密钥。\n\n'
    : match[1]==='13' ? '在线 AI 对话改用 DeepSeek Flash。请在「设置 → 在线 AI 对话 → 配置密钥」粘贴自己的 DeepSeek API Key，验证一次即可。启用后按用量计费，发送时会将场景和在线对话文字交给 DeepSeek。语音识别仍在手机上完成，录音、笔记及之前的离线对话不会上传。未配置时可以继续用预设引导。覆盖安装保留原记录，应用会清理内部的旧千问模型。\n\n' : match[1]==='12' ? '语音对话会结合前几轮的内容接着聊，也能参考你后面的更正。返回朗读后可以继续原来的对话，重新开始或换场景会清空上下文。仍然使用原来的本机模型，无需重新下载。\n\n' : match[1]==='11' ? '今日练习移除了分数样式的步骤编号、顶部计时和暂停。语音对话可以返回原文再接着聊，去掉了「给点思路」。聊完点「完成练习」，感受和笔记仍可选填。语音输入在本机自动补常用中文标点，无需下载新模型。\n\n' : match[1]==='10' ? '分句朗读只留 2–3 字、7–8 字和自然读，切换时换一篇文章。语音对话取消角色和分组选项，说完点「发送」即可自动转写并发出。换组和多轮对话时耳返持续开启，切后台暂停收音和计时，回来接着练。未完成的进度和对话文字暂存在本机，保存或放弃后清除。\n\n' : match[1]==='9' ? '首页只需点一次开始，依次朗读、语音对话，最后统一回顾。古文短读、看图表达和生活实践移到练习库。耳返可独立开启，也能和录音同时使用。优先尝试耳机麦克风，显示实际输入来源，回放时自动增强偏轻的声音。朗读去掉逐组计时和改写入口，情景对话先说再校对，确认后发送。覆盖更新保留原有练习记录。\n\n' : match[1]==='8' ? '首页新增渐进练习，可以从短句、看图表达练到自然对话和生活实践。语音回答可以分段接着说，手机上的千问能根据上下文追问或回答。耳返默认关闭，只有主动选作对比并保存的录音才会留在本机。覆盖更新保留原有记录。\n\n' : match[1]==='7' ? '分句朗读支持逐步加长词组，93 篇文章已扩写。每一步都能录音、回听和重录。情景对话支持离线语音识别，可在手机内选装千问模型。旧记录会保留。\n\n' : ''
  const notes = highlights + '**[下载慢慢说 v'+match[2]+' 安卓安装包]('+download+')**\n\n请在手机上打开 manmanshuo.apk 安装。已安装旧版时请选择「更新」，保留原应用和数据。v1.1.3 及更早版本请先手动覆盖安装一次。之后点「设置 → 一键更新」，即可在应用内下载，再按安卓提示确认安装。\n\n[查看本版源码](https://github.com/'+name+'/tree/'+commit+')\n\nSHA-256 '+sha
  if (commit !== revision()) throw new Error('打包期间源码发生变化，请重新构建。')
  verify()
  gh('release','create',tag,asset,'--repo',name,'--target',commit,'--latest','--title','慢慢说 v'+match[2],'--notes',notes)
  const release = JSON.parse(gh('api','repos/'+name+'/releases/latest'))
  const apk = release.assets.find(entry=>entry.name==='manmanshuo.apk')
  const tagCommit = gh('api','repos/'+name+'/commits/'+tag,'--jq','.sha')
  if (release.tag_name !== tag || tagCommit !== commit || apk?.state !== 'uploaded' || apk.digest !== 'sha256:'+sha) {
    throw new Error('未核实最新版本、源码提交和服务器校验值，请检查公开仓库。')
  }
  copyFileSync(asset,'慢慢说.apk')
  console.log('已验证公开更新 v'+match[2]+'。手机可点「设置 → 一键更新」，首次安装请打开 '+download)
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  publish().catch(error=>{console.error(error.message); process.exitCode=1})
}
