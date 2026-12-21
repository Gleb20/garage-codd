import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Triangle, DoubleSide, Raycaster, Vector3, Quaternion, PropertyBinding } from 'three'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { kamaz } from '../src/vehicles/kamaz/index.ts'
import { drives } from '../src/vehicles/kamaz/rig.js'
import { fleet } from '../src/vehicles/registry.ts'
import { selectEquipment } from '../src/vehicles/equipment.ts'
import { traffic } from '../src/simulation/traffic.ts'
import { pixels } from '../tools/materials/vinyl.mjs'
import { faces, intersections } from './clearance.mjs'
import { geometry } from './vehicle.mjs'
import sharp from 'sharp'

test('КамАЗ · обе надписи сохраняют пропорции при проекции на лобовое', async () => {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/' + kamaz.model)
  const decal = doc
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())
    .find((p) => p.getMaterial().getName() === 'Transparent_CODD.001')
  const mat = decal.getMaterial()
  assert.equal(mat.getAlphaMode(), 'BLEND')
  const { data, info } = await sharp(mat.getBaseColorTexture().getImage())
    .extractChannel('alpha')
    .raw()
    .toBuffer({ resolveWithObject: true })
  const xyz = decal.getAttribute('POSITION')
  const uv = decal.getAttribute('TEXCOORD_0')
  const pixels = [[], []]
  for (let i = 0; i < xyz.getCount(); i++) {
    const [x, y] = xyz.getElement(i, [])
    const [u, v] = uv.getElement(i, [])
    const dx = x * 1000 + u * info.width
    const dy = y * 1000 + v * info.height
    const word = pixels[Number(x < 0)]
    if (word.length) {
      assert.ok(Math.abs(dx - word[0]) < 0.02)
      assert.ok(Math.abs(dy - word[1]) < 0.02)
    } else word.push(dx, dy)
  }
  assert.ok(pixels.every((word) => word.length === 2))
  for (const [left, right, width, height] of [
    [0, 575, 518, 75], // С учётом дужки Й и выносных элементов Д.
    [575, info.width, 404, 50],
  ]) {
    let top = info.height,
      bottom = 0,
      min = right,
      max = left
    for (let y = 0; y < info.height; y++)
      for (let x = left; x < right; x++) {
        if (data[y * info.width + x] < 128) continue
        min = Math.min(min, x)
        max = Math.max(max, x)
        top = Math.min(y, top)
        bottom = Math.max(y, bottom)
      }
    assert.ok(min > left + 12 && max < right - 12 && top > 2 && bottom < info.height - 2)
    assert.ok(Math.abs(max - min + 1 - width) < 4)
    assert.ok(Math.abs(bottom - top + 1 - height) < 3)
  }
})

const active = Object.fromEntries(Object.values(drives).map((id) => [id, true]))
test('КамАЗ · габариты, радиус качения, колея и опора на дорогу', async () => {
  const [, car] = await geometry(kamaz)
  const size = new Box3().setFromObject(car.group, true).getSize(new Vector3())
  for (const [axis, key] of [
    ['z', 'length'],
    ['x', 'width'],
    ['y', 'height'],
  ])
    assert.ok(Math.abs(size[axis] - kamaz.dimensions[key]) < 0.000001, key)
  for (const id of ['FL', 'FR', 'RL', 'RR']) {
    const hub = car.group.getObjectByName('Steering_' + id)
    assert.equal(hub.position.x, -0.04 + 1.013 * (id[1] === 'L' ? -1 : 1))
    assert.equal(hub.position.y, 0.612)
    for (let j = 0; j < 80; j++) {
      car.roll(0.0075)
      assert.ok(Math.abs(new Box3().setFromObject(hub, true).min.y) < 0.00076)
    }
  }
  const span =
    car.group.getObjectByName('Steering_RL').position.z -
    car.group.getObjectByName('Steering_FL').position.z
  assert.ok(Math.abs(span - kamaz.chassis.wheelbase) < 1e-6)
})

