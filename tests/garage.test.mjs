import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { fleet } from '../src/vehicles/registry.ts'
import { isWheelPivot } from '../src/vehicles/wheels.ts'
import { unpack } from '../src/world/masks.ts'
import { reflections } from '../src/rendering/reflections.js'

test('Playable assets have complete animation and camera definitions', () => {
  assert.equal(new Set(fleet.map((v) => v.id)).size, fleet.length)
  for (const vehicle of fleet) {
    const buffer = readFileSync('public/' + vehicle.model)
    assert.equal(buffer.toString('utf8', 0, 4), 'glTF')
    const gltf = JSON.parse(buffer.toString('utf8', 20, 20 + buffer.readUInt32LE(12)))
    assert.deepEqual((gltf.animations || []).map((a) => a.name).sort(), [...vehicle.clips].sort())
    for (const [key] of vehicle.actions) assert.ok(vehicle.views[key], key)
    if (!vehicle.clips.length) {
      const wheels = gltf.nodes.filter(isWheelPivot)
      assert.equal(wheels.length, 4)
      assert.ok(wheels.every((w) => w.extras.radius > 0))
      assert.ok(!gltf.meshes.some(isWheelPivot))
    }
  }
})
test('There are three baked shadow maps per section', () => {
  const bytes = gunzipSync(readFileSync('assets/environment/road-shadows.bin'))
  const masks = unpack(bytes, 6)
  assert.equal(masks.length, 6)
  for (const m of masks) {
    for (const texture of [m.bridge, ...m.sides]) {
      const { data, width, height } = texture.image
      assert.equal(data.length, width * height)
      assert.ok(data.some((v) => v < 240))
      texture.dispose()
    }
  }
})
test('Hidden truck costs no reflection passes and render state survives interruptions', () => {
  const gl = {
    shadowMap: { autoUpdate: true },
    getRenderTarget: () => null,
    setRenderTarget() {},
    render() {
      throw Error('test interruption')
    },
  }
  const models = { visible: true }
  const probe = reflections(gl, {}, models)
  assert.throws(() => probe.update(false), /test interruption/)
  assert.equal(models.visible, true)
  assert.equal(gl.shadowMap.autoUpdate, true)
  assert.doesNotThrow(() => probe.update(false, false, false))
  probe.dispose()
})

import { Group, Mesh, MeshStandardMaterial } from 'three'
import { underpass } from '../src/world/shadow.js'
test('Reusing the cached Poer restores shader hooks between mounts', () => {
  const group = new Group()
  const paint = new MeshStandardMaterial({ name: 'Patrol vinyl' })
  const plastic = new MeshStandardMaterial({ name: 'dashboard' })
  group.add(new Mesh(undefined, paint), new Mesh(undefined, plastic))
  const pristine = [paint, plastic].map((m) => [m.onBeforeCompile, m.customProgramCacheKey])
  for (let pass = 0; pass < 2; pass++) {
    const probe = reflections({}, {}, group)
    const shadows = underpass()
    probe.apply(group)
    shadows.apply(group)
    for (const mat of [paint, plastic]) {
      const shader = {
        uniforms: {},
        fragmentShader: '#include <lights_fragment_begin>\n#include <opaque_fragment>',
      }
      mat.onBeforeCompile(shader, {})
      assert.equal(shader.fragmentShader.match(/uniform sampler2D bridgeMap/g)?.length, 1)
    }
    shadows.dispose()
    probe.dispose()
    assert.deepEqual(
      [paint, plastic].map((m) => [m.onBeforeCompile, m.customProgramCacheKey]),
      pristine,
    )
  }
})
