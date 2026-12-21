import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, Color, Group, Matrix4, MeshStandardMaterial, Vector3 } from 'three'
import { batches } from '../src/world/batches.js'
import { inspectionLights } from '../src/world/parking.js'
import { streetLights } from '../src/world/night.js'
import { block, lane } from '../src/world/ring.ts'

function yard(t) {
  const part = new Group(),
    straight = new Group(),
    service = new Group(),
    lot = new Group()
  const lights = streetLights(),
    solid = new MeshStandardMaterial(),
    box = new BoxGeometry()
  const parts = batches(lot, { lights, solid, box })
  lot.position.x = lane
  service.add(lot)
  inspectionLights(parts)
  parts.end()
  lights.finish()
  const tile = { part, straight, service, lot, enabled: true }
  t.after(() => {
    lights.dispose()
    solid.dispose()
    box.dispose()
    lot.children.find((mesh) => mesh.isInstancedMesh).dispose()
  })
  return { lights, tile }
}

test('Прожекторы в общем наборе стоянки направлены на площадку и гаснут днём', (t) => {
  const { lights, tile } = yard(t)
  const { lot } = tile
  assert.equal(lot.children.length, 2)
  const mesh = lot.children.find((m) => m.isInstancedMesh)
  assert.ok(mesh && !mesh.castShadow)
  const glow = lot.getObjectByName('Street_glow')
  assert.equal(glow.geometry.attributes.position.count, 4)
  lights.toggle(1)
  assert.ok(glow.visible)
  const color = new Color(),
    matrix = new Matrix4()
  const sides = new Set()
  for (let i = 0; i < mesh.count; i++) {
    mesh.getColorAt(i, color)
    if (color.r < 1) continue
    mesh.getMatrixAt(i, matrix)
    const source = new Vector3().setFromMatrixPosition(matrix)
    const aim = new Vector3().setFromMatrixColumn(matrix, 0)
    assert.ok(Math.abs(source.x) > 9 && source.y > 5 && aim.y < 0)
    const target = source.clone().addScaledVector(aim, -source.y / aim.y)
    assert.ok(Math.abs(target.x) < 0.001 && Math.abs(target.z) < 4 && target.z * source.z > 0)
    sides.add(Math.sign(source.x) + ',' + Math.sign(target.z))
  }
  assert.equal(sides.size, 4)
  lights.toggle(0)
  assert.equal(glow.visible, false)
  for (let i = 0; i < mesh.count; i++) {
    mesh.getColorAt(i, color)
    assert.ok(color.r <= 1)
  }
})

test('Оба края плиты получают пятно только в варианте со съездом', (t) => {
  const { lights, tile } = yard(t)
  const map = lights.pools(tile, tile)
  t.after(() => map.dispose())
  const { data, width } = map.image
  for (const z of [0, block - 1]) {
    const center = 2 * (z * width + lane + 44)
    assert.ok(data[center + 1] > 200)
    assert.equal(data[center], 0)
    assert.equal(data[center + 1 + 2 * 8], 0)
  }
})

test('Заполнение меняется плавно, панели не занимают места фонарей за пределами двора', (t) => {
  const { lights, tile } = yard(t)
  const update = (x, dz) => {
    tile.service.position.z = dz
    lights.update([tile], x)
    return lights.inspection.value
  }
  const sources = () => lights.nearest.value.filter((l) => l.w > 0)
  assert.ok(update(lane, 0) > 0.8)
  assert.equal(sources().length, 4)
  const last = sources().map((p) => p.clone())
  update(lane + 1, 1)
  for (const point of last)
    assert.ok(
      sources().some(
        (p) => Math.abs(p.x + 1 - point.x) < 0.001 && Math.abs(p.z - 1 - point.z) < 0.001,
      ),
    )
  let previous = 0
  for (let step = -200; step <= 200; step++) {
    const current = update(lane, step * 0.1)
    assert.ok(Math.abs(current - previous) < 0.02)
    previous = current
  }
  for (const x of [-3.75, 76]) {
    assert.equal(update(x, 0), 0)
    assert.equal(sources().length, 0)
  }
  tile.enabled = false
  assert.equal(update(lane, 0), 0)
  assert.equal(sources().length, 0)
})
