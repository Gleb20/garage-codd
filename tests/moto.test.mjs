import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Raycaster, DoubleSide, Box3, Vector3, Quaternion, Group, Texture } from 'three'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import sharp from 'sharp'
import { geometry } from './vehicle.mjs'
import { moto } from '../src/vehicles/moto/index.ts'
import { traffic } from '../src/simulation/traffic.ts'
import { mountVehicle } from '../src/rendering/vehicleEffects.js'
import { plate } from '../tools/materials/vinyl.mjs'

test('CF800-5 · модификация, UV, протектор, плёнка и единственная табличка', async () => {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/' + moto.model)
  const root = doc.getRoot(),
    materials = root.listMaterials()
  const vinyl = materials.find((m) => m.getName() === 'CFMOTO • Tank vinyl')
  const print = materials.find((m) => m.getName() === 'Logos_1')
  assert.ok(vinyl?.getExtension('KHR_materials_clearcoat'))
  assert.equal(vinyl.getBaseColorTexture(), print.getBaseColorTexture())
  for (const name of ['Body', 'LeftBox', 'RightBox']) {
    const node = root.listNodes().find((n) => n.getName() === name)
    const decals = node
      .getMesh()
      .listPrimitives()
      .filter((p) => [vinyl, print].includes(p.getMaterial()))
    assert.equal(decals.length, name === 'Body' ? 1 : 2)
    for (const p of decals) {
      assert.equal(p.getMaterial(), name === 'Body' ? vinyl : print)
      const position = p.getAttribute('POSITION')
      if (name !== 'Body' && position.getMin([])[1] < 0.68) {
        assert.equal(p.getIndices().getCount(), 14 * 3)
        assert.ok(position.getMax([])[2] < 0.966, 'Полоса не должна загибаться на заднюю стенку')
      }
    }
  }
  const marked = materials.find((m) => m.getName() === 'Plate • ЦОДД')
  assert.deepEqual(
    marked.getBaseColorTexture().getImage(),
    new Uint8Array(
      await sharp(await plate())
        .extend({ top: 215, bottom: 215, background: '#f4f6fa' })
        .png()
        .toBuffer(),
    ),
  )
  for (const name of ['Logos_1', 'Logo_Glass_Front', 'Trail', 'Saddle', 'Chain 520']) {
    const m = materials.find((m) => m.getName() === name)
    assert.ok(m.getNormalTexture() && m.getBaseColorTexture() && m.getOcclusionTexture())
    assert.equal(m.getOcclusionTexture(), m.getMetallicRoughnessTexture())
  }
  let triangles = 0,
    labels = 0
  for (const n of root.listNodes())
    for (const p of n.getMesh()?.listPrimitives() ?? []) {
      const m = p.getMaterial(),
        indices = p.getIndices()
      triangles += indices.getCount() / 3
      if (m === marked) labels += indices.getCount() / 3
      if (m.getNormalTexture()) assert.ok(p.getAttribute('TANGENT'))
      if (!m.getBaseColorTexture()) continue
      const uv = p.getAttribute('TEXCOORD_0')
      for (let j = 0; j < indices.getCount(); j += 3) {
        const [[u, v], [x, y], [a, b]] = [0, 1, 2].map((k) =>
          uv.getElement(indices.getScalar(j + k), []),
        )
        assert.ok(Math.abs((x - u) * (b - v) - (y - v) * (a - u)) > 1e-14, m.getName() + ' UV ' + j)
      }
    }
  assert.equal(labels, 2)
  assert.ok(triangles <= 80000)
  const [, car] = await geometry(moto)
  const size = new Box3().setFromObject(car.root, true).getSize(new Vector3())
  assert.ok(
    size.distanceTo(
      new Vector3(moto.dimensions.width, moto.dimensions.height, moto.dimensions.length),
    ) < 0.001,
  )
})
test('CF800-5 · на прямой, в дугах и при торможении оба пятна контакта на дороге', async () => {
  const [, model] = await geometry(moto)
  const hooks = { apply: () => () => {} }
  const car = mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks, new Texture())
  const sim = traffic({ moto: car }, 'moto', { focus() {} }, () => {})
  const get = (name) => car.root.getObjectByName(name)
  const steering = get('SteeringWheel'),
    front = get('Steering_FX'),
    back = get('Steering_RX')
  assert.equal(front.parent, steering)
  assert.equal(get('Driver').parent, get('Frame'))
  assert.equal(get('Running_front_left').parent, get('Frame'))
  const fork = get('Fork'),
    arm = get('Swingarm'),
    stand = get('Stand')
  const radius = back.position.distanceTo(arm.position)
  let dive = 0,
    turns = new Set(),
    maxGap = 0
  const tires = [front, back].map((node) =>
    node.getObjectByName(node.name.replace('Steering', 'WheelSpin')),
  )
  const bounds = new Box3()
  for (const park of [true, false]) {
    const req = { id: 'moto', name: park ? 'home' : 'drive', park }
    for (let i = 0; i < 1000; i++) {
      sim.frame(1 / 60, req, {})
      const { speed } = sim.road
      if (speed > 3) assert.ok(stand.rotation.x < -1)
      if (Math.abs(car.riderFrame.rotation.z) > 0.22)
        turns.add(Math.sign(car.riderFrame.rotation.z))
      dive = Math.min(dive, car.riderFrame.rotation.x)
      car.root.updateMatrixWorld(true)
      assert.ok(front.position.distanceTo(fork.position) < 1e-6)
      assert.ok(Math.abs(back.position.distanceTo(arm.position) - radius) < 1e-8)
      for (const tire of tires) {
        const y = bounds.setFromObject(tire, true).min.y
        assert.ok(y > -0.00001 && y < 0.001, String(y))
        maxGap = Math.max(maxGap, y)
      }
      if (sim.mode === (park ? 'park' : 'drive')) break
    }
    assert.equal(sim.mode, park ? 'park' : 'drive')
    if (park) {
      assert.equal(car.riderFrame.rotation.z, 0)
      assert.ok(Math.abs(bounds.setFromObject(stand, true).min.y) < 1e-6)
    }
  }
  console.log('Максимальный зазор полигонов шины, мм', 1000 * maxGap)
  assert.equal(turns.size, 2)
  assert.ok(dive < -0.007)
  car.dispose()
})
test('CF800-5 · три крышки, петли, стойка и разворот на середине хода', async () => {
  const [, car] = await geometry(moto)
  const get = (name) => car.group.getObjectByName(name)
  const keys = ['Left', 'Right', 'Top'],
    on = { left: true, right: true, top: true }
  const lids = keys.map((k) => get(k + 'Lid'))
  const gaps = [Infinity, Infinity, Infinity]
  function sample() {
    car.group.updateMatrixWorld(true)
    const boxes = lids.map((l) => new Box3().setFromObject(l, true))
    for (const [i, l] of lids.entries()) {
      const box = boxes[i]
      for (const [j, other] of boxes.entries()) if (i !== j) assert.ok(!box.intersectsBox(other))
      const gear = new Box3().setFromObject(get(keys[i] + 'Gear'), true)
      assert.ok(!box.intersectsBox(gear))
      const mast = new Box3(new Vector3(0.195, 0.791, 1.03), new Vector3(0.243, 1.53, 1.078))
      const gap = box.distanceToPoint(mast.clampPoint(box.getCenter(new Vector3()), new Vector3()))
      gaps[i] = Math.min(gaps[i], gap)
      assert.ok(gap > 0.01)
      assert.ok(Math.abs(l.quaternion.length() - 1) < 1e-6)
    }
  }
  sample()
  for (let n = 0; n < 48; n++) {
    car.step(0.01, on)
    sample()
  }
  const mid = lids.map((l) => l.quaternion.clone().normalize())
  car.step(0.23, {})
  car.step(0.23, on)
  for (const [i, l] of lids.entries())
    assert.ok(l.quaternion.clone().normalize().angleTo(mid[i]) < 1e-5)
  for (let n = 0; n < 48; n++) {
    car.step(0.01, on)
    sample()
  }
  for (const l of lids) assert.ok(Math.abs(l.quaternion.angleTo(new Quaternion()) - 1.84) < 1e-5)
  car.step(1, {})
  assert.ok(car.closed())
  console.log(
    'Минимальные зазоры до стойки, мм',
    gaps.map((x) => x * 1000),
  )
})
test('CF800-5 · клип колёс в GLB соответствует двум метрам пути', async () => {
  const [, car] = await geometry(moto)
  const wheels = car.animations.find((a) => a.name === 'Wheels')
  assert.equal(wheels.tracks.length, 2)
  for (const track of wheels.tracks) {
    const radius = car.group.getObjectByName(track.name.split('.')[0]).userData.radius
    for (const t of track.times) {
      const q = new Quaternion().fromArray(track.createInterpolant().evaluate(t)).normalize()
      assert.ok(
        q.angleTo(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (-2 * t) / radius)) <
          1e-5,
      )
    }
  }
})

