import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Group, Quaternion } from 'three'
import { createCrew } from '../src/crew/crew.ts'

const seat = {
  hip: [0, 0, 0],
  scale: 1,
  leftFoot: [-0.13, -0.41, -0.49],
  rightFoot: [0.13, -0.41, -0.49],
  leftHand: [-0.17, 0.35, -0.43],
  rightHand: [0.17, 0.35, -0.43],
}
for (const hat of ['cap', 'motorcycle', 'bicycle', 'tricorn']) {
  test(hat + ' · одна сетка с активным убором, бюджет, слои и освобождение', () => {
    const crew = createCrew({ ...seat, hat })
    const root = new Group().add(crew.root)
    const [depth, skin] = crew.root.children.filter((o) => o.isSkinnedMesh)
    assert.equal(depth.geometry, skin.geometry)
    assert.equal(depth.skeleton, skin.skeleton)
    const geo = skin.geometry
    assert.ok(geo.index.count / 3 <= 4000, String(geo.index.count / 3))
    assert.ok(geo.index.count / 3 > 0)
    assert.ok(depth.renderOrder < skin.renderOrder && skin.renderOrder < 0)
    assert.ok(depth.material.depthWrite && !depth.material.colorWrite)
    assert.ok(!skin.material.depthWrite && skin.material.transparent)
    assert.ok(geo.attributes.normal.array.every(Number.isFinite))
    root.updateMatrixWorld(true)
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3()
    for (let i = 0; i < geo.index.count; i += 3) {
      skin.getVertexPosition(geo.index.getX(i), a)
      skin.getVertexPosition(geo.index.getX(i + 1), b)
      skin.getVertexPosition(geo.index.getX(i + 2), c)
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-16, 'вырожденная грань ' + i / 3)
    }
    skin.skeleton.computeBoneTexture()
    const resources = [geo, depth.material, skin.material, skin.skeleton.boneTexture]
    let disposed = 0
    for (const resource of resources) resource.addEventListener('dispose', () => disposed++)
    crew.dispose()
    assert.equal(disposed, resources.length)
    assert.equal(root.children.length, 0)
  })
}

test('Полный оборот шатунов и поворот руля не разрывают цепочки суставов', () => {
  const crew = createCrew({ ...seat, hat: 'bicycle', lean: -0.22 })
  const get = (name) => crew.root.getObjectByName(name).getWorldPosition(new Vector3())
  for (let i = 0; i <= 120; i++) {
    const angle = (Math.PI * i) / 60
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.sin(angle) * 0.48)
    crew.pedal(angle, 0.13)
    crew.turn(q)
    for (const side of [-1, 1]) {
      const tag = side < 0 ? 'Left' : 'Right'
      const grip = new Vector3(side * 0.17, 0, 0)
        .applyQuaternion(q)
        .add(new Vector3(0, 0.35, -0.43))
      const pedal = new Vector3(
        side * 0.13,
        -0.41 + side * 0.13 * Math.cos(angle),
        -0.49 - side * 0.13 * Math.sin(angle),
      )
      assert.ok(get(tag + 'Foot').distanceTo(pedal) < 1e-6)
      assert.ok(get(tag + 'Hand').distanceTo(grip) < 1e-6)
      assert.ok(Math.abs(get(tag + 'Knee').distanceTo(get(tag + 'Hip')) - 0.39) < 1e-6)
      assert.ok(Math.abs(get(tag + 'Shoulder').distanceTo(get(tag + 'Elbow')) - 0.285) < 1e-6)
    }
  }
  crew.dispose()
})
