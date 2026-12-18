// Rebuild the offline sources from the original, unmodified "transformed" tree.
// Donor assemblies are never written to disk, even temporarily.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'

const root = process.argv[2]
if (!root) throw Error('Usage: node tools/fleet/import.mjs <transformed> [output]')
const output = process.argv[3] || '.cache/fleet-src'
const provenance = JSON.parse(
  readFileSync(new URL('../../assets/vehicles/fleet.json', import.meta.url)),
)
const draco = 'KHR_draco_mesh_compression'

// Ford's main mesh combines the van with three tyres. Each of the two
// following materials is shared by wheel parts and unrelated body hardware.
// Test in mesh space, before the original node translation, and repack every
// vertex stream in lockstep. These two primitives use tightly packed floats.
function separate(primitive, g, views) {
  function read(index, Type) {
    const a = g.accessors[index],
      v = views[a.bufferView]
    assert.equal(a.componentType, Type === Uint16Array ? 5123 : 5126)
    return new Type(v.buffer, v.byteOffset, v.byteLength / Type.BYTES_PER_ELEMENT)
  }
  const pos = read(primitive.attributes.POSITION, Float32Array)
  const indices = read(primitive.indices, Uint16Array)
  const cut = []
  for (let i = 0; i < pos.length; i += 3) {
    const x = Math.abs(pos[i]),
      y = pos[i + 1] + 0.2169,
      z = pos[i + 2]
    cut.push(
      x > 0.14 && Math.hypot(y, Math.min(Math.abs(z + 0.3387), Math.abs(z - 0.4192))) < 0.075,
    )
  }
  const kept = new Map(),
    triangles = []
  for (let i = 0; i < indices.length; i += 3) {
    const tri = indices.subarray(i, i + 3)
    assert(
      tri.every((v) => cut[v] === cut[tri[0]]),
      'Unexpected triangle across wheel boundary',
    )
    if (cut[tri[0]]) continue
    for (const v of tri) {
      if (!kept.has(v)) kept.set(v, kept.size)
      triangles.push(kept.get(v))
    }
  }
  const rim = primitive.material === 42
  assert.equal(pos.length / 3 - kept.size, rim ? 9868 : 2877)
  assert.equal(indices.length - triangles.length, rim ? 32232 : 6888)
  const idx = g.accessors[primitive.indices]
  idx.count = triangles.length
  views[idx.bufferView] = Buffer.from(Uint16Array.from(triangles).buffer)
  for (const [key, n] of Object.entries(primitive.attributes)) {
    const a = g.accessors[n],
      stream = read(n, Float32Array)
    const stride = stream.length / a.count,
      dst = new Float32Array(kept.size * stride)
    for (const [old, i] of kept)
      dst.set(stream.subarray(old * stride, (old + 1) * stride), i * stride)
    a.count = kept.size
    views[a.bufferView] = Buffer.from(dst.buffer)
    if (key === 'POSITION') {
      const axis = (k) => dst.filter((_, i) => i % 3 === k)
      a.min = [0, 1, 2].map((k) => Math.min(...axis(k)))
      a.max = [0, 1, 2].map((k) => Math.max(...axis(k)))
    }
  }
}

