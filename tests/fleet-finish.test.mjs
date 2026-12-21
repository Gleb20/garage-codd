import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { checkFinish } from './finish.mjs'
import { pixels } from '../tools/materials/vinyl.mjs'
import { windshieldTexture } from '../tools/kamaz/windshield.mjs'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)

test('КамАЗ · все 2 492 восстановленные грани кабины с запасом лежат на чистом виниле', async () => {
  const root = (await io.read('public/fleet/kamaz.glb')).getRoot()
  const shell = root
    .listNodes()
    .find((node) => node.getName() === 'Body')
    .getMesh()
  const cabin = shell.listPrimitives().find((p) => p.getMaterial().getName() === 'Zelenka_CODD')
  const uv = cabin.getAttribute('TEXCOORD_0')
  const ids = cabin.getIndices().getArray()
  // На исходной кабине этот квадрат не используется. После сварки вершин
  // считаем треугольники по индексам и проверяем все три угла каждого.
  let repaired = 0
  for (let i = 0; i < ids.length; i += 3) {
    let inside = 0
    for (let j = i; j < i + 3; j++) {
      const [u, v] = uv.getElement(ids[j], [])
      if (Math.abs(u * 1024 - 512) <= 64 && Math.abs(v * 1024 - 896) <= 64) inside++
    }
    if (!inside) continue
    assert.equal(inside, 3, 'Грань вышла за пределы участка винила')
    repaired++
  }
  assert.equal(repaired, 2492)
  // Включаем всю внутреннюю область и ещё 48 пикселей с каждой стороны.
  // Проверяем карты из поставки, включая границы и внутренность граней.
  const material = cabin.getMaterial()
  for (const [texture, scale, expected] of [
    [material.getBaseColorTexture(), 1, 0x51bc33],
    [material.getNormalTexture(), 2, 0x8080ff],
    [material.getMetallicRoughnessTexture(), 2, 0xff3304],
  ]) {
    const side = 1024 / scale
    const map = await pixels(texture.getImage(), side)
    for (let y = (896 - 112) / scale; y < (896 + 112) / scale; y++)
      for (let x = (512 - 112) / scale; x < (512 + 112) / scale; x++)
        assert.equal(
          map.readUIntBE(3 * (y * side + x), 3),
          expected,
          `${texture.getName()} (${x}, ${y})`,
        )
  }
})

for (const [id, name] of [
  ['kamaz', 'Zelenka_CODD'],
  ['moskvich', 'Zelenka.001'],
]) {
  test(id + ' · винил, альфа, таблички и бюджет с колёсами', async () => {
    const root = (await io.read('public/fleet/' + id + '.glb')).getRoot()
    const { base, normal, packed } = await checkFinish(root, name, 1024, 800, 400)
    const triangles = root
      .listNodes()
      .flatMap((n) => n.getMesh()?.listPrimitives() ?? [])
      .reduce((sum, p) => sum + p.getIndices().getCount() / 3, 0)
    assert.ok(triangles <= 80000)
    assert.ok(normal.some((c, i) => i % 3 !== 2 && c !== 128))
    assert.ok(packed.some((c, i) => i % 3 === 1 && c === 68))
    if (id === 'kamaz') {
      const dash = root.listTextures().find((t) => t.getName() === 'Textures')
      const dashboard = await pixels(dash.getImage(), 512)
      for (let y = 112; y < 176; y++)
        for (let x = 160; x < 312; x++) assert.equal(dashboard.readUIntBE(3 * (512 * y + x), 3), 0)
      const label = root.listTextures().find((t) => t.getName() === 'Transparent_png')
      // В поставке вместо всего листа с исходным индексом только два слова.
      assert.deepEqual(label.getImage(), new Uint8Array(await windshieldTexture()))
      for (let y = 840; y < 955; y++)
        for (let x = 416; x < 655; x++) {
          const i = y * 1024 + x
          assert.equal(base.readUIntBE(3 * i, 3), 0x51bc33)
        }
    } else {
      const decal = root.listMaterials().find((m) => m.getName() === 'Zelenka.png.002')
      assert.equal(decal.getAlphaMode(), 'MASK')
      const before = await pixels('assets/vehicles/moskvich/source/Zelenka.png', 1024, 4)
      const after = await pixels(decal.getBaseColorTexture().getImage(), 1024, 4)
      for (let i = 3; i < before.length; i += 4) assert.equal(after[i], before[i])
    }
  })
}
