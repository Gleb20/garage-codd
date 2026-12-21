import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3, Quaternion, PropertyBinding, Ray, Raycaster, DoubleSide } from 'three'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import sharp from 'sharp'
import { bus } from '../src/vehicles/bus/index.ts'
import { fleet } from '../src/vehicles/registry.ts'
import { pointAtHit, selectEquipment } from '../src/vehicles/equipment.ts'
import { traffic } from '../src/simulation/traffic.ts'
import { coachPath, journey, branch, cruise } from '../src/simulation/journey.ts'
import { plate } from '../tools/materials/vinyl.mjs'
import { geometry } from './vehicle.mjs'

const active = { entry: true, middle: true, lightbar: true, mast: true }
test('MAN · ближнее тонированное окно закрывает дальнее, стёкла водителя остаются прозрачными', async () => {
  const [, car] = await geometry(bus, { materials: true })
  const panes = []
  car.group.traverse(({ material, parent }) => {
    if (material?.name === 'Privacy glass') {
      assert.ok(material.transparent && material.depthWrite)
      panes.push(parent.name)
    } else if (material?.transparent) assert.equal(material.depthWrite, false)
  })
  assert.deepEqual(panes.sort(), ['Body', 'Middle'])
})
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b)

test('MAN · габариты, контакт трёх осей и система координат переднего правого колеса', async () => {
  const [, car] = await geometry(bus)
  const get = (name) => car.group.getObjectByName(name)
  const bounds = new Box3().setFromObject(car.group, true)
  const { x, y, z } = bounds.getSize(new Vector3())
  near(x, bus.dimensions.width)
  near(y, bus.dimensions.height)
  near(z, bus.dimensions.length)
  near(bounds.min.y, 0)
  const wheel = get('WheelSpin_FR')
  assert.equal(wheel.userData.rimRadius, 0.299)
  assert.equal(get('Alloy_FR').parent, wheel)
  const anchor = new Vector3(1.065, 0.51, -4.45)
  for (let i = 0; i < 50; i++) {
    car.steer((i - 25) / 80)
    car.roll(0.007)
    near(wheel.getWorldPosition(new Vector3()).distanceTo(anchor), 0)
    near(wheel.rotation.x, (-0.007 * (i + 1)) / 0.51)
    for (const name of bus.chassis.pivots) {
      const pivot = get(name)
      assert.equal(pivot.userData.radius, 0.51)
      near(new Box3().setFromObject(pivot, true).min.y, 0, 0.0013)
    }
  }
  near(get('Steering_RR').position.z - anchor.z, bus.chassis.wheelbase)
  near(get('Steering_TR').position.z - get('Steering_RR').position.z, 1.47)
})

