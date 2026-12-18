import assert from 'node:assert/strict'
import sharp from 'sharp'
import { plate, pixels } from '../tools/materials/vinyl.mjs'

export async function checkFinish(root, name, size, x, y) {
  const film = root.listMaterials().find((m) => m.getName() === name)
  assert.ok(film, name)
  assert.deepEqual(film.getBaseColorFactor(), [1, 1, 1, 1])
  const coat = film.getExtension('KHR_materials_clearcoat')
  assert.equal(coat?.getClearcoatFactor(), 0.92)
  assert.equal(coat.getClearcoatRoughnessFactor(), 0.095)
  const orm = film.getMetallicRoughnessTexture()
  assert.ok(orm && film.getOcclusionTexture() === orm)
  assert.equal(film.getRoughnessFactor(), 1)
  assert.equal(film.getMetallicFactor(), 1)
  assert.equal(film.getOcclusionStrength(), 1)
  for (const info of [
    film.getOcclusionTextureInfo(),
    film.getNormalTextureInfo(),
    film.getMetallicRoughnessTextureInfo(),
    film.getBaseColorTextureInfo(),
  ])
    assert.equal(info.getTexCoord(), 0)
  const base = await pixels(film.getBaseColorTexture().getImage(), size)
  const packed = await pixels(orm.getImage(), size / 2)
  const normal = await pixels(film.getNormalTexture().getImage(), size / 2)
  assert.equal(base.readUIntBE(3 * (y * size + x), 3), 0x51bc33)
  assert.equal(packed.readUIntBE(3 * ((y >> 1) * (size / 2) + (x >> 1)), 3), 0xff3304)
  const sides = new Set(),
    textures = new Set()
  for (const mesh of root.listMeshes())
    for (const p of mesh.listPrimitives()) {
      const m = p.getMaterial()
      if (m.getNormalTexture()) assert.ok(p.getAttribute('TANGENT'))
      if (!m.getName().startsWith('Plate •')) continue
      assert.deepEqual(m.getBaseColorFactor(), [1, 1, 1, 1])
      assert.equal(m.getRoughnessFactor(), 0.34)
      assert.equal(m.getMetallicFactor(), 0.05)
      textures.add(m.getBaseColorTexture())
      const pos = p.getAttribute('POSITION'),
        uv = p.getAttribute('TEXCOORD_0')
      // Обе стороны читаются снаружи, даже если объединены в один примитив.
      for (let i = 0; i < pos.getCount(); i++) {
        const [x, y, z] = pos.getElement(i, []),
          [u, v] = uv.getElement(i, [])
        sides.add(Math.sign(z))
        assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1)
        for (let j = 0; j < i; j++) {
          const [px, py, pz] = pos.getElement(j, []),
            [pu, pv] = uv.getElement(j, [])
          if (z * pz < 0) continue
          if (Math.abs(x - px) > 0.1) assert.ok((u - pu) * (x - px) * z > 0)
          if (Math.abs(y - py) > 0.04) assert.ok((v - pv) * (y - py) < 0)
        }
      }
    }
  assert.deepEqual(sides, new Set([-1, 1]))
  assert.equal(textures.size, 1)
  const [label] = textures
  const decoded = async (bytes) => sharp(bytes).removeAlpha().raw().toBuffer()
  assert.ok(
    (await decoded(label.getImage())).equals(await decoded(await plate())),
    'Лишняя графика на табличке',
  )
  return { base, normal, packed }
}

export async function checkPoerFinish(root) {
  const { base, normal, packed } = await checkFinish(root, 'Patrol • gloss vinyl', 2048, 1152, 765)
  // Контроль всего старого острова с полями до соседней карты подножки.
  for (const [data, scale, value] of [
    [base, 2, 0x080808],
    [normal, 1, 0x8080ff],
    [packed, 1, 0xff3800],
  ]) {
    for (let y = 522 * scale; y < 582 * scale; y++)
      for (let x = 514 * scale; x < 760 * scale; x++) {
        assert.equal(data.readUIntBE(3 * (y * 1024 * scale + x), 3), value)
      }
  }
}
