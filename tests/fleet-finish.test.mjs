import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { checkFinish } from './finish.mjs'
import { pixels } from '../tools/materials/vinyl.mjs'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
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
      const data = await pixels(label.getImage(), 1024, 4)
      for (let y = 840; y < 955; y++)
        for (let x = 416; x < 655; x++) {
          const i = y * 1024 + x
          assert.equal(data.readUInt32BE(4 * i), 0)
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
