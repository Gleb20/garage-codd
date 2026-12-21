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
    const { chassis, dimensions, seats, points, tour, views } = vehicle
    assert.ok(Object.values(dimensions).every((n) => Number.isFinite(n) && n > 0))
    assert.ok(Number.isFinite(chassis.wheelbase) && chassis.wheelbase >= 0)
    const wheels = gltf.nodes.filter(
      (node) => isWheelPivot(node) || chassis.pivots.includes(node.name),
    )
    assert.deepEqual(wheels.map((w) => w.name).sort(), [...chassis.pivots].sort())
    assert.equal(new Set(chassis.pivots).size, chassis.pivots.length)
    for (const w of wheels) assert.ok((chassis.radius ?? w.extras?.radius) > 0)
    assert.ok(!gltf.meshes.some(isWheelPivot))
    const keys = new Set(Object.keys(points).filter((id) => points[id].action))
    for (const { view, position } of Object.values(points)) {
      assert.ok(views[view])
      assert.ok(position.every(Number.isFinite))
    }
    for (const seat of Object.values(seats)) {
      assert.ok(seat.scale > 0 && Number.isFinite(seat.lean ?? 0))
      for (const pos of [seat.hip, seat.leftHand, seat.rightHand, seat.leftFoot, seat.rightFoot])
        assert.ok(pos.length === 3 && pos.every(Number.isFinite))
    }
    if (tour) {
      assert.equal(tour.cues[0][0], 0)
      let previous = -1
      for (const [ms, name, active] of tour.cues) {
        assert.ok(ms > previous && views[name] && Object.keys(active).every((k) => keys.has(k)))
        previous = ms
      }
    }
  }
})
test('There are three baked shadow maps per section', () => {
  const bytes = gunzipSync(readFileSync('assets/environment/road-shadows.bin'))
  const masks = unpack(bytes)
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

test('MAN · стекло и чёрный лак используют текущую карту света, плёнка остаётся матовой', () => {
  const cabin = new Group()
  const names = [
    'MAN • Панорамное стекло',
    'MAN • Стекло кабины',
    'MAN • Чёрный глянец',
    'Privacy glass',
    'MAN • Серая плёнка',
  ]
  const surfaces = names.map((name) => new MeshStandardMaterial({ name }))
  for (const mat of surfaces) cabin.add(new Mesh(undefined, mat))
  const original = surfaces.map((m) => m.onBeforeCompile)
  const scene = { environment: { time: 'day' } }
  const mirror = reflections({}, scene, cabin)
  const bus = fleet.find((vehicle) => vehicle.id === 'bus')
  assert.equal(bus.reflections, 'environment')
  const lamps = { nearest: { value: [] }, lampsPower: { value: 1 }, wet: { value: 0 } }
  const restore = mirror.apply(cabin, bus.reflections, lamps)
  const maps = surfaces.map((mat, i) => {
    const shader = {
      uniforms: {},
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <opaque_fragment>',
    }
    mat.onBeforeCompile(shader, {})
    assert.equal(shader.fragmentShader.includes('vOuterPane>.5) diffuseColor.a'), i === 3)
    if ([0, 1, 3].includes(i)) {
      assert.equal(shader.uniforms.glassLamps, lamps.nearest)
      assert.equal(shader.uniforms.glassPower, lamps.lampsPower)
      assert.equal(shader.uniforms.glassWet, lamps.wet)
      assert.match(shader.fragmentShader, /gl_FrontFacing/)
      assert.match(shader.fragmentShader, /#ifndef FLIP_SIDED/)
      assert.equal(shader.vertexShader.includes('sign(position.x)'), i !== 0)
    } else assert.equal(shader.uniforms.glassLamps, undefined)
    return shader.uniforms.streetReflection
  })
  assert.equal(maps.pop(), undefined)
  for (const time of ['day', 'night']) {
    if (time === 'night') scene.environment = { time }
    for (const map of maps) assert.equal(map.value, scene.environment)
  }
  restore()
  assert.equal(mirror.bindings, 0)
  assert.deepEqual(
    surfaces.map((m) => m.onBeforeCompile),
    original,
  )
  mirror.dispose()
})
