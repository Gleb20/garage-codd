// Offline build from the two bundled, checked source trees.
// Derivatives are self-contained, in metres, with Y up, heading -Z.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, tangents, unweld, weld } from '@gltf-transform/functions'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { generateTangents } from 'mikktspace'
import draco from 'draco3dgltf'
import { assemble } from '../moskvich/model.mjs'
import { finish, plates } from './finish.mjs'

const root = fileURLToPath(new URL('../../assets/vehicles/', import.meta.url))
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco.createDecoderModule() })
const sha = (data) => createHash('sha256').update(data).digest('hex')
function source(id) {
  return io.read(join(root, id, 'source', id + '.gltf'))
}

// Keep the truck's original UVs, tyre profile and hand-painted maps. The 19
// original tread facets put the rotating tyre up to 8 mm through the floor.
// Split only the long circumferential edges and round the two outer bands.
function roundTread(geometry, ids, radius) {
  const { position, normal, uv } = geometry.attributes
  const V = T.Vector3
  function vertex(i) {
    const p = new V().fromBufferAttribute(position, i)
    if (Math.hypot(p.y, p.z) > 0.615) {
      const k = (radius - Math.abs(p.x) * 0.052) / Math.hypot(p.y, p.z)
      p.y *= k
      p.z *= k
    }
    return {
      p,
      n: new V().fromBufferAttribute(normal, i),
      uv: new T.Vector2().fromBufferAttribute(uv, i),
    }
  }
  const P = [],
    N = [],
    UV = []
  function triangle(a, b, c) {
    for (const [from, to, other] of [
      [a, b, c],
      [b, c, a],
      [c, a, b],
    ]) {
      const p = from.p,
        q = to.p,
        r = Math.hypot(p.y, p.z),
        s = Math.hypot(q.y, q.z)
      if (r < 0.57 || s < 0.57 || (p.y * q.y + p.z * q.z) / (r * s) > 0.979) continue
      const m = p.clone().lerp(q, 0.5)
      const k = ((r + s) * 0.5) / Math.hypot(m.y, m.z)
      m.y *= k
      m.z *= k
      const middle = {
        p: m,
        n: from.n.clone().lerp(to.n, 0.5).normalize(),
        uv: from.uv.clone().lerp(to.uv, 0.5),
      }
      triangle(from, middle, other)
      triangle(middle, to, other)
      return
    }
    for (const v of [a, b, c]) {
      P.push(...v.p.toArray())
      N.push(...v.n.toArray())
      UV.push(...v.uv.toArray())
    }
  }
  for (let i = 0; i < ids.length; i += 3)
    triangle(vertex(ids[i]), vertex(ids[i + 1]), vertex(ids[i + 2]))
  return new T.BufferGeometry()
    .setAttribute('position', new T.Float32BufferAttribute(P, 3))
    .setAttribute('normal', new T.Float32BufferAttribute(N, 3))
    .setAttribute('uv', new T.Float32BufferAttribute(UV, 2))
}

export const converted = ['kamaz', 'moskvich']

