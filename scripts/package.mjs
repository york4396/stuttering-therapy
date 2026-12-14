import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'

// Precache just the static build, with a new cache name for each change.
const dist = name => readFileSync('dist/' + name)
const files = readdirSync('dist', {recursive: true,withFileTypes: true}).filter(f => f.isFile() && f.name !== 'sw.js')
  .map(f => (f.parentPath === 'dist' ? '' : f.parentPath.slice(5) + '/') + f.name)
const hash = createHash('sha256')
files.forEach(f => hash.update(f).update(dist(f)))
const cache = 'manmanshuo-' + hash.digest('hex').slice(0, 16)
writeFileSync('dist/sw.js', `const cacheName = '${cache}'
const files = ${JSON.stringify(files.map(f => './' + f))}
self.addEventListener('install', e => {
  e.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting()))
})
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('manmanshuo-') && k !== cacheName).map(k => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  const key = e.request.mode === 'navigate' ? './index.html' : e.request
  e.respondWith(caches.open(cacheName).then(cache => cache.match(key, {ignoreVary: true})).then(cached => cached || fetch(e.request)))
})
`)

// A single local file avoids any server requirement or additional runtime downloads.
const uri = name => 'data:image/' + (name.endsWith('.svg') ? 'svg+xml' : 'png') + ';base64,' + dist(name).toString('base64')
const template = dist('index.html').toString()
const js = dist(template.match(/src="\.\/(assets\/[^"]+.js)"/)[1]).toString()
  .replaceAll('./logo.svg',uri('logo.svg')).replaceAll(/<\/script/gi,'<\\/script')
const css = dist(template.match(/href="\.\/(assets\/[^"]+.css)"/)[1]).toString()
  .replaceAll('../lake.png',uri('lake.png')).replaceAll('../spots.svg',uri('spots.svg'))
const standalone = template.replace(/<link rel="(manifest|apple-touch-icon)"[^>]+>/g,'')
  .replace('./logo.svg',uri('logo.svg'))
  .replace(/<script [^>]+><\/script>/,'')
  .replace(/<link rel="stylesheet" [^>]+>/,() => '<style>' + css + '</style>')
  .replace('</body>', () => '<script type="module">' + js + '</script></body>')
writeFileSync('慢慢说.html',standalone)
