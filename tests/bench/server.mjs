import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
}
export function serve(root, responses) {
  return createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      const file = resolve(root, '.' + (path === '/' ? '/index.html' : path))
      if (!file.startsWith(root + sep)) throw Error()
      const bytes = await readFile(file)
      if (responses) {
        res.setHeader('Cache-Control', file.endsWith('.html') ? 'no-store' : 'public,max-age=3600')
        res.once('finish', () => responses.push({ path, body: bytes.length }))
      }
      res.writeHead(200, {
        'Content-Type': mime[extname(file)] || 'application/octet-stream',
        'Content-Length': bytes.length,
      })
      res.end(bytes)
    } catch {
      res.writeHead(404).end()
    }
  })
}
