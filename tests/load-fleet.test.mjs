import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { Mesh, Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fleetSession } from '../src/vehicles/session.ts'
import { vehicleById } from '../src/vehicles/registry.ts'

function fixture(t) {
  const calls = [],
    events = [],
    released = []
  const { kater } = vehicleById
  t.mock.method(console, 'warn', () => {})
  t.mock.method(kater, 'createRig', () => ({}))
  t.mock.method(globalThis, 'fetch', async () => {
    const bytes = Promise.withResolvers()
    const parse = Promise.withResolvers()
    const wake = Promise.withResolvers()
    const scene = new Mesh()
    const map = new Texture()
    const n = calls.length
    scene.geometry.addEventListener('dispose', () => released.push('glb' + n))
    map.addEventListener('dispose', () => released.push('wake' + n))
    const model = { scene, animations: kater.clips.map((name) => ({ name })) }
    calls.push({ bytes, parse, wake, model, map })
    return { ok: true, arrayBuffer: () => bytes.promise }
  })
  const parser = t.mock.method(GLTFLoader.prototype, 'parseAsync', (bytes) => bytes.parse.promise)
  const loadWake = t.mock.fn(() => calls.at(-1).wake.promise)
  const session = fleetSession({
    loadWake,
    mount: (car) => ({ ...car, dispose() {} }),
    selected: (id, success) => events.push([id, success]),
  })
  async function start() {
    const job = session.select('kater')
    await flush()
    assert.equal(loadWake.mock.callCount(), calls.length, 'След запрошен до поступления GLB')
    return { ...calls.at(-1), job }
  }
  return { session, start, calls, parser, events, released }
}

test('Катер и след разделяют одну загрузку при отмене и повторном выборе до ответа', async (t) => {
  const { session, start, calls, events, released } = fixture(t)
  const a = await start()
  session.select()
  assert.equal(session.select('kater'), a.job)
  a.bytes.resolve(a)
  a.parse.resolve(a.model)
  await flush()
  assert.deepEqual(events, [])
  assert.equal(session.select('kater'), a.job)
  assert.equal(calls.length, 1)
  a.wake.resolve(a.map)
  await a.job
  assert.deepEqual(events, [['kater', true]])
  assert.equal(session.vehicles.kater.wakeMap, a.map)
  session.dispose()
  session.dispose()
  assert.deepEqual(released.sort(), ['glb0', 'wake0'])
})

test('Отказ GLB до ответа следа допускает немедленный повтор, поздняя карта освобождается', async (t) => {
  const { session, start, events, released } = fixture(t)
  const a = await start()
  a.bytes.reject(Error('503'))
  await a.job
  assert.deepEqual(events, [['kater', false]])
  const b = await start()
  b.wake.resolve(b.map)
  b.bytes.resolve(b)
  b.parse.resolve(b.model)
  await b.job
  a.wake.resolve(a.map)
  await flush()
  assert.deepEqual(released, ['wake0'])
  assert.deepEqual(events, [
    ['kater', false],
    ['kater', true],
  ])
  assert.equal(session.vehicles.kater.wakeMap, b.map)
  session.dispose()
})

test('Ошибка привязки освобождает и сцену, и уже готовый след', async (t) => {
  const { start, events, released } = fixture(t)
  const a = await start()
  a.wake.resolve(a.map)
  a.bytes.resolve(a)
  a.parse.resolve({ ...a.model, animations: [] })
  await a.job
  assert.deepEqual(events, [['kater', false]])
  assert.deepEqual(released.sort(), ['glb0', 'wake0'])
})

for (const early of [false, true]) {
  test(
    'Отказ следа ' + (early ? 'во время разбора' : 'после привязки') + ' освобождает GLB',
    async (t) => {
      const { start, events, released, parser } = fixture(t)
      const a = await start()
      a.bytes.resolve(a)
      if (!early) a.parse.resolve(a.model)
      await flush()
      assert.equal(parser.mock.callCount(), 1)
      a.wake.reject(Error('503'))
      await a.job
      assert.deepEqual(events, [['kater', false]])
      if (early) a.parse.resolve(a.model)
      await flush()
      assert.deepEqual(released, ['glb0'])
    },
  )
}

for (const action of ['select', 'dispose']) {
  test(
    (action === 'select' ? 'Отмена' : 'Выгрузка') + ' до конца сети пропускает разбор GLB',
    async (t) => {
      const { session, start, events, released, parser } = fixture(t)
      const a = await start()
      session[action]()
      a.wake.resolve(a.map)
      a.bytes.resolve(a)
      await a.job
      assert.equal(parser.mock.callCount(), 0)
      assert.deepEqual(events, [])
      assert.deepEqual(released, ['wake0'])
    },
  )
}

test('После отказа следа старый GLB не разбирается даже при новом выборе катера', async (t) => {
  const { session, start, events, parser } = fixture(t)
  const a = await start()
  a.wake.reject(Error('503'))
  await a.job
  const b = await start()
  a.bytes.resolve(a)
  await flush()
  assert.equal(parser.mock.callCount(), 0)
  b.bytes.resolve(b)
  b.parse.resolve(b.model)
  b.wake.resolve(b.map)
  await b.job
  assert.deepEqual(events, [
    ['kater', false],
    ['kater', true],
  ])
  assert.equal(session.vehicles.kater.group, b.model.scene)
  session.dispose()
})

test('Выгрузка во время ожидания следа освобождает оба результата без монтажа', async (t) => {
  const { session, start, events, released } = fixture(t)
  const a = await start()
  a.bytes.resolve(a)
  a.parse.resolve(a.model)
  await flush()
  session.dispose()
  a.wake.resolve(a.map)
  await a.job
  assert.deepEqual(session.vehicles, {})
  assert.deepEqual(events, [])
  assert.deepEqual(released.sort(), ['glb0', 'wake0'])
})