test('MAN · карты кузова, табличка, площадь граней и UV', async () => {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/' + bus.model)
  const root = doc.getRoot()
  const paint = root.listMaterials().find((m) => m.getName() === 'MAN • #51BC33')
  assert.equal(paint.getOcclusionTexture(), paint.getMetallicRoughnessTexture())
  assert.deepEqual(paint.getNormalTexture().getSize(), [1024, 512])
  assert.deepEqual(paint.getMetallicRoughnessTexture().getSize(), [1024, 512])
  const base = paint.getBaseColorTexture()
  assert.deepEqual(base.getSize(), [2048, 1024])
  const pixel = await sharp(base.getImage())
    .extract({ left: 1024, top: 900, width: 1, height: 1 })
    .removeAlpha()
    .raw()
    .toBuffer()
  assert.equal(pixel.toString('hex'), '51bc33')
  // Поперёк углубления под текстом меняется нормаль. Проверяем оба борта и дверь.
  for (const [texture, expected] of [
    [base, [61, 65, 66]],
    [paint.getOcclusionTexture(), [255, 172, 4]],
    [paint.getNormalTexture(), null],
  ]) {
    const [width] = texture.getSize()
    const data = await sharp(texture.getImage()).removeAlpha().raw().toBuffer()
    for (const side of [-1, 1]) {
      const start = side > 0 ? 0 : (3 * width) / 16
      for (const z of [-2, 1.1]) {
        const x = Math.floor(width / 2 - (side * z * width) / 14)
        const slopes = []
        for (let row = Math.ceil((1.06 * width) / 14); row < (1.3 * width) / 14; row++) {
          const i = ((start + row) * width + x) * 3
          if (expected) assert.deepEqual([...data.subarray(i, i + 3)], expected)
          else slopes.push(data[i + 1])
        }
        if (!expected) assert.ok(Math.min(...slopes) < 120 && Math.max(...slopes) > 136)
      }
    }
  }
  const sign = root.listMaterials().find((m) => m.getName() === 'Plate • ЦОДД')
  assert.deepEqual(Buffer.from(sign.getBaseColorTexture().getImage()), Buffer.from(await plate()))
  assert.equal(sign.getNormalTexture(), null)
  assert.equal(sign.getOcclusionTexture(), null)
  assert.equal(sign.getMetallicRoughnessTexture(), null)
  let wordmarks = 0
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'),
        uv = prim.getAttribute('TEXCOORD_0')
      const index = prim.getIndices().getArray()
      for (let i = 0; i < index.length; i += 3) {
        const corners = [index[i], index[i + 1], index[i + 2]]
        const [a, b, c] = corners.map((j) => new Vector3(...pos.getElement(j, [])))
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() >= 4e-20, mesh.getName())
        if (!uv) continue
        const [[x, y], [u, v], [s, t]] = corners.map((j) => uv.getElement(j, []))
        assert.ok(Math.abs((x - s) * (v - t) - (u - s) * (y - t)) > 1e-12, mesh.getName())
        // В этой строке Transparent.png буквы MAN занимают X 88…399, Y 613…673.
        if (prim.getMaterial()?.getName() === 'Эмблемы' && y * 1024 > 550 && y * 1024 < 685) {
          const left = Math.min(x, u, s) * 1024
          const right = Math.max(x, u, s) * 1024
          assert.ok(left < 88 && right > 400, mesh.getName() + ' · обрезана надпись MAN')
          near((left + right) / 2, 244)
          assert.ok(Math.min(y, v, t) * 1024 < 613 && Math.max(y, v, t) * 1024 > 674)
          wordmarks++
        }
      }
    }
  // Два треугольника на каждом торце и на двух общих сетках ступиц.
  assert.equal(wordmarks, 8)
})