test('КамАЗ · задние арки закрывают кузов и оставляют место для шин', async () => {
  const [, car] = await geometry(kamaz)
  const shell = car.group.getObjectByName('BoxBody')
  const ray = new Raycaster()
  car.group.updateMatrixWorld(true)
  // geometry() снимает материалы. В поставке у обшивки видны обе стороны.
  car.group.traverse((o) => {
    if (o.isMesh) o.material.side = DoubleSide
  })
  for (const s of [-1, 1]) {
    const hub = car.group.getObjectByName(s < 0 ? 'Steering_RL' : 'Steering_RR')
    const { x, y, z } = hub.position
    const radius = hub.getObjectByName(s < 0 ? 'WheelSpin_RL' : 'WheelSpin_RR').userData.radius
    for (const height of [1.248, 1.292, 1.343, 1.382, 1.417]) {
      for (let j = -26; j <= 26; j++) {
        ray.set(new Vector3(x + s, height, z + j * 0.025), new Vector3(-s, 0, 0))
        const hit = ray.intersectObject(car.group)[0]
        assert.ok(hit?.object.parent === shell && hit.distance < 1.38, [s, height, j].join('/'))
      }
    }
    for (const dx of [-0.16, 0, 0.16]) {
      for (let i = -12; i <= 12; i++) {
        const a = (i * Math.PI) / 24
        ray.set(new Vector3(x + dx, y, z), new Vector3(0, Math.cos(a), Math.sin(a)))
        const hit = ray.intersectObjects([
          shell,
          car.group.getObjectByName('Interior'),
          car.group.getObjectByName('Deck'),
        ])[0]
        assert.ok(hit && hit.distance > radius + 0.05, [s, dx, i].join('/'))
      }
    }
  }
})

test('КамАЗ · рёбра фильтра и отверстия теплозащитного кожуха', async () => {
  const [, car] = await geometry(kamaz)
  car.group.updateMatrixWorld(true)
  const filter = car.group.getObjectByName('Intake')
  const ray = new Raycaster()
  // На кольце крышки рельеф должен выступать над диском во всех двадцати секторах.
  function depth(angle) {
    const origin = new Vector3(
      1.3,
      1.611 + 0.145 * Math.cos(angle),
      -1.87 + 0.145 * Math.sin(angle),
    )
    ray.set(origin, new Vector3(-1, 0, 0))
    return ray.intersectObject(filter)[0].distance
  }
  for (let i = 0; i < 20; i++) {
    const a = (i * Math.PI) / 10 + 0.07
    assert.ok(depth(a + Math.PI / 20) - depth(a) > 0.003)
  }
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/' + kamaz.model)
  const m = doc
    .getRoot()
    .listMaterials()
    .find((m) => m.getName() === 'Exhaust shield')
  assert.equal(m.getAlphaMode(), 'MASK')
  const tex = m.getBaseColorTexture()
  const color = await pixels(tex.getImage(), tex.getSize()[0], 4)
  const clear = color.filter((v, i) => i % 4 === 3 && v === 0).length
  assert.ok(clear > color.length / 20 && clear < color.length / 8)
  assert.ok(m.getNormalTexture())
})

test('КамАЗ · витки кабеля проходят мимо хомутов и секций на подъёме и возврате', async () => {
  const [, car] = await geometry(kamaz)
  const get = (name) => car.group.getObjectByName(name)
  const mast = get('Mast')
  const cable = get('Spiral')
  const socket = get('CableSocket')
  const camera = get('MastCamera')
  car.group.updateMatrixWorld(true)
  const bottom = new Box3().setFromObject(socket, true)
  // Общая коробка мачты включает воздух между стойкой и кунгом.
  // Проверяем неподвижные детали по границам отдельных треугольников.
  const fixed = []
  for (const mesh of mast.children) {
    // У нижнего ввода конец кабеля касается гнезда.
    if (!mesh.isMesh || mesh === cable || mesh === socket || mesh.name.startsWith('Stage')) continue
    const { index, attributes } = mesh.geometry
    for (let i = 0; i < index.count; i += 3) {
      const bounds = new Box3()
      for (let j = i; j < i + 3; j++) {
        const v = new Vector3().fromBufferAttribute(attributes.position, index.getX(j))
        bounds.expandByPoint(v.applyMatrix4(mesh.matrixWorld))
      }
      fixed.push(bounds)
    }
  }
  assert.ok(fixed.length)
  for (let i = 0; i <= 120; i++) {
    if (i) car.step(0.05, i <= 60 ? { mast: true } : {})
    car.group.updateMatrixWorld(true)
    const turns = new Box3().setFromObject(cable, true)
    assert.ok(turns.intersectsBox(bottom), 'Нижний ввод, с ' + i / 20)
    assert.ok(
      turns.intersectsBox(new Box3().setFromObject(camera, true)),
      'Верхний ввод, с ' + i / 20,
    )
    turns.expandByScalar(0.005)
    assert.ok(!fixed.some((box) => turns.intersectsBox(box)), 'Хомут, с ' + i / 20)
    for (let j = 1; j <= 4; j++) {
      const stage = get('Stage' + j)
      const section = stage.geometry.boundingBox.clone().applyMatrix4(stage.matrixWorld)
      assert.ok(!turns.intersectsBox(section), 'Секция ' + j + ', с ' + i / 20)
    }
  }
  assert.ok(car.closed())
})