function clean(id, g, bin) {
  const views = g.bufferViews.map((v) => bin.subarray(v.byteOffset, v.byteOffset + v.byteLength))
  if (id === 'ford') {
    const shell = g.meshes[0]
    shell.primitives = shell.primitives.filter((p) => p.material !== 0)
    for (const p of shell.primitives) if ([42, 43].includes(p.material)) separate(p, g, views)
    // The remaining "Rims" material slots now only hold the rear coupling.
    g.materials[42].name = 'Tow fitting'
    g.materials[44].name = 'Tow bracket'
    for (const [index, name] of [
      [0, 'Ford Body'],
      [4, 'Windscreen marking'],
      [5, 'Roof panel'],
      [6, 'Beacon rear'],
      [7, 'Beacon front'],
    ]) {
      g.nodes[index].name = name
      g.meshes[index].name = name
    }
    g.nodes.splice(1, 1)
    g.meshes.splice(1, 1)
    g.materials.shift()
    g.images.splice(0, 2)
    g.textures.splice(0, 2)
    g.textures.forEach((t) => (t.source -= 2))
    for (const m of g.materials) {
      const texture = m.pbrMetallicRoughness?.baseColorTexture
      if (texture) texture.index -= 2
    }
    for (const mesh of g.meshes) for (const p of mesh.primitives) p.material--
  } else {
    g.nodes.length = g.meshes.length = 8
    g.meshes[1].primitives = g.meshes[1].primitives.filter((p) => p.material < 20)
    g.materials.pop()
    g.materials.splice(20, 4)
    for (const mesh of g.meshes)
      for (const p of mesh.primitives) if (p.material >= 24) p.material -= 4
    // Each original WebP fallback pointed to the very same JPEG or PNG.
    g.textures.length = 3
    g.images = [g.images[1], g.images[3]]
    for (const t of g.textures) {
      delete t.extensions
      t.source = t.source === 1 ? 0 : 1
    }
    g.extensionsUsed = g.extensionsUsed.filter((ext) => ext !== 'EXT_texture_webp')
  }
  g.nodes.forEach((node, i) => {
    node.mesh = i
  })
  const children = new Set(g.nodes.flatMap((node) => node.children || []))
  g.scenes[0].nodes = g.nodes.map((_, i) => i).filter((i) => !children.has(i))
  // Rebuild from reachable views, zero-fill only the required alignment bytes.
  const chunks = [],
    accessors = [],
    bufferViews = []
  let length = 0
  function view(i) {
    const v = views[i],
      pad = -length & 3
    chunks.push(Buffer.alloc(pad), v)
    bufferViews.push({ ...g.bufferViews[i], byteOffset: length + pad, byteLength: v.length })
    length += pad + v.length
    return bufferViews.length - 1
  }
  function accessor(i) {
    const a = { ...g.accessors[i] }
    if (a.bufferView !== undefined) a.bufferView = view(a.bufferView)
    return accessors.push(a) - 1
  }
  for (const mesh of g.meshes)
    for (const p of mesh.primitives) {
      for (const key of Object.keys(p.attributes)) p.attributes[key] = accessor(p.attributes[key])
      p.indices = accessor(p.indices)
      const ext = p.extensions?.[draco]
      if (ext) ext.bufferView = view(ext.bufferView)
    }
  g.accessors = accessors
  g.bufferViews = bufferViews
  g.buffers[0].byteLength = length
  return Buffer.concat(chunks)
}

for (const [id, model] of Object.entries(provenance.vehicles)) {
  const src = join(root, id),
    dst = join(output, id, 'source')
  if (existsSync(dst)) throw Error('Use an empty output folder: ' + dst)
  function read(name) {
    assert.equal(basename(name), name)
    const b = readFileSync(join(src, name))
    const expected = model.archive.find((f) => f.file === name)
    assert(expected, name)
    assert.equal(createHash('sha256').update(b).digest('hex'), expected.sha256, name)
    return b
  }
  const name = model.entry
  let bytes = read(name)
  const g = JSON.parse(bytes)
  const bin = g.buffers[0].uri
  let blob = read(bin)
  if (id === 'moskvich' || id === 'ford') {
    blob = clean(id, g, blob)
    bytes = Buffer.from(JSON.stringify(g, null, 2) + '\n')
  }
  mkdirSync(dst, { recursive: true })
  writeFileSync(join(dst, name), bytes)
  writeFileSync(join(dst, bin), blob)
  for (const file of new Set(g.images.map((im) => decodeURIComponent(im.uri))))
    writeFileSync(join(dst, file), read(file))
  console.log(id, bytes.length, blob.length)
}
