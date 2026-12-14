// Only replace an existing, signed direct install on one authorized USB phone.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageId = 'local.manmanshuo.practice'
const apk = '慢慢说.apk'
const root = fileURLToPath(new URL('../', import.meta.url))
const sdk = process.env.ANDROID_HOME || join(root,'.android-build/sdk')
const adb = join(sdk,'platform-tools/adb')
const aapt = join(sdk,'build-tools/35.0.0/aapt2')

function execute(cmd, args, env = {}) {
  return execFileSync(cmd,args,{
    cwd:root, encoding:'utf8', env:{...process.env, ...env},
    stdio:['ignore','pipe','pipe'],maxBuffer:8e6, timeout:240000
  }).trim()
}

export function updateUsb(run = execute) {
  let serial
  try {
    serial = run(adb,['-d','get-serialno'])
    if (!serial || serial === 'unknown' || run(adb,['-d','get-state']) !== 'device') throw new Error()
  } catch {
    throw new Error('请用数据线连接一台安卓手机。解锁后，在开发者选项中开启 USB 调试，只授权你信任的这台 Mac，然后重试。')
  }
  const phone = (...args) => run(adb,['-s',serial,...args])
  function installedVersion() {
    const info = phone('shell','dumpsys','package',packageId)
    const code = info.match(/\bversionCode=(\d+)\b/)?.[1]
    if (!code || !info.includes('Package ['+packageId+']')) {
      throw new Error('未找到原版「慢慢说」或无法确认版本。已停止，请检查是否装在这台手机上。')
    }
    return Number(code)
  }
  if (!phone('shell','pm','path','--user','current',packageId).includes('package:')) {
    throw new Error('当前用户未安装原版「慢慢说」，已停止。')
  }
  const current = installedVersion()
  console.log('已连接手机。正在打包并检查签名、数据兼容性…')
  try {
    run('npm',['run','android'],{DIRECT_MIN_VERSION:String(current), DIRECT_OUTPUT:apk})
  } catch (e) {
    throw new Error('构建或升级检查失败，未安装。\n'+String(e.stderr || e.stdout || e.message).slice(-1000))
  }
  const manifest = run(aapt,['dump','badging',apk])
  const next = manifest.match(/^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/)
  if (next?.[1] !== packageId || Number(next[2]) <= current) {
    throw new Error('应用标识或版本号异常，未安装。')
  }
  if (installedVersion() !== current) throw new Error('手机上的版本已变化，请重新运行。')
  console.log('准备覆盖升级到 v'+next[3]+'。请留意手机上的系统确认提示。')
  try {
    if (!/\bSuccess\b/.test(phone('install','-r',apk))) throw new Error()
  } catch {
    throw new Error('安卓系统未能确认安装成功。请保留原应用，检查手机上的提示，不要卸载或清除数据。')
  }
  if (installedVersion() !== Number(next[2])) throw new Error('无法确认更新后的版本，请在手机设置中核对。')
  console.log('手机已更新到 v'+next[3]+'。请打开「慢慢说」查看练习记录。可以断开数据线并关闭 USB 调试。')
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (!existsSync(adb)) throw new Error('请先安装官方 Android SDK Platform-Tools 并设置 ANDROID_HOME。')
    if (!existsSync(join(root,apk))) throw new Error('缺少原版 APK，无法进行升级检查。')
    updateUsb()
  } catch (e) {
    console.error(e.message)
    process.exitCode=1
  }
}
