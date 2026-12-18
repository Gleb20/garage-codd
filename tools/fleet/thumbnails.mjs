import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { createServer } from 'vite'
import { fleet } from '../../src/vehicles/registry.ts'

// Студия живёт только в инструменте. В каталог попадают готовые WebP.
const output = process.argv[2] || '.cache/fleet/thumbnails'
await mkdir(output, { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome' })
  for (const { id } of fleet) {
    const page = await browser.newPage()
    await page.route('**/studio.html', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
    )
    await page.goto(server.resolvedUrls.local[0] + 'studio.html')
    const png = await page.evaluate(async (id) => {
      const { render } = await import('/tools/fleet/studio.js')
      return render(id)
    }, id)
    const result = await sharp(Buffer.from(png.split(',')[1], 'base64'))
      .resize(640, 384)
      .webp({ quality: 90, effort: 6, smartSubsample: true })
      .toFile(join(output, id + '.webp'))
    console.log(id, result.size)
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
