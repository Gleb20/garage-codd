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
import { finish, plates } from './finish.mjs'

const root = fileURLToPath(new URL('../../assets/vehicles/', import.meta.url))
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco.createDecoderModule() })
const sha = (data) => createHash('sha256').update(data).digest('hex')
function source(id) {
  return io.read(join(root, id, 'source', id + '.gltf'))
}

function castWheel() {
  // A new 18-inch twin-spoke casting, a separate steel rotor and a grooved tyre.
  const parts = { rubber: [], alloy: [] }
  function add(kind, geom, color) {
    const g = geom.index ? geom.toNonIndexed() : geom
    g.deleteAttribute('uv')
    const rgb = new T.Color(color)
    const col = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < col.length; i += 3) rgb.toArray(col, i)
    g.setAttribute('color', new T.BufferAttribute(col, 3))
    parts[kind].push(g)
  }
  function lathe(kind, profile, color, n = 40) {
    const section = profile.map(([x, r]) => new T.Vector2(r, x))
    add(kind, new T.LatheGeometry(section, n).rotateZ(-Math.PI / 2), color)
  }
  lathe(
    'rubber',
    [
      [-0.1, 0.219],
      [-0.111, 0.263],
      [-0.105, 0.298],
      [-0.091, 0.322],
      [-0.083, 0.32985],
      [-0.052, 0.32985],
      [-0.049, 0.324],
      [-0.045, 0.324],
      [-0.042, 0.32985],
      [0, 0.32985],
      [0.003, 0.324],
      [0.007, 0.324],
      [0.01, 0.32985],
      [0.05, 0.32985],
      [0.054, 0.324],
      [0.057, 0.324],
      [0.061, 0.32985],
      [0.083, 0.32985],
      [0.091, 0.322],
      [0.105, 0.298],
      [0.111, 0.263],
      [0.1, 0.219],
    ],
    '#292b2e',
  )
  lathe(
    'alloy',
    [
      [-0.101, 0.219],
      [-0.099, 0.203],
      [0.092, 0.203],
      [0.103, 0.214],
      [0.1, 0.225],
    ],
    '#393e46',
  )
  lathe(
    'alloy',
    [
      [0.1, 0.218],
      [0.104, 0.219],
      [0.104, 0.225],
      [0.1, 0.228],
    ],
    '#c5c6cb',
  )
  lathe(
    'alloy',
    [
      [0.048, 0.001],
      [0.048, 0.166],
      [0.055, 0.168],
      [0.056, 0.001],
    ],
    '#62676b',
    32,
  )
  lathe(
    'alloy',
    [
      [0.04, 0.001],
      [0.042, 0.069],
      [0.09, 0.069],
      [0.093, 0.055],
      [0.093, 0.001],
    ],
    '#35393d',
    24,
  )
  lathe(
    'alloy',
    [
      [0.093, 0.021],
      [0.096, 0.022],
      [0.099, 0.019],
      [0.099, 0.001],
    ],
    '#c4c6ca',
    20,
  )
  for (let i = 0; i < 5; i++) {
    const a = (2 * Math.PI * i) / 5
    add(
      'alloy',
      new T.CylinderGeometry(0.008, 0.009, 0.009, 6)
        .rotateZ(-Math.PI / 2)
        .translate(0.096, 0.042, 0)
        .rotateX(a),
      '#a6aeb4',
    )
    for (const s of [-1, 1]) {
      const ray = new T.BoxGeometry(0.023, 0.177, 0.034)
      const p = ray.attributes.position
      for (let j = 0; j < p.count; j++) {
        const u = (p.getY(j) + 0.0885) / 0.177
        p.setXYZ(
          j,
          0.078 + u * 0.012 + p.getX(j),
          0.046 + 0.168 * u,
          p.getZ(j) * (1 - 0.38 * u) + s * (0.008 + 0.053 * u),
        )
      }
      ray.computeVertexNormals()
      add('alloy', ray.rotateX(a), '#383e48')
      add(
        'alloy',
        new T.BoxGeometry(0.005, 0.174, 0.011)
          .rotateX(s * 0.306)
          .rotateZ(-0.07)
          .translate(0.098, 0.129, s * 0.034)
          .rotateX(a),
        '#cdd4db',
      )
    }
  }
  return Object.entries(parts).map(([name, items]) => [name, mergeGeometries(items)])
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
  for (const front of [true, false])
    for (const side of [-1, 1]) {
      const name = 'WheelSpin_' + (front ? 'F' : 'R') + (side < 0 ? 'L' : 'R')
      const radius = truck ? 0.11743 * scale : 0.32985
      const x = truck
        ? side < 0
          ? -0.19116
          : 0.19039
        : 0.000544 * -1 + (side * (front ? 0.755 : 0.75)) / scale
      const z = truck ? (front ? -0.31992 : 0.34408) : front ? -0.488 : 0.388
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
    } else emit(body, geom, mat)
  }
  if (!truck) {
    const shared = pivots[0].mesh
    for (const [name, geom] of castWheel()) {
      const isMetal = name === 'alloy'
      const m = out
        .createMaterial(name)
        .setDoubleSided(true)
        .setMetallicFactor(isMetal ? 0.75 : 0)
        .setRoughnessFactor(isMetal ? 0.27 : 0.74)
      emit(shared, geom, m)
    }
    for (const { wheel, mesh, side } of pivots) {
      if (mesh !== shared) mesh.dispose()
      wheel.setMesh(null)
      const visual = out.createNode(wheel.getName().slice(-2) + '_casting').setMesh(shared)
      if (side < 0) visual.setRotation([0, 1, 0, 0])
      wheel.addChild(visual)
    }
  }
  emit(body, plates(truck), label)
  await out.transform(unweld(), tangents({ generateTangents }))
  await out.transform(prune(), weld(), dedup())
  for (const prim of body.listPrimitives()) {
    const indices = prim.getIndices(),
      arr = indices.getArray(),
      clean = []
    for (let i = 0; i < arr.length; i += 3) {
      const a = arr[i],
        b = arr[i + 1],
        c = arr[i + 2]
      if (a !== b && b !== c && a !== c) clean.push(a, b, c)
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