test('КамАЗ · рельеф протектора и настила, общая ORM', async () => {
  const root = (
    await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/' + kamaz.model)
  ).getRoot()
  for (const name of ['Cross-country', 'Diamond plate']) {
    const m = root.listMaterials().find((m) => m.getName() === name)
    const size = m.getBaseColorTexture().getSize()[0]
    assert.equal(m.getOcclusionTexture(), m.getMetallicRoughnessTexture())
    const ao = await pixels(m.getOcclusionTexture().getImage(), size)
    assert.ok(ao.some((x, i) => i % 3 === 0 && x < 245))
    assert.ok(ao.some((x, i) => i % 3 === 0 && x === 255))
    const normals = await pixels(m.getNormalTexture().getImage(), size)
    assert.ok(normals.some((x, i) => i % 3 !== 2 && x !== 128))
  }
})

test('КамАЗ · все дорожки GLB вперёд и назад, промежуточный разворот механизмов', async () => {
  const [, car] = await geometry(kamaz)
  const get = (name) => car.group.getObjectByName(name)
  for (const clip of car.animations) {
    for (const track of clip.tracks) {
      const key = PropertyBinding.parseTrackName(track.name)
      assert.ok(get(key.nodeName)?.[key.propertyName], track.name)
      const sample = track.createInterpolant()
      const values = Array.from({ length: 101 }, (_, i) =>
        Array.from(sample.evaluate((i * clip.duration) / 100)),
      )
      for (let i = 100; i >= 0; i--) {
        assert.ok(values[i].every(Number.isFinite))
        assert.deepEqual(Array.from(sample.evaluate((i * clip.duration) / 100)), values[i])
        if (key.propertyName === 'quaternion')
          assert.ok(Math.abs(new Quaternion(...values[i]).length() - 1) < 1e-5)
      }
    }
  }
  assert.deepEqual(car.animations.map((c) => c.name).sort(), [...kamaz.clips].sort())
  for (const [name, id] of Object.entries(drives)) {
    if (name === 'Beacons') continue
    const clip = car.clips[name],
      on = { [id]: true },
      step = clip.d / 32
    const tracks = car.animations
      .find((c) => c.name === name)
      .tracks.map((track) => {
        const { nodeName, propertyName } = PropertyBinding.parseTrackName(track.name)
        return get(nodeName)[propertyName]
      })
    const pose = () => tracks.flatMap((value) => value.toArray())
    const match = (expected) =>
      assert.ok(
        pose().every((v, i) => Math.abs(v - expected[i]) < 1e-5),
        name,
      )
    const poses = []
    for (let i = 0; i < 32; i++) {
      poses.push(pose())
      car.step(step, on)
      assert.ok(!car.closed())
    }
    assert.notDeepEqual(pose(), poses[0])
    if (id === 'mast') {
      assert.ok(Math.abs(get('MastCamera').getWorldPosition(new Vector3()).y - 7.108) < 0.001)
      assert.ok(get('Spiral').scale.y > 23)
    }
    if (id === 'entry') assert.ok(get('Steps').position.x > 1.48)
    for (let i = 31; i >= 0; i--) {
      car.step(step, {})
      match(poses[i])
      if (i === 14) {
        car.step(step, on)
        car.step(step, {})
        match(poses[i])
      }
    }
    assert.ok(car.closed(), name)
  }
  const seen = new Set()
  for (let i = 0; i < 90; i++) {
    car.step(0.01, { lightbar: true })
    const states = ['BeaconLeft', 'BeaconRight'].filter((id) => get(id).visible)
    assert.ok(states.length <= 1)
    if (states.length) seen.add(states[0])
  }
  assert.equal(seen.size, 2)
  car.step(0.01, {})
  assert.ok(!get('BeaconLeft').visible && !get('BeaconRight').visible)
})

