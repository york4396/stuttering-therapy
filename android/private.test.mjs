import test from 'node:test'
import assert from 'node:assert/strict'
import { validateRepo } from '../scripts/android-private.mjs'

test('publishing requires the same private repository, owner, id and admin permission', () => {
  const name = 'example/stuttering-therapy'
  const repo = { full_name:name, id:43, private:true, visibility:'private',permissions:{admin:true} }
  assert.doesNotThrow(()=>validateRepo(repo,name,43))
  for (const changed of [{private:false},{visibility:'public'},{visibility:'internal'},{archived:true},
      {permissions:{admin:false}},{fork:true},{full_name:'different/repo'},{id:44}]) {
    assert.throws(()=>validateRepo({...repo,...changed},name,43))
  }
})