test('MAN · изгиб панорамного стекла, стыки с глянцем и положение дворников', async () => {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/' + bus.model)
  const nodes = doc.getRoot().listNodes()
  const surface = (node, material) => {
    const mesh = nodes.find((n) => n.getName() === node)?.getMesh()
    const part = mesh?.listPrimitives().find((p) => p.getMaterial()?.getName() === material)
    assert.ok(part, `${node} · ${material}`)
    const pos = part.getAttribute('POSITION')
    return {
      indices: part.getIndices().getArray(),
      points: Array.from(
        { length: pos.getCount() },
        (_, i) => new Vector3(...pos.getElement(i, [])),
      ),
      normal: (i) => new Vector3(...part.getAttribute('NORMAL').getElement(i, [])),
    }
  }
  const glass = surface('Windscreen', 'MAN • Панорамное стекло')
  const gloss = surface('Body', 'MAN • Чёрный глянец')
  // За зоной перекрытия щёток верхняя идёт к входу (+X), нижняя к водителю.
  const frame = surface('Body', 'Anthracite')
  for (const side of [-1, 1]) {
    const blade = frame.points.filter(
      (p) => p.x * side > 0.4 && p.x * side < 0.55 && p.z < -7.14 && p.y > 1.4 && p.y < 1.7,
    )
    assert.ok(blade.length > 0)
    for (const p of blade) near(p.y, side > 0 ? 1.62 : 1.46, 0.045)
  }
  // Глубина профиля в метрах. Лучи попадают и между вершинами при смене разбиения.
  const depth = ({ points, indices }, x, y) => {
    const ray = new Ray(new Vector3(x, y, -8), new Vector3(0, 0, 1))
    const hit = new Vector3()
    let z = Infinity
    for (let i = 0; i < indices.length; i += 3) {
      const a = points[indices[i]],
        b = points[indices[i + 1]],
        c = points[indices[i + 2]]
      if (ray.intersectTriangle(a, b, c, false, hit)) z = Math.min(z, hit.z)
    }
    return z
  }
  const lip = new Map(gloss.points.map((p, i) => [p.toArray().join(), gloss.normal(i)]))
  const seam = glass.points.filter((p, i) => {
    const n = lip.get(p.toArray().join())
    if (!n) return false
    near(n.distanceTo(glass.normal(i)), 0, 1e-4)
    return true
  })
  // Нижняя граница глянца поднимается от центра к фарам.
  near(depth(gloss, 0, 1.01), -7.2, 0.012)
  for (const s of [-1, 0, 1]) {
    const x = s * 1.15
    assert.ok(depth(gloss, x, s ? 1.01 : 0.94) > -6.5)
    near(depth(gloss, x, 1.5), s ? -6.992 : -7.195, 0.012)
    near(depth(glass, x, 2.5), s ? -6.897 : -7.081, 0.012)
    near(depth(glass, x, 3.17), s ? -6.757 : -6.919, 0.012)
    for (const y of s ? [1.68, 3.31] : [1.642, 3.46])
      assert.ok(
        seam.some((p) => Math.abs(p.x - x) < 0.1 && Math.abs(p.y - y) < 0.03),
        `Стык ${x}, ${y}`,
      )
  }
})

test('MAN · обратимость всех каналов, параллельность и свободный проём обеих дверей', async () => {
  const [, car] = await geometry(bus)
  assert.deepEqual(car.animations.map((c) => c.name).sort(), [...bus.clips].sort())
  for (const clip of car.animations)
    for (const track of clip.tracks) {
      const key = PropertyBinding.parseTrackName(track.name)
      assert.ok(car.group.getObjectByName(key.nodeName)?.[key.propertyName], track.name)
      const interp = track.createInterpolant()
      const samples = Array.from({ length: 101 }, (_, i) =>
        Array.from(interp.evaluate((clip.duration * i) / 100)),
      )
      for (let i = 100; i >= 0; i--) {
        assert.ok(samples[i].every(Number.isFinite))
        assert.deepEqual(Array.from(interp.evaluate((clip.duration * i) / 100)), samples[i])
      }
    }
  for (const id of ['entry', 'middle']) {
    const name = bus.points[id].node,
      leaf = car.group.getObjectByName(name)
    assert.equal(leaf.parent.name, name + 'Shaft')
    // Учитываем только вал и рычаги. Полотно само по себе перекрывает зазор до опоры.
    const shaft = new Box3().setFromBufferAttribute(leaf.parent.geometry.attributes.position)
    near(shaft.min.y, 0.314)
    near(shaft.max.y, id === 'entry' ? 2.791 : 3.296)
    const pos = () => leaf.getWorldPosition(new Vector3())
    const dt = car.clips[name + 'Door'].d / 64
    const on = { [id]: true },
      samples = []
    for (let i = 0; i <= 64; i++) {
      if (i) car.step(dt, on)
      const p = pos()
      near(leaf.getWorldQuaternion(new Quaternion()).angleTo(new Quaternion()), 0)
      near(p.distanceTo(leaf.parent.getWorldPosition(new Vector3())), Math.hypot(0.058, 0.535))
      if (p.z > samples[0]?.z + 0.02) assert.ok(p.x > 1.31)
      samples.push(p)
    }
    assert.ok(samples[64].z - samples[0].z > 0.97)
    assert.ok(samples[32].x > 1.68)
    for (let i = 63; i >= 0; i--) {
      car.step(dt, {})
      near(pos().distanceTo(samples[i]), 0)
      if (i === 32) {
        car.step(dt, on)
        near(pos().distanceTo(samples[33]), 0)
        car.step(dt, {})
      }
    }
    assert.ok(car.closed())
  }
})

