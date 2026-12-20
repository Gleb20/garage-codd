import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NodeIO } from '@gltf-transform/core'
import { Group, Matrix4, ShaderLib } from 'three'
import { panels, paintRain } from '../src/rendering/paintRain.js'
import { fleet } from '../src/vehicles/registry.ts'
import { pavementLights, streetLights } from '../src/world/night.js'

test('Лак только на окрашенных деталях пяти дорожных машин, включая крышу и борта кунга', async () => {
  const io = new NodeIO()
  const expected = {
    poer: ['Patrol • gloss vinyl', 'Canopy / green alloy', 'Bumper • patrol wrap'],
    moskvich: ['Zelenka.001'],
    kamaz: ['Zelenka_CODD', 'Enamel'],
    bus: ['MAN • #51BC33'],
    moto: ['Patrol • #51BC33'],
  }
  for (const { id, model } of fleet) {
    const { json } = await io.readAsJSON('public/' + model)
    const painted = (mesh) =>
      mesh.primitives
        .map((p) => json.materials[p.material]?.name)
        .filter((name) => panels.has(name))
    assert.deepEqual(new Set(json.meshes.flatMap(painted)), new Set(expected[id]), id)
    if (id === 'kamaz') {
      const box = json.meshes.find((mesh) => mesh.name === 'BoxBodyParts')
      assert.deepEqual(new Set(painted(box)), new Set(expected.kamaz))
    }
  }
})

test('Сухая ночь и высыхание используют те же движущиеся фонари, что и мокрая дорога', () => {
  const { nearest, add, update, dispose } = streetLights()
  const part = new Group()
  const sections = [{ part, straight: new Group() }]
  add(part, null, 0, new Matrix4().makeTranslation(3, 10.065, 2), null, [1, 1, 1], true)
  update(sections, -4)
  const [lamp] = nearest.value
  assert.deepEqual(lamp.toArray().slice(0, 3), [7, 10, 2])
  assert.ok(lamp.w > 0)
  const weight = lamp.w
  part.position.z = -2
  update(sections, 2)
  assert.deepEqual(lamp.toArray().slice(0, 3), [1, 10, 0])
  assert.ok(lamp.w > weight)
  part.visible = false
  update(sections, 2)
  assert.ok(nearest.value.every((p) => p.w === 0))
  dispose()
})

test('Шейдер кузова сохраняет привязку к влажности покрытия и свету без смены программы', () => {
  const { wet, lampsPower } = pavementLights().uniforms
  const { nearest, dispose } = streetLights()
  const shader = { ...ShaderLib.physical, uniforms: {} }
  const map = { value: null }
  paintRain(shader, { wet, lampsPower, nearest }, map)
  assert.equal(shader.uniforms.paintWet, wet)
  assert.equal(shader.uniforms.paintPower, lampsPower)
  assert.equal(shader.uniforms.paintLamps, nearest)
  assert.equal(shader.uniforms.paintBeads, map)
  assert.match(shader.fragmentShader, /uniform vec4 paintLamps\[6\]/)
  assert.match(shader.fragmentShader, /#include <opaque_fragment>/)
  assert.match(shader.fragmentShader, /#include <normal_fragment_maps>/)
  dispose()
})
