import test from 'node:test'
import assert from 'node:assert/strict'
import { compare, phaseStats, resourceKey, pairedMetrics } from './bench/stats.mjs'
import { runInNewContext } from 'node:vm'
import { instrumentation } from './bench/memory.mjs'
import { observe } from './bench/trace.mjs'
import { checkNetwork, conditions } from './bench/validate.mjs'
import { createHash } from 'node:crypto'

test('22F · направление, разброс A и минимум четыре парных выигрыша', () => {
  const base = [99, 100, 101, 100, 100]
  const fast = compare(base, [91, 92, 93, 92, 109])
  assert.equal(fast.wins, 4)
  assert.equal(fast.changePct, -8)
  assert.equal(fast.candidate, true)
  assert.equal(compare(base, [98, 99, 100, 99, 99]).wins, 0)
  assert.equal(compare(base, [97, 97, 97, 97, 97]).candidate, false)
  assert.equal(compare(base, [93, 93, 93, 108, 109]).candidate, false)
  assert.equal(compare(base, [108, 108, 108, 108, 108], true).candidate, true)
  assert.equal(compare([0, 0, 0, 0, 0], base).changePct, null)
  assert.throws(() => compare([1, 1], [0, 0]))
})

test('22F · неполный таймер GPU не превращается в ускорение', () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({
    raf: i === 19 ? 40 : 10,
    submit: 12,
    cpu: 2,
    gpu: null,
    parts: {},
    passes: 1,
    calls: 2,
    tris: 3,
    mib: 4,
    textures: 5,
    programs: 6,
  }))
  const result = phaseStats(rows)
  assert.equal(result.rafP95, 10)
  assert.equal(result.rafMax, 40)
  assert.equal(result.fps, 20000 / 230)
  assert.equal(result.gpuP50, null)
  rows[0].gpu = 3
  assert.equal(phaseStats(rows).gpuP50, null)
})

test('22F · в отчёте видны односторонние метрики и полнота выборки', () => {
  const series = {
    A: Array(5).fill({ day: { frames: 60, gpuSamples: 60, old: 1 } }),
    B: Array(5).fill({ day: { frames: 30, gpuSamples: 30, added: 1 } }),
  }
  const m = pairedMetrics(series, 'day')
  for (const name of ['frames', 'gpuSamples', 'old', 'added'])
    assert.equal(m[name].candidate, false)
  assert.equal(m.added.A, null)
  assert.equal(m.old.B, null)
  assert.equal(resourceKey('/assets/road-shadows-B99spXaO.bin'), '/assets/road-shadows.bin')
  assert.equal(resourceKey('/assets/road-shadows-A_b-xxxO.bin'), '/assets/road-shadows.bin')
  assert.equal(resourceKey('/route/asphalt_nor_gl.jpg'), '/route/asphalt_nor_gl.jpg')
})

test('22F · завершённые ответы и чтение из кеша', () => {
  const r = {
    http: [{ path: '/', body: 100 }],
    resources: [{ path: '/' }, { path: '/a' }],
    cdp: [
      ['/', 240],
      ['/a', 0],
    ],
    bodyBytes: 100,
    responseBytes: 240,
  }
  checkNetwork(r)
  assert.throws(() => checkNetwork({ ...r, cdp: [['/', 240]] }))
  assert.throws(() => checkNetwork({ ...r, http: [] }))
})