test('КамАЗ · показ ждёт створки, крупные планы доступны напрямую', async () => {
  const [, car] = await geometry(kamaz)
  assert.equal(Object.keys(kamaz.points).length, 19)
  for (const [id, point] of Object.entries(kamaz.points)) {
    const key = point.access
    if (!key) continue
    const selected = selectEquipment(kamaz, id, { name: 'home', active: {} })
    assert.deepEqual(selected.active, { [key]: true })
    assert.equal(car.interimView(id), key)
    car.step(4, selected.active)
    assert.equal(car.interimView(id), undefined)
    car.step(4, {})
  }
  const { cues, wait } = kamaz.tour
  for (const fps of [24, 60]) {
    car.step(4, active)
    car.step(wait(active) / 1000, {})
    assert.ok(car.closed())
    for (const [i, [at, name, on]] of cues.entries()) {
      assert.ok(car.views[name])
      assert.equal(car.interimView(name), undefined)
      if (name === 'cabin') assert.ok(car.closed())
      const n = Math.round((((cues[i + 1]?.[0] ?? at) - at) * fps) / 1000)
      for (let j = 0; j < n; j++) car.step(1 / fps, on)
    }
    assert.ok(car.closed())
    assert.equal(car.step(0.1, {}), false)
  }
})

test('КамАЗ · выезд и обмен с обоими соседями только после закрытия', async () => {
  const cars = Object.fromEntries(await Promise.all(fleet.map(geometry)))
  const car = cars.kamaz
  for (const id of ['kamaz', 'poer', 'moskvich']) {
    const sim = traffic(cars, 'kamaz', { focus() {}, vehicle() {}, exchange() {} }, () => {})
    const park = { id: 'kamaz', park: true, name: 'home' }
    for (let i = 0; i < 960; i++) sim.frame(1 / 60, park, active)
    assert.equal(sim.mode, 'park')
    assert.ok(!car.closed())
    const req = { id, park: id !== 'kamaz', name: id === 'kamaz' ? 'drive' : 'home' }
    for (let i = 0; i < 900; i++) {
      sim.frame(1 / 60, req, {})
      if (i === 0) assert.equal(sim.mode, 'closing')
      if (sim.mode !== 'closing') assert.ok(car.closed())
    }
    assert.equal(sim.current, id)
    assert.equal(sim.mode, req.park ? 'park' : 'drive')
    assert.equal(car.clips.Beacons.t, 0)
  }
})

test('КамАЗ · треугольники и развёртки текстур имеют ненулевую площадь', async () => {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/' + kamaz.model)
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
      }
    }
})

test('КамАЗ · перегородки и поперечины остаются под обоими скосами крыши', async () => {
  const [, car] = await geometry(kamaz)
  const skin = car.group.getObjectByName('BoxBody')
  const room = car.group.getObjectByName('Interior')
  car.group.updateMatrixWorld(true)
  const ray = new Raycaster()
  for (const mesh of [skin, room])
    mesh.traverse((m) => {
      if (m.isMesh) m.material.side = DoubleSide
    })
  for (const s of [-1, 1]) {
    const down = new Vector3(-s, -1, 0).normalize()
    for (const z of [-1.259, -0.72, 0.472, 0.934, 1.665, 2.949, 3.538]) {
      for (let i = 1; i < 20; i++) {
        const x = 1.04 + i * 0.0095
        const base = new Vector3(-0.04 + s * x, 4.494 - x, z)
        ray.set(base.addScaledVector(down, -0.3), down)
        const hit = ray.intersectObjects([skin, room])[0]
        assert.ok(hit?.object.parent === skin, [s, x, z, hit?.object.parent.name].join('/'))
        assert.ok(Math.abs(hit.distance - 0.3) < 0.005)
      }
    }
  }
})

