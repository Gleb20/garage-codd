import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { Box3, Frustum, Group, Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cameraRig } from '../src/camera/controller.js'
import { traffic } from '../src/simulation/traffic.ts'
import { fleet, primary } from '../src/vehicles/registry.ts'

// Use the actual meshes, without requiring browser texture decoders.
async function geometry(vehicle) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read('public/' + vehicle.model)
  const root = doc.getRoot()
  for (const resource of [...root.listMaterials(), ...root.listTextures()]) resource.dispose()
  const bytes = await io.writeBinary(doc)
  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  const size = new Box3().setFromObject(scene, true).getSize(new Vector3())
  return [
    vehicle.id,
    {
      root: new Group().add(scene),
      length: vehicle === primary ? 5.31 : size.z,
      height: vehicle === primary ? 2.12 : size.y,
      views: vehicle.views,
      roll() {},
    },
  ]
}

function inView(car, frustum) {
  if (!car.root.visible) return false
  car.root.updateMatrixWorld(true)
  let found = false
  const p = new Vector3()
  car.root.traverseVisible((mesh) => {
    if (found || !mesh.isMesh || !frustum.intersectsObject(mesh)) return
    const positions = mesh.geometry.attributes.position
    for (let i = 0; i < positions.count; i++) {
      p.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld)
      if (frustum.containsPoint(p)) {
        found = true
        break
      }
    }
  })
  return found
}

test('At least one vehicle stays in frame throughout each portrait handover', async (t) => {
  const cars = Object.fromEntries(await Promise.all(fleet.map(geometry)))
  const width = 390,
    height = 844,
    dt = 1 / 60
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia')
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'matchMedia', previous)
    else delete globalThis.matchMedia
  })
  const failures = []
  const exchanges = ['moskvich', 'kamaz', 'poer', 'kamaz', 'moskvich', 'poer']
  for (const touch of [false, true])
    for (const startView of ['home', 'drive', 'cabin']) {
      const park = startView !== 'drive'
      const cabin = startView === 'cabin'
      const touchFrame = cabin ? 24 : 7
      const camera = new PerspectiveCamera(35.8, width / height, 0.045, 420)
      camera.position.set(-6, 3, -7)
      const orbit = new OrbitControls(camera, null)
      orbit.domElement = new EventTarget()
      const rig = cameraRig(orbit, camera, { width, height }, primary.views)
      const sim = traffic(cars, primary.id, rig, () => {})
      const frustum = new Frustum(),
        matrix = new Matrix4()
      const step = (req) => {
        sim.frame(dt, req, {})
        rig.frame(dt, sim.road)
        camera.updateMatrixWorld()
      }
      const name = park ? 'home' : 'drive'
      for (const id of Object.keys(cars)) cars[id].root.visible = id === primary.id
      const start = { id: primary.id, park, name: startView }
      for (let i = 0; i < 900; i++) step(start)
      assert.equal(orbit.enabled, !cabin)
      for (const id of cabin ? ['moskvich'] : exchanges) {
        const from = sim.current
        const req = { id, park, name }
        const empty = []
        for (let frame = 1; frame <= 270; frame++) {
          step(req)
          if (touch && frame === touchFrame) {
            assert.equal(sim.mode, 'swap')
            // Exercise the guard even if a gesture already started before the lock.
            orbit.dispatchEvent({ type: 'start' })
          }
          if (sim.mode !== 'swap') continue
          assert.equal(orbit.enabled, false, 'Orbit must stay locked until the swap ends')
          frustum.setFromProjectionMatrix(
            matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
          )
          if (![cars[from], cars[id]].some((car) => inView(car, frustum))) empty.push(frame)
        }
        assert.equal(sim.current, id)
        assert.equal(orbit.enabled, true)
        if (empty.length) failures.push({ touch, startView, from, id, empty })
      }
    }
  assert.deepEqual(failures, [])
})