test('22F · грани, явные уровни и повторный generateMipmap без двойного учёта', () => {
  class GL {
    activeTexture() {}
    bindTexture() {}
    texStorage2D() {}
    texImage2D() {}
    generateMipmap() {}
    deleteTexture() {}
  }
  Object.assign(GL.prototype, {
    TEXTURE0: 10,
    TEXTURE_2D: 11,
    TEXTURE_CUBE_MAP: 12,
    TEXTURE_CUBE_MAP_POSITIVE_X: 13,
    RGBA8: 14,
  })
  const gl = new GL(),
    window = {},
    cube = {}
  runInNewContext('(' + instrumentation + ')(true)', { window, WebGL2RenderingContext: GL })
  const bytes = () => window.bench.memory().estimatedMiB * 2 ** 20
  gl.bindTexture(12, cube)
  for (let i = 0; i < 6; i++) gl.texImage2D(13 + i, 0, 14, 4, 4, 0, 1, 1, null)
  assert.equal(bytes(), 384)
  gl.texImage2D(13, 1, 14, 2, 2, 0, 1, 1, null)
  assert.equal(bytes(), 400)
  gl.generateMipmap(12)
  gl.generateMipmap(12)
  assert.equal(bytes(), 504)
  assert.equal(window.bench.memory().legacyMiB * 2 ** 20, 384)
  gl.deleteTexture(cube)
  assert.equal(bytes(), 0)
  gl.bindTexture(12, {})
  gl.texStorage2D(12, 2, 14, 4, 4)
  gl.generateMipmap(12)
  assert.equal(bytes(), 480)
})

test('22F · назначение куба сохраняется при смене разрешения', async () => {
  const scene = {},
    camera = {},
    target = { isWebGLCubeRenderTarget: true, width: 128 }
  let rt = null
  const gl = {
    getContext: () => ({ getExtension: () => null, isContextLost: () => false }),
    getRenderTarget: () => rt,
    info: { render: { calls: 0, triangles: 0 }, programs: [], memory: {}, reset() {} },
    render() {
      this.info.render.calls++
    },
    getPixelRatio: () => 1,
  }
  const mirror = {
    update() {
      rt = target
      gl.render(scene, {})
      rt = null
    },
  }
  const api = {
    gl,
    camera,
    scene,
    mirror,
    roadScene: {},
    sim: { road: {} },
    environment: { light: {}, weather: {} },
    GLTFLoader: class {},
  }
  const window = {}
  runInNewContext('(' + observe + ')()', {
    window,
    inspectPoer: api,
    bench: { memory: () => ({}) },
    performance,
    probe: { raf: 1 },
    devicePixelRatio: 1,
  })
  window.markPhase('test')
  mirror.update()
  rt = target
  gl.render(scene, {})
  rt = null
  gl.render(scene, camera)
  const [f] = (await window.endTrace()).phases.test
  assert.equal(f.parts.mirror.calls, 1)
  assert.equal(f.parts.probe.calls, 1)
  assert.equal(f.parts.screen.calls, 1)
  assert.equal(f.gpu, null)
})

test('22F · возобновление сравнивает датчик, сборку, графический режим и геометрию кадра', () => {
  const validate = conditions({ power: 'AC', versions: { frames: '1' }, files: { A: {} } })
  const meta = {
    kind: 'frames',
    side: 'A',
    browser: '123',
    power: 'AC',
    version: '1',
    mobile: true,
    dpr: 2,
    build: createHash('sha256').update('{}').digest('hex'),
  }
  const data = { gpu: 'Metal', deviceDpr: 2, renderDpr: 1.6, buffer: [624, 1350] }
  const expected = { kind: 'frames', side: 'A' }
  validate({ meta, data }, expected)
  for (const other of [{ browser: '124' }, { version: '2' }, { power: 'battery' }, { build: '0' }])
    assert.throws(() => validate({ meta: { ...meta, ...other }, data }, expected))
  for (const other of [{ gpu: 'Software' }, { renderDpr: 2 }, { buffer: [780, 1688] }])
    assert.throws(() => validate({ meta, data: { ...data, ...other } }, expected))
})

test('22F · даже при превышении порога одинаковая поставка остаётся контролем шума', () => {
  const series = {
    A: Array(5).fill({ day: { cpuP95: 20 } }),
    B: Array(5).fill({ day: { cpuP95: 18 } }),
  }
  const result = pairedMetrics(series, 'day', true).cpuP95
  assert.equal(result.noiseThreshold, true)
  assert.equal(result.candidate, false)
  assert.equal(pairedMetrics(series, 'day', false).cpuP95.candidate, true)
})
