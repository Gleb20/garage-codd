import { version, conditions } from './validate.mjs'
import { chromium } from 'playwright'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { serve } from './server.mjs'
import { opening } from './start.mjs'

const seed = 2206001
const chrome = {
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=metal', '--disk-cache-size=268435456'],
}
const power = () =>
  process.platform === 'darwin'
    ? execFileSync('pmset', ['-g', 'batt'], { encoding: 'utf8' }).split('\n')[0]
    : process.env.GARAGE_POWER
const network = {
  offline: false,
  latency: 40,
  downloadThroughput: 12500000,
  uploadThroughput: 1250000,
}
function manifest(dir) {
  return Object.fromEntries(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => {
        const file = resolve(f.parentPath, f.name)
        const b = readFileSync(file)
        return [
          file.slice(resolve(dir).length + 1),
          { bytes: b.length, sha256: createHash('sha256').update(b).digest('hex') },
        ]
      })
      .sort(([a], [b]) => a.localeCompare(b)),
  )
}
function layout(mobile, dpr) {
  return {
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 820 },
    deviceScaleFactor: dpr,
    isMobile: mobile,
    hasTouch: mobile,
  }
}
function random(seed) {
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
async function run(kind, root, config, dir) {
  const responses = [],
    errors = []
  const server = serve(resolve(root), responses)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port + '/'
  const { mobile, dpr, limited } = config
  const context = await chromium.launchPersistentContext('', { ...chrome, ...layout(mobile, dpr) })
  try {
    const page = context.pages()[0]
    page.setDefaultTimeout(60000)
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => {
      if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID_/.test(m.text()))
        errors.push(m.text().slice(0, 500))
    })
    await page.addInitScript(random, seed)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Network.enable')
    if (limited) await cdp.send('Network.emulateNetworkConditions', network)
    const meta = {
      ...config,
      browser: context.browser().version(),
      power: power(),
      date: new Date().toISOString(),
    }
    let data
    if (kind === 'start') data = await opening(page, url, responses, cdp)
    else if (kind === 'drive') data = await (await import('./drive.mjs')).drive(page, url, mobile)
    else data = await (await import('./frames.mjs')).frames(page, url, dir, mobile)
    assert.deepEqual(errors, [])
    assert.equal(power(), meta.power)
    return { meta, data }
  } finally {
    await context.close()
    server.close()
  }
}

export async function protocol(a, b, out, part = 'all') {
  assert(
    a && b && out && ['all', 'start', 'drive', 'frames', 'report'].includes(part),
    '--protocol A B output [start|drive|frames|report]',
  )
  const paths = { A: a, B: b }
  const kinds = ['start', 'drive', 'frames']
  const files = () => ({ A: manifest(a), B: manifest(b) })
  const meta = {
    files: files(),
    seed,
    network,
    chrome,
    power: power(),
    cpu: os.cpus()[0].model,
    os: os.version().split(':')[0],
    node: process.version,
  }
  assert(meta.power, 'Задайте GARAGE_POWER')
  assert(meta.files.A['index.html'] && meta.files.B['index.html'])
  const save = (file, data) =>
    writeFileSync(file, JSON.stringify(data, null, data.data?.phases ? 0 : 2) + '\n', {
      flag: 'wx',
    })
  mkdirSync(out, { recursive: true })
  const header = out + '/manifest.json'
  if (existsSync(header)) {
    const { versions, ...old } = JSON.parse(readFileSync(header))
    assert.deepEqual(old, meta, 'Условия изменились, нужен новый каталог')
    meta.versions = versions
  } else meta.versions = {}
  const validate = conditions(meta)
  for (const kind of kinds) {
    const selected = part === 'all' || part === kind
    if (!selected && !meta.versions[kind]) continue
    if (!meta.versions[kind]) {
      meta.versions[kind] = version(kind)
      writeFileSync(header, JSON.stringify(meta, null, 2) + '\n')
    }
    assert.equal(version(kind), meta.versions[kind], 'Изменился измеритель ' + kind)
    for (let pair = 1; pair <= (kind === 'frames' ? 1 : 5); pair++)
      for (const mobile of [false, true])
        for (const dpr of [1, 2])
          for (const limited of kind === 'start' ? [false, true] : [false])
            for (const side of pair % 2 ? ['A', 'B'] : ['B', 'A']) {
              const config = {
                kind,
                pair,
                mobile,
                dpr,
                limited,
                side,
                version: meta.versions[kind],
                build: createHash('sha256').update(JSON.stringify(meta.files[side])).digest('hex'),
              }
              const id = [
                kind,
                mobile ? 'portrait' : 'desktop',
                dpr,
                limited ? 'limited' : 'local',
                pair,
                side,
              ].join('-')
              const dir = out + '/' + id
              if (existsSync(dir + '.json')) {
                validate(JSON.parse(readFileSync(dir + '.json')), config)
                continue
              }
              if (!selected) continue
              console.log(new Date().toISOString(), id)
              const result = await run(kind, paths[side], config, dir)
              validate(result, config)
              save(dir + '.json', result)
            }
  }
  for (const [kind, v] of Object.entries(meta.versions)) assert.equal(version(kind), v)
  assert.deepEqual(files(), meta.files)
  if (part === 'report' || part === 'all') await (await import('./report.mjs')).report(out)
}