test('КамАЗ · зазор обода, закрытая панель приборов и свободный ход дверей', async () => {
  const [, car] = await geometry(kamaz)
  const get = (name) => car.group.getObjectByName(name)
  const rim = get('SteeringWheel')
  car.group.updateMatrixWorld(true)
  const cabin = get('Cabin')
  const ray = new Raycaster()
  const ring = Array.from({ length: 96 }, (_, i) =>
    new Vector3(0.24 * Math.cos((i * Math.PI) / 48), 0.24 * Math.sin((i * Math.PI) / 48), 0)
      .applyAxisAngle(new Vector3(1, 0, 0), -Math.atan2(1, 0.325))
      .add(rim.position),
  )
  const t = new Triangle(),
    q = new Vector3()
  cabin.traverse((o) => {
    if (!o.isMesh) return
    o.material.side = DoubleSide
    const p = o.geometry.attributes.position,
      idx = o.geometry.index.array
    for (let i = 0; i < idx.length; i += 3) {
      t.a.fromBufferAttribute(p, idx[i])
      t.b.fromBufferAttribute(p, idx[i + 1])
      t.c.fromBufferAttribute(p, idx[i + 2])
      if (t.closestPointToPoint(rim.position, q).distanceTo(rim.position) > 0.35) continue
      for (const v of ring)
        assert.ok(
          t.closestPointToPoint(v, q).distanceTo(v) > 0.028,
          'обод 18 мм и запас на вращение',
        )
    }
  })
  // Приподнятый щиток не должен оставлять просвет на месте старых приборов.
  for (let i = 0; i < 17; i++)
    for (let j = 0; j < 8; j++) {
      ray.set(new Vector3(-0.85 + 0.025 * i, 1.89 + 0.02 * j, -3.22), new Vector3(0, 0, -1))
      assert.ok(ray.intersectObject(cabin)[0]?.distance < 0.19)
    }
  const fixed = ['Desk', 'Rack', 'WorkScreen'].map((id) => new Box3().setFromObject(get(id), true))
  const moving = [
    'Entry',
    'Steps',
    'Air',
    'Power',
    'DoorL',
    'DoorR',
    'LockerL',
    'LockerR',
    'Rescue',
  ]
  for (const state of [active, {}]) {
    for (let i = 0; i < 32; i++) {
      car.step(0.1, state)
      car.group.updateMatrixWorld(true)
      for (const name of moving) {
        const bounds = new Box3().setFromObject(get(name), true)
        for (const target of fixed) assert.ok(!bounds.intersectsBox(target), name)
      }
    }
  }
  assert.ok(car.closed())
})

test('КамАЗ · цветные полосы конусов без пар внутренних дисков', async () => {
  const [, car] = await geometry(kamaz)
  const edges = new Map()
  for (const mesh of car.group.getObjectByName('Rack').children) {
    if (!mesh.isMesh) continue
    const p = mesh.geometry.attributes.position,
      idx = mesh.geometry.index.array
    for (let i = 0; i < idx.length; i += 3) {
      // Справа от оси Rack только два конуса и их вложенные основания.
      if (p.getX(idx[i]) < 0.18) continue
      const tri = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(p, idx[i + j]))
      const key = tri.map((v) =>
        v
          .toArray()
          .map((x) => x.toFixed(6))
          .join(','),
      )
      for (let j = 0; j < 3; j++) {
        const pair = [key[j], key[(j + 1) % 3]].sort().join('|')
        edges.set(pair, (edges.get(pair) ?? 0) + 1)
      }
      const ys = tri.map((v) => v.y)
      if (Math.max(...ys) > 1.455 && Math.min(...ys) < 2.098)
        assert.ok(Math.max(...ys) - Math.min(...ys) > 0.12)
    }
  }
  assert.ok(edges.size > 0)
  for (const [edge, count] of edges) assert.equal(count, 2, edge)
})