test('MAN · пять секций мачты поднимают и разворачивают камеру, ход обратим', async () => {
  const [, car] = await geometry(bus)
  const get = (name) => car.group.getObjectByName(name)
  const mast = get('Mast')
  const head = get('Camera')
  const cable = get('MastCable')
  const stages = Array.from({ length: 5 }, (_, i) => get('MastStage' + (i + 1)))
  const lens = () => head.localToWorld(new Vector3(...bus.points.camera.position))
  const axis = () => head.getWorldDirection(new Vector3())
  const up = selectEquipment(bus, 'camera', { name: 'home', active: {} })
  assert.deepEqual(up, { name: 'camera', active: { mast: true } })
  assert.equal(car.clips.MastLift.d, 3)
  for (const [i, stage] of stages.entries()) {
    assert.equal(stage.parent, stages[i - 1] ?? mast)
    assert.equal(bus.actionFor(stage), 'mast')
  }
  assert.equal(cable.parent, stages.at(-1))
  assert.equal(head.parent, stages.at(-1))
  assert.equal(bus.actionFor(cable), 'mast')
  assert.equal(bus.actionFor(head), 'camera')
  const folded = lens()
  near(folded.distanceTo(new Vector3(-0.768, 3.612, 7.064)), 0)
  near(axis().z, 1)
  const start = stages.map((s) => s.position.y)
  car.step(1.5, up.active)
  const middle = lens()
  assert.ok(middle.y > folded.y && middle.y < 6.202)
  assert.equal(car.interimView('camera'), 'mast')
  assert.ok(!car.closed())
  car.step(0.5, {})
  assert.ok(lens().y < middle.y)
  car.step(0.5, up.active)
  near(lens().distanceTo(middle), 0)
  car.step(1.5, up.active)
  for (const [i, stage] of stages.entries()) assert.ok(stage.position.y > start[i])
  near(lens().y, 6.202)
  near(lens().x, -0.72, 0.002)
  near(lens().z, 6.782, 0.002)
  near(axis().z, -0.943, 0.001)
  assert.equal(car.interimView('camera'), undefined)
  const down = selectEquipment(bus, 'mast', up)
  assert.deepEqual(down, { name: 'mast', active: { mast: false } })
  car.step(1.5, down.active)
  near(lens().distanceTo(middle), 0)
  car.step(1.5, down.active)
  near(lens().distanceTo(folded), 0)
  near(axis().z, 1)
  assert.ok(car.closed())
})

test('MAN · светлый щиток с нижним круглым прибором доступен из прохода', async () => {
  const [, car] = await geometry(bus)
  const panel = car.group.getObjectByName(bus.points.network.node)
  panel.updateWorldMatrix(true, true)
  const ray = new Raycaster(new Vector3(), new Vector3(-1, 0, 0))
  function sample(y, z) {
    ray.ray.origin.set(0, y, z)
    const [hit] = ray.intersectObject(panel)
    assert.equal(pointAtHit(bus, hit.object, hit.point), 'network')
    return hit
  }
  const base = sample(2.943, 1.314)
  near(base.point.x, -0.4)
  const color = base.object.geometry.attributes.color
  for (const channel of ['getX', 'getY', 'getZ']) assert.ok(color[channel](base.face.a) > 0.4)
  // Лучи в круге попадают в прибор, на диагоналях за его ободком — в щиток.
  for (const side of [-1, 1]) {
    const z = 1.242 + side * 0.04
    assert.ok(sample(2.873, z).point.x > base.point.x + 0.01)
    assert.ok(sample(2.873 + side * 0.04, 1.242).point.x > base.point.x + 0.01)
    near(sample(2.913, z).point.x, base.point.x)
  }
  assert.ok(new Box3().setFromObject(panel, true).max.x < -0.36)
})

