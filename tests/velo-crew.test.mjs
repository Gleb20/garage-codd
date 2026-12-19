import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Group, Matrix4, Texture, Vector3 } from 'three'
import { mountVehicle } from '../src/rendering/vehicleEffects.js'
import { traffic } from '../src/simulation/traffic.ts'
import { velo } from '../src/vehicles/velo/index.ts'
import { cycleLength } from '../src/world/cycle.ts'
import { geometry } from './vehicle.mjs'
import { faces, tree, collisions } from './clearance.mjs'

async function mount() {
  const [, model] = await geometry(velo)
  const hooks = { apply: () => () => {} }
  return mountVehicle({ ...model, mount: undefined }, new Group(), hooks, hooks, new Texture())
}
function inspect(car) {
  const frame = car.riderFrame
  const get = (name) => frame.getObjectByName(name)
  const rider = get('Driver')
  const skin = rider.children.find((o) => o.material?.colorWrite)
  const scale = velo.seats.driver.scale
  const position = (name) => get(name).getWorldPosition(new Vector3())
  const close = (distance) => assert.ok(Math.abs(distance) < 1e-6, 'Ошибка в метрах ' + distance)
  return {
    rider,
    skin,
    fade: () => skin.material.uniforms.fade.value,
    check() {
      car.root.updateMatrixWorld(true)
      for (const tag of ['Left', 'Right']) {
        const joint = (bone) => position(tag + bone)
        const suffix = tag[0]
        close(joint('Hand').distanceTo(position('Grip_' + suffix)))
        close(joint('Foot').distanceTo(position('Pedal_' + suffix)))
        close(joint('Shoulder').distanceTo(joint('Elbow')) - 0.285 * scale)
        close(joint('Elbow').distanceTo(joint('Hand')) - 0.318 * scale)
        close(joint('Hip').distanceTo(joint('Knee')) - 0.39 * scale)
        const ankle = get(tag + 'Foot').localToWorld(new Vector3(0, 0.076, 0.095))
        close(joint('Knee').distanceTo(ankle) - 0.38 * scale)
      }
    },
  }
}

function obstacles(frame) {
  const result = []
  frame.traverse((mesh) => {
    if (!mesh.isMesh || mesh.isSkinnedMesh) return
    result.push({ mesh, root: tree(faces(mesh, mesh)) })
  })
  return result
}
function penetration(objects, skin, report) {
  const {
    index,
    attributes: { position, skinIndex },
  } = skin.geometry
  const points = Array.from({ length: position.count }, (_, i) =>
    skin.getVertexPosition(i, new Vector3()),
  )
  const local = points.map(() => new Vector3())
  const area = new Box3(),
    part = new Box3(),
    matrix = new Matrix4()
  for (const { mesh, root } of objects) {
    matrix.copy(mesh.matrixWorld).invert().multiply(skin.matrixWorld)
    area.makeEmpty()
    for (let i = 0; i < points.length; i++)
      area.expandByPoint(local[i].copy(points[i]).applyMatrix4(matrix))
    if (!root.bounds.intersectsBox(area)) continue
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i),
        b = index.getX(i + 1),
        c = index.getX(i + 2)
      part.makeEmpty().expandByPoint(local[a]).expandByPoint(local[b]).expandByPoint(local[c])
      if (!root.bounds.intersectsBox(part)) continue
      collisions(
        root,
        {
          name: skin.skeleton.bones[skinIndex.getX(a)].name,
          vertices: [local[a], local[b], local[c]],
          bounds: part,
        },
        report,
      )
    }
  }
}
test('Велопатруль · руки, ноги и посадка на 96 фазах полного оборота с поворотами', async () => {
  const car = await mount()
  const { skin, check } = inspect(car)
  const frame = car.riderFrame
  const body = frame.getObjectByName('Chest')
  const crank = frame.getObjectByName('Crank')
  const parts = obstacles(frame)
  const radius = frame.getObjectByName('WheelSpin_RX').userData.radius
  const angle = (2 * Math.PI) / 96
  let left = 0,
    right = 0
  car.root.position.set(1, 0, 3)
  car.root.rotation.y = 1.33
  for (let i = 0; i < 96; i++) {
    car.steer(0.14 * Math.sin(i * angle * 3), 6, 1 / 60)
    car.roll(radius * 2.5 * angle)
    check()
    left = Math.min(left, body.rotation.z)
    right = Math.max(right, body.rotation.z)
    const pairs = new Set()
    penetration(parts, skin, (key) => pairs.add(key))
    // Нужен контакт таза (нижний пояс общей сетки корпуса) с мягким седлом.
    assert.deepEqual([...pairs], ['Chest × Saddle'], 'Фаза ' + i)
  }
  assert.ok(Math.abs(crank.rotation.x + Math.PI * 2) < 1e-6)
  assert.ok(left < -0.01 && right > 0.01)
  car.dispose()
})

test('Велопатруль · опоры, подножка и исчезновение только после остановки, повторная посадка', async () => {
  const car = await mount()
  const { rider, fade, check } = inspect(car)
  const stand = car.riderFrame.getObjectByName('Kickstand')
  const sim = traffic({ velo: car }, 'velo', { focus() {} }, () => {})
  const drive = { id: 'velo', name: 'drive', park: false }
  const park = { id: 'velo', name: 'home', park: true }
  for (let i = 0; i < Math.ceil(2 * cycleLength); i++) {
    sim.frame(1 / 6, drive, {})
    check()
    assert.equal(fade(), 1)
    assert.equal(sim.mode, 'drive')
  }
  for (const req of [park, drive]) {
    let prev = fade(),
      fading = false,
      movingStand = false
    const target = req.park ? 'park' : 'drive'
    for (let i = 0; i < 960; i++) {
      sim.frame(1 / 60, req, {})
      check()
      const amount = fade()
      if (amount > 0 && amount < 1) {
        fading = true
        assert.equal(sim.road.speed, 0)
        assert.equal(Math.abs(stand.rotation.x), 0)
      }
      if (stand.rotation.x < -1e-6 && stand.rotation.x > -1.6 + 1e-6) {
        movingStand = true
        assert.equal(sim.road.speed, 0)
        assert.equal(amount, 1)
      }
      assert.ok(Math.abs(amount - prev) < 0.055)
      assert.ok(req.park ? prev >= amount : prev <= amount)
      prev = amount
      if (sim.mode === target) break
    }
    assert.ok(fading && movingStand)
    assert.equal(sim.mode, target)
    assert.equal(rider.visible, !req.park)
    if (req.park) {
      assert.equal(sim.frame(0.05, req, {}), false)
      sim.frame(0, { ...req, reset: true }, {})
      check()
    }
  }
  car.dispose()
  assert.equal(rider.parent, null)
})