export async function build(id) {
  if (!converted.includes(id)) throw Error('Unsupported conversion: ' + id)
  const truck = id === 'kamaz'
  const doc = await source(id),
    g = doc.getRoot()
  const out = new Document(),
    scene = out.createScene(id),
    buffer = out.createBuffer()
  out.getRoot().setDefaultScene(scene)
  const { vinyl, label } = await finish(out, g, truck)
  const body = out.createMesh('Shell')
  scene.addChild(out.createNode('Body').setMesh(body))
  const accessor = (type, arr) => out.createAccessor().setType(type).setArray(arr).setBuffer(buffer)
  const textures = new Map()
  function texture(t) {
    if (!textures.has(t))
      textures.set(
        t,
        out.createTexture(t.getName()).setMimeType(t.getMimeType()).setImage(t.getImage()),
      )
    return textures.get(t)
  }
  const mats = new Map()
  function material(src, origin) {
    const i = g.listMaterials().indexOf(src)
    const pane = !truck && i === 15 && origin.startsWith('Salon_')
    const key = pane ? 'cabin' : i
    if (mats.has(key)) return mats.get(key)
    const m = out
      .createMaterial(pane ? 'Solar glass' : src.getName())
      .setBaseColorFactor(src.getBaseColorFactor())
      .setDoubleSided(true)
      .setRoughnessFactor(Math.max(0.16, src.getRoughnessFactor()))
      .setMetallicFactor(Math.min(0.86, src.getMetallicFactor()))
      .setAlphaMode(src.getAlphaMode())
      .setAlphaCutoff(src.getAlphaCutoff())
    if (src.getBaseColorTexture()) m.setBaseColorTexture(texture(src.getBaseColorTexture()))
    if (src.getNormalTexture()) {
      m.setNormalTexture(texture(src.getNormalTexture()))
      const ao = g.listTextures().find((t) => t.getName().endsWith('_ao'))
      if (ao) m.setOcclusionTexture(texture(ao)).setOcclusionStrength(0.8)
    }
    const glow = src.getEmissiveFactor()
    if (glow.some((v) => v > 0)) m.setEmissiveFactor(glow.map((v) => v * 0.6))
    if (i === (truck ? 1 : 9)) vinyl(m)
    if (truck && i === 20)
      m.setMetallicFactor(0.02)
        .setRoughnessFactor(0.78)
        .setBaseColorFactor([0.024, 0.025, 0.028, 1])
    if (truck && i === 22)
      m.setMetallicFactor(0.56).setRoughnessFactor(0.33).setBaseColorFactor([0.12, 0.13, 0.145, 1])
    if (!truck && [1, 3, 4, 6, 7, 11, 12, 19].includes(i))
      m.setBaseColorFactor([0.018, 0.021, 0.025, 1]).setMetallicFactor(i === 7 ? 0.65 : 0.19)
    if ((truck && i === 24) || pane)
      m.setBaseColorFactor([0.033, 0.061, 0.084, 0.61])
        .setMetallicFactor(0.17)
        .setRoughnessFactor(0.12)
    else if (src.getAlphaMode() === 'BLEND' && !src.getBaseColorTexture()) {
      m.setBaseColorFactor(truck && i === 27 ? [1, 0.29, 0.008, 0.68] : [0.18, 0.23, 0.27, 0.25])
      m.setMetallicFactor(0.12).setRoughnessFactor(0.13)
    }
    if (!truck && pane) m.setBaseColorFactor([0.024, 0.043, 0.058, 0.49]).setRoughnessFactor(0.081)
    if (!truck && i === 15 && !pane)
      m.setBaseColorFactor([0.108, 0.158, 0.2, 0.19]).setRoughnessFactor(0.085)
    mats.set(key, m)
    return m
  }
  function emit(mesh, geometry, m, indices = null) {
    const prim = out.createPrimitive().setMaterial(m)
    const attrs = { position: 'POSITION', normal: 'NORMAL', color: 'COLOR_0', uv: 'TEXCOORD_0' }
    for (const [k, attr] of Object.entries(geometry.attributes)) {
      if (!attrs[k]) continue
      if (k === 'uv' && !m.getBaseColorTexture() && !m.getNormalTexture()) continue
      prim.setAttribute(attrs[k], accessor('VEC' + attr.itemSize, attr.array.slice()))
    }
    const ids = indices || geometry.index?.array
    if (ids) prim.setIndices(accessor('SCALAR', Uint16Array.from(ids)))
    mesh.addPrimitive(prim)
  }
  const objects = []
  const bounds = new T.Box3()
  for (const node of g.listNodes()) {
    const matrix = new T.Matrix4().fromArray(node.getWorldMatrix())
    matrix.premultiply(new T.Matrix4().makeRotationY(Math.PI))
    for (const prim of node.getMesh().listPrimitives()) {
      const geom = new T.BufferGeometry()
      for (const [name, sem] of Object.entries({
        position: 'POSITION',
        normal: 'NORMAL',
        uv: 'TEXCOORD_0',
      })) {
        const attr = prim.getAttribute(sem)
        if (attr)
          geom.setAttribute(
            name,
            new T.BufferAttribute(attr.getArray().slice(), attr.getElementSize()),
          )
      }
      geom.setIndex(new T.BufferAttribute(prim.getIndices().getArray(), 1))
      geom.applyMatrix4(matrix).normalizeNormals()
      geom.computeBoundingBox()
      bounds.union(geom.boundingBox)
      objects.push({ geom, src: prim.getMaterial(), name: node.getName() })
    }
  }
  const scale = truck ? 5.31 : 4.41 / (bounds.max.z - bounds.min.z)
  const centre = bounds.getCenter(new T.Vector3())
  centre.y = truck ? bounds.min.y : 0.127 - 0.32985 / scale
  const pivots = []
  const panels = []
  if (truck)
    for (const front of [true, false])
      for (const side of [-1, 1]) {
        const name = 'WheelSpin_' + (front ? 'F' : 'R') + (side < 0 ? 'L' : 'R')
        const radius = 0.11743 * scale
        const x = side < 0 ? -0.19116 : 0.19039
        const z = front ? -0.31992 : 0.34408
        const pos = new T.Vector3((x - centre.x) * scale, radius, (z - centre.z) * scale)
        const wheel = out.createNode(name).setTranslation(pos.toArray()).setExtras({ radius })
        const mesh = out.createMesh(name + 'Parts')
        scene.addChild(wheel)
        wheel.setMesh(mesh)
        pivots.push({ pos, wheel, mesh, side })
      }
  for (const { geom, src, name } of objects) {
    const mat = material(src, name)
    const idx = g.listMaterials().indexOf(src)
    geom.translate(-centre.x, -centre.y, -centre.z).scale(scale, scale, scale)
    if (truck && [20, 21, 22].includes(idx)) {
      const { position: p } = geom.attributes,
        indices = geom.index.array
      const groups = new Map(pivots.map((w) => [w, []]))
      const keep = []
      for (let i = 0; i < indices.length; i += 3) {
        const ids = indices.slice(i, i + 3)
        const q = new T.Vector3()
        for (const v of ids) q.add(new T.Vector3().fromBufferAttribute(p, v))
        q.divideScalar(3)
        const w = pivots.find(
          ({ pos }) => Math.abs(pos.x - q.x) < 0.275 && Math.hypot(pos.y - q.y, pos.z - q.z) < 0.64,
        )
        ;(w ? groups.get(w) : keep).push(...ids)
      }
      for (const [w, arr] of groups) {
        if (arr.length / 3 !== { 20: 360, 21: 220, 22: 434 }[idx])
          throw Error('Check truck wheel split')
        const part = geom.clone().translate(-w.pos.x, -w.pos.y, -w.pos.z)
        if (idx === 20) emit(w.mesh, roundTread(part, arr, w.pos.y), mat)
        else emit(w.mesh, part, mat, arr)
      }
      if (keep.length) emit(body, geom, mat, keep)
    } else if (truck) emit(body, geom, mat)
    else panels.push([geom, mat, panels.length])
  }
  if (!truck) await assemble(out, scene, buffer, emit, panels)
  emit(body, plates(truck), label)
  await out.transform(unweld(), tangents({ generateTangents }))
  await out.transform(prune(), weld(), dedup())
  for (const prim of out
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())) {
    const indices = prim.getIndices(),
      arr = indices.getArray(),
      clean = [],
      xyz = prim.getAttribute('POSITION').getArray()
    const origin = new T.Vector3(),
      ab = new T.Vector3(),
      ac = new T.Vector3()
    for (let i = 0; i < arr.length; i += 3) {
      const a = arr[i],
        b = arr[i + 1],
        c = arr[i + 2]
      if (a === b || b === c || a === c) continue
      // На срезе стекла и у оси ступицы совпадают позиции с разными нормалями.
      if (!truck) {
        origin.fromArray(xyz, 3 * a)
        ab.fromArray(xyz, 3 * b).sub(origin)
        ac.fromArray(xyz, 3 * c).sub(origin)
        if (ab.cross(ac).lengthSq() < 4e-20) continue
      }
      clean.push(a, b, c)
    }
    if (clean.length !== arr.length) indices.setArray(Uint16Array.from(clean))
  }
  await out.transform(prune())
  return io.writeBinary(out)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dest = resolve(process.argv[2] || '.cache/fleet')
  mkdirSync(dest, { recursive: true })
  for (const id of converted) {
    const bytes = await build(id)
    const file = id + '.glb'
    writeFileSync(join(dest, file), bytes)
    console.log(file, bytes.length, sha(bytes))
  }
}