test('MAN · чайник и поддон стоят на столешнице, обе чашки стоят на поддоне', async () => {
  const [, car] = await geometry(bus)
  const office = car.group.getObjectByName('Office')
  office.updateWorldMatrix(true, true)
  office.traverse((part) => {
    if (part.isMesh) part.material.side = DoubleSide
  })
  // Изнутри столешницы вверх. В месте опоры совпадают верх и дно следующей детали.
  const ray = new Raycaster(new Vector3(), new Vector3(0, 1, 0))
  for (const [x, z, hasCup] of [
    [-0.835, 1.1, false],
    [-0.967, 0.664, false],
    [-0.728, 0.594, true],
    [-0.728, 0.715, true],
  ]) {
    ray.ray.origin.set(x, 2.19, z)
    const [top, base, tray, cup] = ray.intersectObject(office).map((hit) => hit.point.y)
    near(top, 2.213)
    near(base, top)
    if (hasCup) {
      near(tray, top + 0.023)
      near(cup, tray)
    }
  }
})

test('MAN · точки на модели, входы, переходы и показ в двух частотах кадров', async () => {
  const [, car] = await geometry(bus)
  const { cues, wait } = bus.tour
  assert.equal(Object.keys(bus.points).length, 14)
  for (const [id, p] of Object.entries(bus.points)) {
    assert.equal(pointAtHit(bus, car.group.getObjectByName(p.node), new Vector3()), id)
    assert.ok(cues.some(([, name]) => name === id))
    if (p.next) assert.ok(bus.points[p.next].access)
    const selected = selectEquipment(bus, id, { name: 'home', active: {} })
    assert.equal(selected.name, p.view)
    if (!p.access) continue
    assert.deepEqual(selected.active, { [p.access]: true })
    assert.equal(car.interimView(id), p.access)
    const duration = wait(selected.active) / 1000
    car.step(duration, selected.active)
    assert.equal(car.interimView(id), undefined)
    car.step(duration, {})
  }
  for (const fps of [24, 60]) {
    car.step(3, active)
    car.step(wait(active) / 1000, {})
    assert.ok(car.closed())
    const lit = new Set()
    for (const [i, [start, name, on]] of cues.entries()) {
      assert.equal(car.interimView(name), undefined)
      if (name === 'camera') assert.ok(on.mast)
      const end = cues[i + 1]?.[0] ?? start
      for (let j = 0; j < Math.round((fps * (end - start)) / 1000); j++) {
        car.step(1 / fps, on)
        const lights = ['BeaconLeft', 'BeaconRight'].filter(
          (k) => car.group.getObjectByName(k).visible,
        )
        assert.ok(lights.length <= Number(!!on.lightbar))
        if (lights.length) lit.add(lights[0])
      }
    }
    assert.equal(lit.size, 2)
    assert.ok(car.closed())
    assert.equal(car.step(0.1, {}), false)
  }
})

test('MAN · до выезда и обмена мачта складывается, двери закрываются и балка гаснет', async () => {
  const cars = Object.fromEntries(await Promise.all(fleet.map(geometry)))
  for (const { id } of fleet) {
    const views = []
    const sim = traffic(
      cars,
      'bus',
      {
        focus(name) {
          views.push(name)
        },
        vehicle() {},
        exchange() {},
      },
      () => {},
    )
    const park = { id: 'bus', park: true, name: 'camera' }
    for (let i = 0; i < 1260; i++) sim.frame(1 / 60, park, active)
    assert.equal(sim.mode, 'park')
    assert.ok(!cars.bus.closed())
    assert.equal(views.at(-1), 'camera')
    assert.equal(cars.bus.clips.MastLift.t, cars.bus.clips.MastLift.d)
    const req = { id, park: id !== 'bus', name: id === 'bus' ? 'drive' : 'home' }
    for (let i = 0; i < 1140; i++) {
      sim.frame(1 / 60, req, {})
      if (!i) {
        assert.equal(sim.mode, 'closing')
        assert.equal(views.at(-1), id === 'bus' ? 'rear' : 'mast')
      }
      if (sim.mode !== 'closing') {
        assert.ok(cars.bus.closed())
        assert.equal(cars.bus.clips.MastLift.t, 0)
        assert.equal(cars.bus.clips.Beacons.t, 0)
      }
    }
    assert.equal(sim.current, id)
    assert.equal(sim.mode, req.park ? 'park' : 'drive')
  }
})

