import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, MeshStandardMaterial, Texture } from 'three'
import { fleetSession } from '../src/vehicles/session.ts'
import { mountVehicle } from '../src/rendering/vehicleEffects.js'
import { reflections } from '../src/rendering/reflections.js'
import { underpass } from '../src/world/shadow.js'
import { vehicleById } from '../src/vehicles/registry.ts'

function fixture(prepare) {
  const calls = [],
    events = [],
    disposed = []
  const parent = new Group()
  const road = underpass()
  const mirror = reflections({}, {}, parent)
  const shadow = new Texture()
  shadow.addEventListener('dispose', () => assert.fail('Shared shadow freed with a car'))
  function model(id) {
    const group = new Group()
    const texture = new Texture({ close: () => disposed.push(id + '-bitmap') })
    const mat = new MeshStandardMaterial({ name: 'Patrol vinyl', map: texture })
    const original = [mat.customProgramCacheKey, mat.onBeforeCompile]
    const mesh = new Mesh(undefined, mat)
    mesh.name = 'Fairlead'
    mesh.castShadow = true
    group.add(mesh, mesh.clone())
    let released = false
    mat.addEventListener('dispose', () => {
      released = true
    })
    for (const resource of [mat, mesh.geometry, texture])
      resource.addEventListener('dispose', () => disposed.push(id))
    return {
      group,
      length: 4,
      width: 2,
      height: 2,
      // Тестовая модель состоит из двух сеток без оснащения реальной GLB.
      definition: { ...vehicleById[id], points: {} },
      mount() {
        return () => {
          assert.deepEqual([mat.customProgramCacheKey, mat.onBeforeCompile], original)
          assert.equal(group.children[0].material, mat)
          assert.equal(mesh.customDepthMaterial, undefined)
          assert.equal(released, false)
          events.push('unmount ' + id)
        }
      },
    }
  }
  const session = fleetSession({
    prepare,
    mount: (car) => mountVehicle(car, parent, road, mirror, shadow),
    selected: (id, success) => events.push([id, success]),
    load: ({ id }) => {
      const job = Promise.withResolvers()
      calls.push({ id, finish: () => job.resolve(model(id)), reject: job.reject })
      return job.promise
    },
  })
  session.install('poer', model('poer'))
  return { session, calls, events, disposed, parent, road, mirror }
}

test('503, медленный сосед, независимый повтор, поздний ответ и снятие декораторов', async (t) => {
  const { session, calls, events, disposed, parent, road, mirror } = fixture()
  t.mock.method(console, 'warn', () => {})
  const a = session.select('moskvich')
  calls[0].reject(Error('503'))
  await a
  assert.deepEqual(events, [['moskvich', false]])
  const b = session.select('kamaz')
  session.select('poer')
  assert.equal(session.select('kamaz'), b)
  const retry = session.select('moskvich')
  assert.equal(session.select('moskvich'), retry)
  assert.deepEqual(
    calls.map((c) => c.id),
    ['moskvich', 'kamaz', 'moskvich'],
  )
  calls[2].finish()
  await retry
  assert.equal(parent.children.length, 2)
  assert.equal(road.bindings, 2)
  assert.equal(mirror.bindings, 1)
  session.arrived('moskvich')
  assert.equal(road.bindings, 1)
  assert.equal(mirror.bindings, 0)
  calls[1].finish()
  await b
  assert.deepEqual(events, [['moskvich', false], ['moskvich', true], 'unmount poer'])
  assert.deepEqual(Object.keys(session.vehicles), ['moskvich'])
  assert.equal(parent.children.length, 1)
  session.dispose()
  assert.equal(road.bindings, 0)
  assert.equal(parent.children.length, 0)
  for (const id of ['poer', 'moskvich', 'kamaz']) {
    assert.equal(disposed.filter((x) => x === id).length, 3)
    assert.equal(disposed.filter((x) => x === id + '-bitmap').length, 1)
  }
})

test('Отмена загрузки и размонтирование не допускают поздних событий и повторного dispose', async () => {
  const { session, calls, events, disposed, parent } = fixture()
  const first = session.select('kamaz')
  session.select()
  calls[0].finish()
  await first
  assert.equal(parent.children.length, 1)
  assert.deepEqual(events, [])
  const second = session.select('moskvich')
  const last = session.select('kamaz')
  session.dispose()
  session.dispose()
  calls[1].finish()
  calls[2].reject(Error('late'))
  await Promise.all([second, last])
  assert.deepEqual(events, ['unmount poer'])
  assert.equal(parent.children.length, 0)
  assert.equal(disposed.length, 12)
  assert.deepEqual(session.vehicles, {})
})

test('Неудачный монтаж снимает уже установленные обработчики', async (t) => {
  const { session, calls, events, disposed, parent, road, mirror } = fixture()
  t.mock.method(console, 'warn', () => {})
  t.mock.method(road, 'apply', () => {
    throw Error('failed apply')
  })
  const pending = session.select('kamaz')
  calls[0].finish()
  await pending
  assert.deepEqual(events, ['unmount kamaz', ['kamaz', false]])
  assert.equal(disposed.length, 4)
  assert.equal(parent.children.length, 1)
  assert.equal(mirror.bindings, 1)
  session.dispose()
  assert.equal(mirror.bindings, 0)
})

