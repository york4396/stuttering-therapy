// Verified upstream artifacts stay in the ignored build cache. No runtime downloads.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const cache = fileURLToPath(new URL('../.android-build/voice/',import.meta.url))
mkdirSync(cache,{recursive:true})
process.chdir(cache)
const valid = (file,digest) => existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex') === digest
function fetchAsset(tag, file, digest) {
  if (valid(file,digest)) return
  const url = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/'+tag+'/'+file
  execFileSync('curl',['-fsSL','--retry','3','--max-time','600',url,'-o',file+'.part'],{stdio:'inherit'})
  if (!valid(file+'.part',digest)) throw new Error('离线朗读资源校验失败 '+file)
  renameSync(file+'.part',file)
}
const voice = 'vits-piper-zh_CN-xiao_ya-medium-int8'
fetchAsset('v2.0.3','sherpa-onnx-static-link-onnxruntime-2.0.3.aar','7744a3a8f08f017d59c2d8ed8d9b700345561f5abe9f4e06dc6eaef3a0b977b4')
fetchAsset('tts-models',voice+'.tar.bz2','eab027e194e70289233cf12308373611fa4e2e96ef2d97354ef433ab663d831f')
const files = ['zh_CN-xiao_ya-medium.onnx','lexicon.txt','tokens.txt','date.fst','number.fst','phone.fst','MODEL_CARD']
execFileSync('tar',['-xjf',voice+'.tar.bz2',...files.map(f=>voice+'/'+f)])
mkdirSync('assets/mandarin',{recursive:true})
for (const file of files) copyFileSync(voice+'/'+file, 'assets/mandarin/'+file)
// 一 has a rising tone before 套. The upstream single-character default is fourth tone.
appendFileSync('assets/mandarin/lexicon.txt','一套 y i 2 _ t ao 4 _\n')
