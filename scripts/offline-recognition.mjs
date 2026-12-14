// Verified upstream artifacts stay in the ignored build cache. No runtime downloads.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const cache = fileURLToPath(new URL('../.android-build/voice/',import.meta.url))
mkdirSync(cache,{recursive:true})
process.chdir(cache)
const valid = (file,digest) => existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex') === digest
function fetchAsset(tag, file, digest) {
  if (valid(file,digest)) return
  const url = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/'+tag+'/'+file
  execFileSync('curl',['-fsSL','--retry','3','--max-time','600',url,'-o',file+'.part'],{stdio:'inherit'})
  if (!valid(file+'.part',digest)) throw new Error('离线识别资源校验失败 '+file)
  renameSync(file+'.part',file)
}
fetchAsset('v2.0.3','sherpa-onnx-static-link-onnxruntime-2.0.3.aar','7744a3a8f08f017d59c2d8ed8d9b700345561f5abe9f4e06dc6eaef3a0b977b4')
const model = 'sherpa-onnx-zipformer-ctc-small-zh-int8-2025-07-16'
fetchAsset('asr-models',model+'.tar.bz2','6a71c0cc442ba85ac1455ca23e4561e2a1ef18e55269a184a649d54e9cd0524c')
const files = ['model.int8.onnx','tokens.txt']
execFileSync('tar',['-xjf',model+'.tar.bz2',...files.map(f=>model+'/'+f)])
mkdirSync('recognition/asr',{recursive:true})
for (const file of files) copyFileSync(model+'/'+file, 'recognition/asr/'+file)