test('Ракурс, программы и действия определяются активной моделью', () => {
  const { poer, moskvich, kamaz } = vehicleById
  assert.ok(moskvich.tour && kamaz.tour)
  assert.deepEqual(kamaz.tour.cues.at(-1), [52400, 'home', {}])
  assert.deepEqual(moskvich.tour.cues.at(-1), [24600, 'home', {}])
  assert.deepEqual(poer.select('display', { active: { cargo: true }, name: 'cargo' }), {
    name: 'all',
    active: { cargo: true, display: true },
  })
  assert.equal(poer.tour.wait({ cargo: true }), 3600)
  assert.deepEqual(poer.tour.cues.at(-1), [30600, 'home', {}])
  assert.equal(poer.actionFor({ name: 'Fairlead' }), 'winch')
})

test('Отдельная тень не удерживает карту ушедшей машины, подсветка снимается до освобождения', async () => {
  const { session, calls } = fixture()
  const pending = session.select('moskvich')
  calls[0].finish()
  await pending
  const { poer, moskvich } = session.vehicles
  const [mesh, copy] = poer.group.children
  const depth = mesh.customDepthMaterial
  const next = moskvich.group.children[0].customDepthMaterial
  assert.ok(depth.isMeshDepthMaterial && next.isMeshDepthMaterial)
  assert.equal(copy.customDepthMaterial, depth)
  assert.notEqual(depth, next)
  let freed = 0
  depth.addEventListener('dispose', () => freed++)
  next.addEventListener('dispose', () => freed++)
  poer.hover('winch')
  assert.equal(mesh.children.length, 1)
  session.arrived('moskvich')
  assert.equal(mesh.children.length, 0)
  assert.equal(freed, 1)
  assert.equal(moskvich.group.children[0].customDepthMaterial, next)
  session.dispose()
  assert.equal(freed, 2)
})

test('Подготовка не показывает машину раньше готовности и допускает отмену', async () => {
  const wait = Promise.withResolvers()
  const entered = Promise.withResolvers()
  const { session, calls, events, parent, disposed } = fixture(async (car, current) => {
    assert.equal(car.root.visible, false)
    entered.resolve(current)
    await wait.promise
  })
  const a = session.select('kamaz')
  calls[0].finish()
  const active = await entered.promise
  assert.ok(active())
  assert.deepEqual(Object.keys(session.vehicles), ['poer'])
  assert.deepEqual(events, [])
  session.select()
  assert.ok(!active())
  wait.resolve()
  await a
  assert.equal(parent.children.length, 1)
  assert.deepEqual(events, ['unmount kamaz'])
  assert.equal(disposed.filter((x) => x === 'kamaz-bitmap').length, 1)
  session.dispose()
})

test('Сбой подготовки допускает повтор, устаревший результат не снимает новую машину', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const first = Promise.withResolvers()
  const started = Promise.withResolvers()
  let attempt = 0
  const { session, calls, events, parent } = fixture(async () => {
    attempt++
    if (attempt === 1) {
      started.resolve()
      await first.promise
    }
    if (attempt === 2) throw Error('upload')
  })
  const stale = session.select('kamaz')
  calls[0].finish()
  await started.promise
  const failed = session.select('moskvich')
  calls[1].finish()
  await failed
  assert.equal(parent.children.length, 1)
  const success = session.select('kamaz')
  calls[2].finish()
  await success
  first.reject(Error('late'))
  await stale
  assert.equal(parent.children.length, 2)
  assert.deepEqual(events.filter(Array.isArray), [
    ['moskvich', false],
    ['kamaz', true],
  ])
  session.dispose()
})

test('Скрытый транспорт заранее передаёт только видимые, уникальные и готовые карты', async () => {
  const { vehicleMaps, prepareVehicle } = await import('../src/rendering/prepareVehicle.ts')
  const root = new Group()
  root.visible = false
  const map = new Texture({ width: 8, height: 8 })
  const hidden = new Texture({ width: 2, height: 2 })
  const shared = new MeshStandardMaterial({ map })
  const part = new Mesh(undefined, [shared, shared])
  const closed = new Mesh(undefined, new MeshStandardMaterial({ map: hidden }))
  closed.visible = false
  root.add(part, closed, part.clone())
  assert.deepEqual([...vehicleMaps(root)], [map])
  const log = []
  const prev = globalThis.requestAnimationFrame
  globalThis.requestAnimationFrame = (cb) => {
    cb(0)
    return 1
  }
  try {
    let current = true
    const gl = {
      compileAsync: async (obj) => {
        assert.equal(obj, root)
        log.push('compile')
      },
      initTexture: (t) => log.push(t),
    }
    await prepareVehicle(
      gl,
      {},
      {},
      root,
      () => current,
      () => {},
    )
    assert.deepEqual(log, ['compile', map])
    gl.compileAsync = async () => {
      current = false
    }
    await prepareVehicle(
      gl,
      {},
      {},
      root,
      () => current,
      () => {},
    )
    assert.deepEqual(log, ['compile', map])
    assert.equal(root.visible, false)
  } finally {
    if (prev) globalThis.requestAnimationFrame = prev
    else delete globalThis.requestAnimationFrame
  }
})
