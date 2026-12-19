import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { readFile } from 'node:fs/promises'

test('Карты воды поставляются без потерь, совпадают с генератором и занимают до 1,34 МиБ с mip', async () => {
  const { bakeWater } = await import('../tools/bake-water.mjs')
  const maps = await bakeWater()
  let bytes = 0
  for (const [name, width] of [
    ['ripples', 256],
    ['reflection', 512],
    ['wake', 256],
  ]) {
    const file = await readFile('assets/environment/' + name + '.webp')
    const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
    assert.deepEqual([info.width, info.height, info.channels], [width, 256, 3])
    assert.ok(data.equals(maps[name]), name)
    bytes += (width * 256 * 4 * 4) / 3
  }
  assert.ok(bytes < 1.34 * 1024 ** 2)
})

test('След кормы идёт по дуге, ослабевает с падением скорости, исчезает и сбрасывается', async () => {
  const { createWake } = await import('../src/world/wake.ts')
  const { Texture } = await import('three')
  const wake = createWake(new Texture(), new Texture(), { value: 0 })
  const { mesh } = wake
  const { position, strength } = mesh.geometry.attributes
  const center = (i) =>
    [position.getX(i) + position.getX(i + 1), position.getZ(i) + position.getZ(i + 1)].map(
      (v) => v * 0.5,
    )
  assert.equal(mesh.visible, false)
  for (let i = 0; i <= 40; i++) {
    const t = i * 0.05
    wake.update(20 * Math.sin(0.4 * t), 20 * (1 - Math.cos(0.4 * t)), 0.4 * t, 8, t)
  }
  assert.equal(mesh.visible, true)
  assert.ok(mesh.geometry.drawRange.count >= 60)
  for (let i = 0; i < mesh.geometry.drawRange.count / 3; i += 2) {
    const [x, z] = center(i)
    assert.ok(Math.abs(Math.hypot(x, 20 - z) - 20) < 0.001)
  }
  const [x, z] = center(0)
  const version = position.version
  wake.update(x, z, 0.8, 8, 2)
  assert.equal(position.version, version)
  assert.ok(strength.getX(0) > 0.8)
  wake.update(x + 0.14, z + 0.14, 0.8, 2, 2.1)
  assert.ok(strength.getX(0) < 0.4)
  let gain = 1
  for (let i = 0; i < 60; i++) {
    wake.update(x + 0.14, z + 0.14, 0.8, 0, 2.2 + i * 0.1)
    const max = mesh.visible
      ? Math.max(...strength.array.slice(0, mesh.geometry.drawRange.count / 3 + 2))
      : 0
    assert.ok(max <= gain)
    gain = max
    if (i === 20) assert.ok(gain > 0 && gain < 0.8)
  }
  assert.equal(mesh.visible, false)
  assert.equal(mesh.geometry.drawRange.count, 0)
  wake.update(2, 0, 0, 7, 9)
  wake.update(2.7, 0, 0, 7, 9.1)
  assert.equal(mesh.visible, true)
  wake.update(0, 0, 0, 7, 0)
  assert.equal(mesh.visible, false)
  wake.update(0.7, 0, 0, 7, 0.1)
  wake.update(100, 0, 0, 7, 0.2)
  assert.equal(mesh.visible, false)
  wake.update(100.7, 0, 0, 7, 0.3)
  wake.reset()
  assert.equal(mesh.visible, false)
  assert.equal(mesh.geometry.attributes.position, position)
})

test('Перемотка, остановка, повтор и непрерывность фазы пены при сдвиге окна', async () => {
  const { wakeDemo } = await import('../src/camera/wake.ts')
  const { createWake } = await import('../src/world/wake.ts')
  const { Texture } = await import('three')
  const wake = createWake(new Texture(), new Texture(), { value: 0 })
  const demo = wakeDemo(wake)
  const { geometry } = wake.mesh
  const { position, uv } = geometry.attributes
  const snapshot = () => [
    ...position.array.slice(0, geometry.drawRange.count + 6),
    ...uv.array.slice(0, geometry.drawRange.count / 1.5 + 4),
  ]
  let last = 0
  for (let i = 0; i < 960; i++) {
    const t = i / 60
    demo.view(t, 1.66)
    const v = uv.getY(0)
    assert.ok(Math.abs(v - last) < 0.025)
    last = v
    if (i === 420) assert.ok(demo.stern.speed > 7 && wake.mesh.visible)
    if (i === 540) assert.ok(demo.stern.speed < 4 && wake.mesh.visible)
    if (i === 600) assert.ok(demo.stern.speed === 0 && wake.mesh.visible)
    if (i >= 900) assert.ok(!wake.mesh.visible)
  }
  demo.view(7.13, 1.66)
  const first = snapshot()
  for (const t of [0, 5, 8, 11, 15, 0, 7.13]) demo.view(t, 0.46)
  assert.deepEqual(snapshot(), first)
})
