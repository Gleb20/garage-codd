// Offline build from the bundled, checked source trees.
// Derivatives are self-contained, in metres, with Y up, heading -Z.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Document, NodeIO, VertexLayout } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, tangents, unweld, weld } from '@gltf-transform/functions'
import * as T from 'three'
import { katerModel } from '../kater/model.mjs'
import { veloModel } from '../velo/model.mjs'
import { motoModel } from '../moto/model.mjs'
import { busModel } from '../bus/model.mjs'
import { truckModel } from '../kamaz/model.mjs'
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
  if (id === 'velo') return io.read(join(root, id, 'source-site', 'bicycle.gltf'))
  return io.read(join(root, id, id === 'moto' ? 'source-site' : 'source', id + '.gltf'))
}

export const converted = ['kamaz', 'moskvich', 'bus', 'moto', 'velo', 'kater']

// В смешанном bufferView GLTFLoader создаёт отдельную копию всего блока
// на каждый тип компонента. Разделяем атрибуты только для этих четырёх GLB.
const colorWriter = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .setVertexLayout(VertexLayout.SEPARATE)

export function packVertexColors(primitives) {
  const packed = new Map()
  for (const primitive of primitives) {
    const color = primitive.getAttribute('COLOR_0')
    if (!color || color.getType() !== 'VEC3' || color.getNormalized()) continue
    const values = color.getArray()
    if (!(values instanceof Float32Array)) continue
    if (!packed.has(color)) {
      const rgb = Uint16Array.from(values, (v) => {
        if (!(v >= 0 && v <= 1)) throw RangeError('COLOR_0 вне диапазона 0…1: ' + v)
        return Math.round(v * 65535)
      })
      // После dedup один accessor может использоваться и для других атрибутов.
      packed.set(color, color.clone().setArray(rgb).setNormalized(true))
    }
    primitive.setAttribute('COLOR_0', packed.get(color))
  }
}

export async function build(id) {
  if (!converted.includes(id)) throw Error('Unsupported conversion: ' + id)
  const truck = id === 'kamaz'
  const doc = await source(id),
    g = doc.getRoot()
  const out = new Document(),
    scene = out.createScene(id),
    buffer = out.createBuffer()
  out.getRoot().setDefaultScene(scene)
  const coating = ['bus', 'moto', 'velo', 'kater'].includes(id) ? null : await finish(out, g, truck)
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
    if (i === (truck ? 1 : 9)) coating.vinyl(m)
    if (!truck && [1, 3, 4, 6, 7, 11, 12, 19].includes(i))
      m.setBaseColorFactor([0.018, 0.021, 0.025, 1]).setMetallicFactor(i === 7 ? 0.65 : 0.19)
    if (!truck && src.getName().startsWith('PVC Black'))
      m.setMetallicFactor(0).setRoughnessFactor(0.54)
    if (!truck && src.getName() === 'Rubber.001') m.setRoughnessFactor(0.8)
    if ((truck && i === 24) || pane)
      m.setBaseColorFactor([0.033, 0.061, 0.084, 0.61])
        .setMetallicFactor(0.17)
        .setRoughnessFactor(0.12)
    else if (src.getAlphaMode() === 'BLEND' && !src.getBaseColorTexture()) {
      m.setBaseColorFactor(truck && i === 27 ? [1, 0.29, 0.008, 0.68] : [0.18, 0.23, 0.27, 0.25])
      m.setMetallicFactor(0.12).setRoughnessFactor(0.13)
    }
    if (pane)
      m.setBaseColorFactor([0.024, 0.043, 0.058, 0.49])
        .setMetallicFactor(0)
        .setRoughnessFactor(0.06)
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
  if (id === 'kater') {
    await katerModel(out, scene, buffer, emit, g, scene.listChildren()[0])
  } else if (id === 'velo') {
    await veloModel(out, scene, buffer, emit, g, scene.listChildren()[0])
  } else if (id === 'moto') {
    await motoModel(out, scene, buffer, emit, g, scene.listChildren()[0])
  } else if (id === 'bus') {
    await busModel(out, scene, buffer, emit, g, scene.listChildren()[0])
  } else {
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
    const panels = []
    for (const { geom, src, name } of objects) {
      geom.translate(-centre.x, -centre.y, -centre.z).scale(scale, scale, scale)
      panels.push([geom, material(src, name), panels.length])
    }
    if (truck) await truckModel(out, scene, buffer, emit, panels)
    else await assemble(out, scene, buffer, emit, panels)
    emit(body, plates(truck), coating.label)
  }
  await out.transform(unweld(), tangents({ generateTangents }))
  await out.transform(prune(), weld(), dedup())
  const primitives = out
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())
  for (const prim of primitives) {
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
      origin.fromArray(xyz, 3 * a)
      ab.fromArray(xyz, 3 * b).sub(origin)
      ac.fromArray(xyz, 3 * c).sub(origin)
      if (ab.cross(ac).lengthSq() < 4e-20) continue
      clean.push(a, b, c)
    }
    if (clean.length !== arr.length) indices.setArray(Uint16Array.from(clean))
  }
  const pack = ['bus', 'kamaz', 'moskvich', 'moto'].includes(id)
  if (pack) packVertexColors(primitives)
  await out.transform(prune())
  return (pack ? colorWriter : io).writeBinary(out)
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