test('CF800-5 · обе ноги обходят бак и картер между седлом и ботинками', async () => {
  const [, model] = await geometry(moto)
  const hooks = { apply: () => () => {} }
  const car = mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks, new Texture())
  car.showCrew(1)
  car.steer(0, 22, 0)
  car.root.updateMatrixWorld(true)
  const driver = car.root.getObjectByName('Driver'),
    mesh = driver.children[0]
  mesh.skeleton.update()
  const obstacles = []
  car.group.traverse((o) => {
    if (o.isMesh && !o.isSkinnedMesh && o.material.isMeshStandardMaterial) {
      o.material.side = DoubleSide
      obstacles.push(o)
    }
  })
  for (const s of [-1, 1]) {
    const ray = new Raycaster(new Vector3(), new Vector3(-s, 0, 0))
    let checked = 0
    const knee = driver.getObjectByName((s < 0 ? 'Left' : 'Right') + 'Knee')
    assert.ok(s * knee.getWorldPosition(new Vector3()).x > 0.28)
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      const bone = mesh.skeleton.bones[mesh.geometry.attributes.skinIndex.getX(i)]
      if (!/(Hip|Knee)$/.test(bone.name)) continue
      const v = mesh.localToWorld(mesh.getVertexPosition(i, new Vector3()))
      if (v.x * s <= 0 || v.y > 0.9 || v.z > 0.245) continue
      ray.ray.origin.set(s * 0.65, v.y, v.z)
      const hit = ray.intersectObjects(obstacles, false)[0]
      if (!hit) continue
      const diff = s * (hit.point.x - v.x)

      assert.ok(diff <= 0, hit.object.name + ' выступает над ногой на ' + diff + ' м')
      checked++
    }
    assert.ok(checked > 60)
  }
  car.dispose()
})