test('MAN · гладкость входа, независимая длина дуги и манёвр на шести участках', () => {
  const h = 0.0001
  let prev = 0,
    arc = 0
  for (let i = 9600; i >= 0; i--) {
    const r = i / 100,
      p = coachPath(r),
      a = coachPath(r + h),
      b = coachPath(r - h)
    near((b.x - a.x) / (2 * h), p.sin / p.cos)
    near(((b.angle - a.angle) * p.cos) / (2 * h), p.curvature)
    if (i < 9600) arc += Math.hypot(0.01, p.x - coachPath(r + 0.01).x)
    if (r >= 51) assert.ok(p.angle >= prev && p.curvature >= -Number.EPSILON)
    prev = p.angle
  }
  near(arc, 113.760987, 1e-5)
  for (let r = 96; r <= 149; r += 0.25) assert.deepEqual(coachPath(r), branch(r))
  for (const r of [96, 91.7, 72.3, 68, 65, 63.7, 28.3, 24, 19.7]) {
    const a = coachPath(r - 1e-7),
      b = coachPath(r + 1e-7)
    for (const key of ['x', 'angle', 'curvature']) near(a[key], b[key])
  }
  for (const dt of [1 / 120, 1 / 60, 1 / 30, 1 / 24, 0.09]) {
    for (let sector = 1; sector <= 6; sector++)
      for (const distance of [149.001, 364.999]) {
        const stop = 108 + sector * 216
        const { begin, step, road } = journey(stop - distance)
        for (const entering of [true, false]) {
          const duration = begin(true)
          if (entering) near(duration - road.approach, road.ramp)
          const start = road.travel
          while (road.remaining > 0) {
            assert.equal(road.indicator, entering ? 'right' : 'left')
            step(Math.min(dt, road.remaining), 6.6)
            const r = Math.abs(stop - road.s)
            const p = coachPath(r)
            near(road.x, p.x)
            near(road.yaw, (entering ? -1 : 1) * p.angle)
            near(road.turn, -Math.atan(6.6 * p.curvature))
            assert.ok(road.speed >= 0 && road.speed <= cruise)
          }
          assert.equal(road.indicator, null)
          assert.equal(road.mode, entering ? 'park' : 'drive')
          assert.equal(road.speed, entering ? 0 : cruise)
          near(road.elapsed, duration)
          near(road.x, entering ? 46 : -3.75)
          near(road.s, entering ? stop : stop + 149)
          near(
            road.travel - start,
            166.96943 + (entering ? distance - 149 - road.staging : 0),
            0.00001,
          )
        }
      }
  }
})

test('MAN · все шесть арок закрыты подкрылком до кромки, днище не пересекает колёса', async () => {
  const [, car] = await geometry(bus)
  const body = car.group.getObjectByName('Body')
  body.updateWorldMatrix(true, true)
  // В тестовом загрузчике сняты материалы, восстанавливаем двусторонность.
  for (const part of body.children) part.material.side = DoubleSide
  const ray = new Raycaster()
  for (const name of bus.chassis.pivots) {
    const center = car.group.getObjectByName(name).parent.position
    for (const x of [1.04, 1.167, 1.234]) {
      ray.ray.origin.set(Math.sign(center.x) * x, center.y, center.z)
      for (let i = 1; i < 12; i++) {
        const theta = (i * Math.PI) / 12
        ray.ray.direction.set(0, Math.sin(theta), Math.cos(theta))
        const [hit] = ray.intersectObject(body)
        assert.ok(hit && Math.abs(hit.distance - 0.593) < 0.002, name + ' · луч ' + i)
      }
    }
  }
})
