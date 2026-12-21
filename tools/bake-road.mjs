import { atlasBytes } from '../src/world/masks.ts'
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
    const world = await route([new Texture(), new Texture(), new Texture()])
    for (const mask of world.masks) {
      const { data: source, width, height } = mask.image
      if (width % 2 || height % 2) throw Error('Размеры карты должны быть чётными')
      const data = new Uint8Array(source.length / 4)
      let dest = 0
      for (let y = 0; y < height; y += 2)
        for (let x = 0; x < width; x += 2) {
          const i = y * width + x
          data[dest++] =
            (source[i] + source[i + 1] + source[i + width] + source[i + width + 1] + 2) >> 2
        }
      let binary = ''
      for (let i = 0; i < data.length; i += 32768)
        binary += String.fromCharCode(...data.subarray(i, i + 32768))
      await window.saveMask(btoa(binary))
    }
    world.dispose()
  })
  if (parts.length !== sectors.length * 3 + 1)
    throw Error('Ожидались три карты на плиту и карта парка')
  const bytes = Buffer.concat(parts)
  if (bytes.length !== atlasBytes) throw Error('Размер атласа расходится с загрузчиком')
  const compressed = gzipSync(bytes, { level: 9 })
  await writeFile('assets/environment/road-shadows.bin', compressed)
  console.log(parts.length, 'masks, compressed bytes:', compressed.length)
} finally {
  await browser?.close()
  await vite.close()
}
