import { test } from 'node:test'
import assert from 'node:assert/strict'
import { progress, readBytes, firstFrame } from '../src/rendering/progress.ts'

test('Байты взвешены по объёму, декодирование и монтаж не открывают управление', () => {
  const events = []
  const p = progress({ car: 600, sky: 300, shadows: 100 }, (percent, phase) =>
    events.push([percent, phase]),
  )
  const last = () => events.at(-1)
  assert.deepEqual(last(), [4, 'resources'])
  p.transfer('car', 0.5)
  assert.deepEqual(last(), [23, 'resources'])
  p.transfer('sky', 1)
  assert.deepEqual(last(), [43, 'resources'])
  p.transfer('car', 1)
  p.transfer('shadows', 1)
  assert.deepEqual(last(), [70, 'resources'])
  p.decoded('sky')
  p.decoded('shadows')
  p.mounted()
  p.prepared()
  p.frame()
  assert.deepEqual(last(), [79, 'resources'])
  p.decoded('car')
  assert.deepEqual(last(), [84, 'scene'])
  p.frame()
  assert.equal(last()[0], 84)
  p.section(0, 6)
  p.section(3, 6)
  p.section(2, 6)
  assert.deepEqual(last(), [87, 'scene'])
  p.section(5, 6)
  assert.deepEqual(last(), [89, 'scene'])
  p.road()
  assert.deepEqual(last(), [90, 'road'])
  p.mounted()
  assert.deepEqual(last(), [94, 'mounted'])
  p.lit()
  p.prepared()
  p.frame()
  assert.equal(last()[0], 94)
  p.uploaded()
  assert.deepEqual(last(), [95, 'mounted'])
  p.lit()
  p.uploaded()
  p.frame()
  assert.deepEqual(last(), [96, 'mounted'])
  p.prepared()
  assert.deepEqual(last(), [97, 'prepared'])
  p.frame()
  assert.deepEqual(last(), [100, 'frame'])
  assert.ok(events.every(([v], i) => Number.isInteger(v) && (!i || v > events[i - 1][0])))
})

test('Оборванный атлас и ?rebake — доля теней ждёт расчёта дороги', () => {
  for (const fraction of [0, 0.5, 1]) {
    const events = []
    const p = progress({ car: 100, shadows: 100 }, (v, k) => events.push([v, k]))
    p.transfer('shadows', fraction)
    p.transfer('car', 1)
    p.decoded('car')
    p.fallback()
    p.section(3, 6)
    assert.deepEqual(events.at(-1), [44 + Math.floor(33 * fraction), 'baking'])
    p.mounted()
    p.frame()
    assert.equal(events.at(-1)[1], 'baking')
    p.road()
    assert.deepEqual(events.at(-1), [90, 'road'])
  }
})

test('До конца ответа без размера или с HTTP-сжатием ресурс не засчитан', async () => {
  for (const headers of [
    {},
    { 'Content-Length': '8', 'Content-Encoding': 'gzip' },
    { 'Content-Length': '8' },
  ]) {
    const parts = []
    let stream
    const response = new Response(
      new ReadableStream({
        start(c) {
          stream = c
        },
      }),
      { headers },
    )
    const done = readBytes(response, (f) => parts.push(f))
    stream.enqueue(new Uint8Array(4))
    await new Promise(setImmediate)
    const known = Object.keys(headers).length === 1
    assert.deepEqual(parts, known ? [0.5] : [])
    stream.enqueue(new Uint8Array(4))
    stream.close()
    assert.equal((await done).byteLength, 8)
    assert.deepEqual(parts, known ? [0.5, 1] : [1])
  }
  await assert.rejects(readBytes(new Response('503', { status: 503 }), () => assert.fail()))
})

test('Только основной кадр в экран, с видимой машиной, один раз. Отмена снимает наблюдение', () => {
  const camera = {}
  let target = null,
    visible = false,
    calls = 0,
    prior = 0
  const gl = { getRenderTarget: () => target, getContext: () => ({ isContextLost: () => false }) }
  const previous = () => prior++
  const scene = { onAfterRender: previous }
  const watch = () =>
    firstFrame(
      scene,
      camera,
      gl,
      () => visible,
      () => calls++,
    )
  watch()()
  assert.equal(scene.onAfterRender, previous)
  const cancel = watch()
  const render = (view = camera) => scene.onAfterRender(gl, scene, view)
  render()
  visible = true
  render({})
  target = {}
  render()
  assert.equal(calls, 0)
  target = null
  render()
  render()
  cancel()
  assert.equal(calls, 1)
  assert.equal(prior, 5)
  assert.equal(scene.onAfterRender, previous)
})