test('КамАЗ · рычаг КПП опирается на тоннель и не проходит сквозь подушки', async () => {
  const [, car] = await geometry(kamaz)
  car.group.updateMatrixWorld(true)
  const cabin = faces(car.group, 'Cabin')
  const body = faces(car.group, 'Body')
  const inside = (min, max) => {
    const box = new Box3(new Vector3(...min), new Vector3(...max))
    return ({ bounds }) => box.containsBox(bounds)
  }
  // Неподвижные основания сидений и сам тоннель ниже этой области.
  const donor = body.filter(inside([-0.415, 1.58, -3.04], [0.201, 1.96, -2.62]))
  const cushion = cabin.filter(inside([-0.281, 1.706, -2.921], [0.201, 1.834, -2.439]))
  const driver = body.filter(inside([-0.958, 1.389, -2.989], [-0.434, 1.74, -2.389]))
  assert.ok(cushion.length && driver.length)
  assert.deepEqual(intersections(donor, cushion), {})
  assert.equal(donor.length, 0, 'остался старый рычаг')
  // От верхушки до основания идём по совпадающим позициям.
  // На швах цвета и нормалей в GLB у одной позиции разные индексы.
  const knob = cabin.find(inside([-0.39, 1.88, -3.01], [-0.29, 1.95, -2.87]))
  assert.ok(knob, 'рукоятка между сиденьями')
  const adjacent = new Map()
  const key = (v) => v.toArray().join(',')
  for (const face of cabin)
    for (const vertex of face.vertices) {
      const id = key(vertex)
      if (!adjacent.has(id)) adjacent.set(id, [])
      adjacent.get(id).push(face)
    }
  const lever = new Set([knob])
  for (const face of lever)
    for (const vertex of face.vertices) {
      for (const next of adjacent.get(key(vertex))) lever.add(next)
    }
  const controls = [...lever]
  assert.deepEqual(intersections(controls, [...cushion, ...driver]), {})
  const base = controls.filter((t) => t.bounds.min.y < 1.65)
  assert.ok(
    base.length && Object.keys(intersections(base, body)).length,
    'основание на скосе тоннеля',
  )
  const upper = controls.filter((t) => t.bounds.min.y > 1.66)
  assert.deepEqual(intersections(upper, body), {})
})

test('КамАЗ · две опоры каждой ручки, просвет под хватом и отдельный замок', async () => {
  const [, car] = await geometry(kamaz)
  car.group.updateMatrixWorld(true)
  const door = car.group.getObjectByName('Body')
  const trim = car.group.getObjectByName('Cabin')
  for (const node of [door, trim])
    node.traverse((m) => {
      if (m.isMesh) m.material.side = DoubleSide
    })
  const ray = new Raycaster()
  for (const side of [-1, 1]) {
    const section = (z, y = 2.002) => {
      ray.set(new Vector3(-0.041 + side * 0.79, y, z), new Vector3(side, 0, 0))
      const [panel] = ray.intersectObject(door)
      assert.ok(
        panel && panel.distance > 0.15 && panel.distance < 0.2,
        'сплошная обшивка без старой ручки',
      )
      const hits = ray.intersectObject(trim)
      assert.ok(hits.length >= 2, 'ручка или замок')
      return { front: hits[0].distance, gap: panel.distance - hits.at(-1).distance }
    }
    for (const z of [-3.02, -2.8]) assert.ok(section(z).gap <= 0.001, 'отрыв опоры')
    for (const z of [-2.97, -2.91, -2.85]) {
      const { front, gap } = section(z)
      assert.ok(front > 0.065 && front < 0.11 && gap > 0.03, 'просвет за скобой')
    }
    const latch = section(-2.882, 1.904)
    assert.ok(latch.front > 0.135 && latch.front < 0.17 && latch.gap <= 0.001, 'корпус замка')
    assert.ok(section(-2.882, 1.922).front - latch.front > 0.01, 'язычок перед дном ниши')
  }
})
