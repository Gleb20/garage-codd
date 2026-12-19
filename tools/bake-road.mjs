import { sectors } from '../src/world/ring.ts'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { gzipSync } from 'node:zlib'
import { writeFile } from 'node:fs/promises'

// Use the same geometry and canvas code as the ?rebake fallback. No WebGL required.
const vite = await createServer({
  server: { host: '127.0.0.1', port: 5294, hmr: false },
  logLevel: 'error',
})
let browser
try {
  await vite.listen()
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
  const page = await browser.newPage()
  const parts = []
  await page.exposeFunction('saveMask', (data) => parts.push(Buffer.from(data, 'base64')))
  const url = vite.resolvedUrls.local[0] + 'bake.html'
  await page.route(url, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto(url)
  await page.evaluate(async () => {
    const { route } = await import('/src/world/route.js')
    const { Texture } = await import('/node_modules/three/build/three.module.js')
    const world = route([new Texture(), new Texture(), new Texture()])
    for (const mask of world.masks) {
      const { data } = mask.image
      let binary = ''
      for (let i = 0; i < data.length; i += 32768)
        binary += String.fromCharCode(...data.subarray(i, i + 32768))
      await window.saveMask(btoa(binary))
    }
    world.dispose()
  })
  if (parts.length !== sectors.length * 3 + 1)
    throw Error('Ожидались три карты на плиту и карта парка')
  const compressed = gzipSync(Buffer.concat(parts), { level: 9 })
  await writeFile('assets/environment/road-shadows.bin', compressed)
  console.log(parts.length, 'masks, compressed bytes:', compressed.length)
} finally {
  await browser?.close()
  await vite.close()
}
