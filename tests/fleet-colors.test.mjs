import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Document, NodeIO } from '@gltf-transform/core'
import { packVertexColors } from '../tools/fleet/build.mjs'

test('COLOR_0 · округление общих RGB не меняет позиции и другие форматы', () => {
  const doc = new Document()
  const rgb = doc
    .createAccessor()
    .setType('VEC3')
    .setArray(new Float32Array([0, 0.5, 1]))
  const rgba = doc
    .createAccessor()
    .setType('VEC4')
    .setArray(new Float32Array([0, 0, 0, 1]))
  const bytes = doc
    .createAccessor()
    .setType('VEC3')
    .setArray(new Uint8Array([0, 55, 255]))
    .setNormalized(true)
  const primitives = [rgb, rgb, rgba, bytes].map((a) =>
    doc.createPrimitive().setAttribute('COLOR_0', a),
  )
  primitives[0].setAttribute('POSITION', rgb)
  packVertexColors(primitives)
  const [a, b, c, d] = primitives.map((p) => p.getAttribute('COLOR_0'))
  assert.equal(a, b)
  assert.deepEqual(a.getArray(), new Uint16Array([0, 32768, 65535]))
  assert.ok(a.getNormalized())
  assert.deepEqual(primitives[0].getAttribute('POSITION').getArray(), new Float32Array([0, 0.5, 1]))
  assert.equal(c, rgba)
  assert.equal(d, bytes)
  packVertexColors(primitives)
  assert.equal(primitives[0].getAttribute('COLOR_0'), a)
  assert.deepEqual(a.getArray(), new Uint16Array([0, 32768, 65535]))
})

test('COLOR_0 · ошибочный канал не должен перейти через границу Uint16', () => {
  const doc = new Document()
  for (const value of [-0.01, 1.01, NaN, Infinity]) {
    const color = doc
      .createAccessor()
      .setType('VEC3')
      .setArray(new Float32Array([1, value, 0]))
    const p = doc.createPrimitive().setAttribute('COLOR_0', color)
    assert.throws(() => packVertexColors([p]), /COLOR_0/)
  }
})

for (const id of ['bus', 'kamaz', 'moskvich', 'moto']) {
  test(id + ' · нормализованные RGB16 с отдельным выровненным буфером', async () => {
    const { json } = await new NodeIO().binaryToJSON(readFileSync('public/fleet/' + id + '.glb'))
    const primitives = json.meshes.flatMap((m) => m.primitives)
    const colors = primitives.map((p) => p.attributes.COLOR_0).filter((i) => i !== undefined)
    const unique = new Set(colors)
    assert.ok(unique.size > 0 && unique.size < colors.length, 'Потеряны общие цвета после dedup')
    for (const i of unique) {
      const color = json.accessors[i]
      assert.equal(color.componentType, 5123)
      assert.equal(color.type, 'VEC3')
      assert.equal(color.normalized, true)
      const view = json.bufferViews[color.bufferView]
      assert.equal(view.byteStride, 8)
      assert.equal(view.byteLength, color.count * 8)
      assert.equal(((view.byteOffset ?? 0) + (color.byteOffset ?? 0)) % 4, 0)
    }
  })
}
