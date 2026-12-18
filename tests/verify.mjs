import { checkPoerFinish } from './finish.mjs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { AnimationMixer, LoopOnce, Vector3, Box3, Quaternion } from 'three'
import { pickupRig } from '../src/vehicles/poer/rig.js'
const file = process.argv[2] ?? fileURLToPath(new URL('../public/Poer.glb', import.meta.url))
const original = readFileSync(file)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(file),
  root = doc.getRoot()
const triangles = root
  .listNodes()
  .reduce(
    (acc, node) =>
      acc +
      (node.getMesh()?.listPrimitives() ?? []).reduce(
        (a, p) => a + p.getIndices().getCount() / 3,
        0,
      ),
    0,
  )
const clips = root.listAnimations().map((a) => a.getName())
assert.equal(triangles, 79074, 'Unexpected Poer topology. Review changes to the triangle count.')
assert(triangles <= 80000)
assert.equal(clips.length, 11)
await checkPoerFinish(root)
for (const image of root.listTextures()) assert(image.getImage()?.byteLength > 0)
// Use actual geometry and raw animation data, skip texture decoding only in this Node process.
for (const m of root.listMaterials()) m.dispose()
for (const image of root.listTextures()) image.dispose()
const bytes = await io.writeBinary(doc)
const model = await new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  '',
)
const scene = model.scene
const get = (k) => {
  const n = scene.getObjectByName(k)
  assert(n, k)
  return n
}
const wheel = get('SteeringWheel')
assert.equal(scene.getObjectsByProperty('name', 'SteeringWheel').length, 1)
assert.equal(wheel.parent, get('Cabin'))
assert.equal(
  wheel.children.reduce((sum, o) => sum + o.geometry.index.count / 3, 0),
  722,
)
const axis = new Vector3(0, 0.359, 1).normalize()
assert.ok(wheel.position.distanceTo(new Vector3(-0.304, 1.218, -0.735)) < 1e-6)
const mixer = new AnimationMixer(scene)
const times = [0, 0.19, 0.41, 0.69, 1.08, 1.44]
const tags = ['FL', 'FR', 'RL', 'RR']
const local = (parent, child) => parent.matrixWorld.clone().invert().multiply(child.matrixWorld)
const close = (m, b) => m.elements.every((x, i) => Math.abs(x - b.elements[i]) < 1e-5)
scene.updateMatrixWorld(true)
const zero = tags.map((k) => local(get('Steering_' + k), get('BrakeCaliper_' + k)))
const wheels = tags.map((k) =>
  ['Tire_', 'Rim_', 'BrakeDisc_'].map((n) => local(get('WheelSpin_' + k), get(n + k))),
)
const run = (names) =>
  names.map((name) =>
    mixer
      .clipAction(model.animations.find((c) => c.name === name))
      .setLoop(LoopOnce, 1)
      .play(),
  )
const roll = run(['Wheels', 'Steering'])
roll.forEach((a) => (a.clampWhenFinished = true))
for (const t of [...times, ...times.slice().reverse()]) {
  mixer.setTime(t)
  scene.updateMatrixWorld(true)
  const turn = get('Steering_FL').rotation.y
  assert.ok(Math.abs(turn - get('Steering_FR').rotation.y) < 1e-6)
  assert.ok(
    wheel.quaternion
      .clone()
      .normalize()
      .angleTo(new Quaternion().setFromAxisAngle(axis, turn * 15)) < 1e-5,
  )
  tags.forEach((k, i) => {
    const hub = get('Steering_' + k),
      spin = get('WheelSpin_' + k)
    assert(close(local(hub, get('BrakeCaliper_' + k)), zero[i]))
    assert(Math.abs(Math.abs(spin.quaternion.w) - Math.abs(Math.cos((Math.PI * t) / 1.6))) < 0.0001)
    for (const [j, n] of ['Tire_', 'Rim_', 'BrakeDisc_'].entries())
      assert(close(local(spin, get(n + k)), wheels[i][j]))
  })
}
mixer.stopAllAction()
const rig = pickupRig(model)
const tick = (active, steps) => {
  for (let i = 0; i < steps; i++) {
    rig.step(1 / 60, active)
    const { Hatch, Tailgate, Tray } = rig.clips
    if (Tray.t > 0.001) assert(Tailgate.t >= Tailgate.d - 0.0001)
    if (Tailgate.t > 0.001) assert(Hatch.t >= Hatch.d - 0.0001)
  }
}
for (const n of [10, 65, 123, 159, 230]) {
  tick({ cargo: true }, n)
  tick({}, 14)
  tick({ cargo: true }, 32)
  tick({}, 242)
  assert.equal(rig.clips.Hatch.t, 0)
  assert.equal(get('TraySlide').position.z, 0)
}
const frames = new Set(),
  beacons = new Set()
rig.setNight(true)
for (let i = 0; i < 300; i++) {
  tick({ cargo: true, display: true, beacon: true, left: true, right: true }, 1)
  const count = scene.getObjectsByProperty('visible', true).filter((n) => n.name.startsWith('LED_'))
  if (i > 95) {
    assert.equal(count.length, 1)
    frames.add(count[0].name)
  }
  beacons.add([0, 1, 2].map((n) => +get('BeaconFlash_' + n).visible).join(''))
}
assert.equal(frames.size, 50)
assert(beacons.size >= 3)
assert(Math.abs(get('TraySlide').position.z - 0.95) < 1e-5)
assert.equal(get('TrayEquipment').parent, get('TraySlide'))
assert(get('HeadlightsOn').visible)
tick({}, 248)
assert(get('HeadlightsOn').visible && rig.closed())
rig.setNight(false)
for (const n of ['HeadlightsOn', 'BeaconFlash_0', 'BeaconFlash_1', 'BeaconFlash_2', ...frames])
  assert.equal(get(n).visible, false)
scene.updateMatrixWorld(true)
const bounds = new Box3().setFromObject(scene, true).getSize(new Vector3()).toArray()
const out = {
  triangles,
  dimensionsXYZ: bounds,
  sha256: createHash('sha256').update(original).digest('hex'),
  bytes: original.length,
  clips,
  frames: frames.size,
  beacons: [...beacons],
  wheelSampleTimes: times,
  passes: true,
}
const { testDrive } = await import('./traffic.mjs')
testDrive(rig, scene)
console.log(out)
