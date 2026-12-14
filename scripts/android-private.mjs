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
  return execFileSync('gh',args,{encoding:'utf8',timeout:120000,
    env:{...process.env,GH_HOST:'github.com',GH_PROMPT_DISABLED:'1'}}).trim()
}

export function validateRepo(repo, name, id) {
  if (repo.full_name !== name || repo.private !== true || repo.visibility !== 'private'
      || repo.archived || repo.fork || !repo.permissions?.admin || !Number.isSafeInteger(id)
      || repo.id !== id) {
    throw new Error('仓库身份、私有状态或管理权限不符合要求。已停止上传。')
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
  const page = 'https://github.com/'+name+'/releases/latest'
  console.log('将向私有仓库 '+name+' 发布对应源码 '+commit.slice(0,8)+' 的签名 APK。')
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
  execFileSync(process.execPath, ['android/smoke.mjs',asset,page], {stdio:'inherit'})
  const sha = createHash('sha256').update(readFileSync(asset)).digest('hex')
  const tag = 'android-'+match[1]
  const download = 'https://github.com/'+name+'/releases/download/'+tag+'/manmanshuo.apk'
  const notes = '**[下载慢慢说 v'+match[2]+' 安卓安装包]('+download+')**\n\n请在手机上打开 manmanshuo.apk 安装。已安装旧版时请选择「更新」，保留原应用和数据。以后可在「设置 → 查看新版」返回最新发布页。\n\n[查看本版源码](https://github.com/'+name+'/tree/'+commit+')\n\nSHA-256 '+sha
  if (commit !== revision()) throw new Error('打包期间源码发生变化，请重新构建。')
  verify()
  gh('release','create',tag,asset,'--repo',name,'--target',commit,'--latest','--title','慢慢说 v'+match[2],'--notes',notes)
  const release = JSON.parse(gh('api','repos/'+name+'/releases/latest'))
  const apk = release.assets.find(entry=>entry.name==='manmanshuo.apk')
  const tagCommit = gh('api','repos/'+name+'/commits/'+tag,'--jq','.sha')
  if (release.tag_name !== tag || tagCommit !== commit || apk?.state !== 'uploaded' || apk.digest !== 'sha256:'+sha) {
    throw new Error('未核实最新版本、源码提交和服务器校验值，请检查私有仓库。')
  }
  copyFileSync(asset,'慢慢说.apk')
  console.log('已验证私有更新 v'+match[2]+'。请在手机浏览器登录有权访问的账号，打开 '+page)
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  publish().catch(error=>{console.error(error.message); process.exitCode=1})
}