test('CF800-5 · замкнутая цепь 520, обе звезды, накат, остановка и сброс', async () => {
  const [, car] = await geometry(moto)
  const get = (name) => car.group.getObjectByName(name)
  const chain = get('DriveChain')
  assert.ok(chain)
  const { front, rear, links, span, pitch } = chain.userData
  assert.deepEqual([front, rear, links, pitch], [16, 45, 122, 0.015875])
  const p = chain.geometry.attributes.position,
    uv = chain.geometry.attributes.uv
  const at = (i) => new Vector3().fromBufferAttribute(p, i)
  const starts = [],
    ends = []
  for (let i = 0; i < p.count; i++) {
    if (uv.getX(i) === 0) starts.push(i)
    if (uv.getX(i) === 61) ends.push(i)
  }
  assert.equal(starts.length, 8)
  for (const i of starts)
    assert.ok(ends.some((j) => at(i).distanceTo(at(j)) < 1e-6 && uv.getY(i) === uv.getY(j)))
  const rearWheel = get('WheelSpin_RX'),
    drive = get('Countershaft')
  const maps = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'].map(
    (k) => (chain.material[k] = new Texture()),
  )
  const rig = moto.createRig({ scene: car.group, animations: car.animations }, moto.chassis)
  const revolution = 2 * Math.PI * rearWheel.userData.radius
  for (const distance of [0, 0.5, 1, 1.25, 2]) {
    rig.resetSpin()
    rig.roll(revolution * distance)
    assert.ok(Math.abs(drive.rotation.x + (2 * Math.PI * distance * 45) / 16) < 1e-7)
    assert.ok(
      Math.abs(
        maps[0].offset.x + distance * 22.5 - Math.round(maps[0].offset.x + distance * 22.5),
      ) < 1e-7,
    )
    const phase = maps[0].offset.x
    for (const speed of [15, 11, 6, 0]) {
      rig.steer(0.023, speed, 1 / 30)
      rig.roll(0)
      for (const map of maps) assert.equal(map.offset.x, phase)
      car.group.updateMatrixWorld(true)
      assert.ok(
        chain
          .localToWorld(new Vector3(0, 0, span))
          .distanceTo(get('Steering_RX').localToWorld(new Vector3(-0.092, 0, 0))) < 1e-6,
      )
      assert.ok(
        chain.getWorldPosition(new Vector3()).distanceTo(drive.getWorldPosition(new Vector3())) <
          1e-6,
      )
    }
  }
  rig.resetSpin()
  assert.equal(maps[0].offset.x, 0)
  assert.equal(rearWheel.rotation.x, 0)
})

test('CF800-5 · непрерывный крен и частичная компенсация шлема при смене дуги', async () => {
  const [, model] = await geometry(moto)
  const hooks = { apply: () => () => {} }
  const car = mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks, new Texture())
  car.showCrew(1)
  const head = car.riderFrame.getObjectByName('Head')
  const up = new Vector3()
  for (const sign of [-1, 1]) {
    let previous = car.riderFrame.rotation.z
    for (let i = 0; i < 60; i++) {
      car.steer(0.035 * sign, 21, 1 / 60)
      const roll = car.riderFrame.rotation.z
      assert.ok(Math.abs(roll - previous) < (i === 0 ? 0.016 : 0.061))
      assert.ok(Math.abs(roll) <= 0.49)
      previous = roll
      if (Math.abs(roll) > 0.1) {
        up.set(0, 1, 0).applyQuaternion(head.getWorldQuaternion(new Quaternion()))
        const ratio = Math.atan2(-up.x, up.y) / roll
        assert.ok(ratio > 0.48 && ratio < 0.6, String(ratio))
      }
    }
    assert.ok(sign * previous > 0.48)
  }
  car.dispose()
})
