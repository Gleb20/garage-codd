import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export function version(kind) {
  const files = ['protocol', 'server', 'validate', kind]
  if (kind !== 'start') files.push('memory')
  if (kind === 'drive') files.push('trace')
  const h = createHash('sha256')
  for (const name of files) h.update(readFileSync(new URL(name + '.mjs', import.meta.url)))
  return h.digest('hex')
}

export function conditions(manifest) {
  let browser, gpu
  return ({ meta, data }, expected) => {
    for (const [k, v] of Object.entries(expected)) assert.equal(meta[k], v, k)
    assert.equal(meta.power, manifest.power)
    assert.equal(meta.version, manifest.versions[expected.kind])
    assert.equal(
      meta.build,
      createHash('sha256').update(JSON.stringify(manifest.files[meta.side])).digest('hex'),
    )
    assert(meta.browser)
    browser ??= meta.browser
    assert.equal(meta.browser, browser)
    const { mobile, dpr, kind } = meta
    const ratio = Math.min(1.6, dpr)
    const buffer = (mobile ? [390, 844] : [1366, 820]).map((v) => Math.floor(v * ratio))
    for (const r of kind === 'start' ? [data.cold, data.warm] : [data]) {
      if (gpu === undefined) gpu = r.gpu
      assert.equal(r.gpu, gpu)
      assert.equal(r.deviceDpr, dpr)
      assert.deepEqual(r.buffer, buffer)
      if (kind !== 'start') assert.equal(r.renderDpr, ratio)
      else checkNetwork(r)
    }
  }
}

export function checkNetwork(r) {
  const paths = r.resources.map((e) => e.path).sort()
  assert.deepEqual(r.cdp.map(([path]) => path).sort(), paths, 'Незавершённый запрос')
  assert.deepEqual(
    r.cdp
      .filter(([, n]) => n > 0)
      .map(([path]) => path)
      .sort(),
    r.http.map((e) => e.path).sort(),
    'HTTP и CDP расходятся',
  )
  assert.equal(
    r.bodyBytes,
    r.http.reduce((s, e) => s + e.body, 0),
  )
  assert.equal(
    r.responseBytes,
    r.cdp.reduce((s, [, bytes]) => s + bytes, 0),
  )
  assert(r.responseBytes >= r.bodyBytes)
}
