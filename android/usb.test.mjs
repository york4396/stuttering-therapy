import test from 'node:test'
import assert from 'node:assert/strict'
import { updateUsb } from '../scripts/android-usb.mjs'

function simulation({device='device',installed=true,packageId='local.manmanshuo.practice',version=6,success=true,change=true,failedBuild=false}={}) {
  const installs = []
  const run = (cmd, args, env) => {
    if (args[0]==='-d') return args[1]==='get-serialno'?'SERIAL':device
    if (cmd==='npm') {
      assert.deepEqual(args,['run','android'])
      assert.equal(env.DIRECT_MIN_VERSION,'5')
      if (failedBuild) throw new Error('compile error')
      return ''
    }
    if (cmd.endsWith('/aapt2')) return "package: name='"+packageId+"' versionCode='"+version+"' versionName='1.1.4'"
    assert.deepEqual(args.slice(0,2),['-s','SERIAL'])
    if (args[2]==='install') {
      installs.push(args.slice(2))
      return success?'Performing Streamed Install\nSuccess':'Failure'
    }
    assert.equal(args[2],'shell')
    if (args[3]==='pm') return installed?'package:/data/app/example/base.apk':''
    if (args[3]==='dumpsys') return 'Package [local.manmanshuo.practice]\n versionCode='+(change&&installs.length?version:5)
    throw new Error('unexpected command')
  }
  return {go:()=>updateUsb(run),installs}
}
test('only update existing install and verify the new version',()=>{
  const testRun = simulation()
  testRun.go()
  assert.deepEqual(testRun.installs,[['install','-r','慢慢说.apk']])
})
test('no install on unauthorized device, missing app, different package, downgrade, build failure',()=>{
  for (const options of [{device:'unauthorized'},{installed:false},{packageId:'example.play'},{version:4},{failedBuild:true}]) {
    const testRun = simulation(options)
    assert.throws(testRun.go)
    assert.deepEqual(testRun.installs,[])
  }
})
test('never uninstall or clear data if the system refuses an update or verification fails',()=>{
  for (const options of [{success:false},{change:false}]) {
    const testRun = simulation(options)
    assert.throws(testRun.go)
    assert.deepEqual(testRun.installs,[['install','-r','慢慢说.apk']])
  }
})
