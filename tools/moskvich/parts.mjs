import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const V = T.Vector3
export const sides = [-1, 1]
export const tau = Math.PI * 2

// Вершинный цвет оставляет одну группу отрисовки на отделку каждого узла.
export function workshop(doc, scene, buffer, emit) {
  function surface(name, roughness, metal = 0, glow) {
    const m = doc
      .createMaterial(name)
      .setRoughnessFactor(roughness)
      .setMetallicFactor(metal)
      .setDoubleSided(true)
    if (glow) m.setEmissiveFactor(new T.Color(glow).toArray())
    return m
  }
  const trim = surface('Graphite', 0.58, 0.08)
  const metal = surface('Machined', 0.245, 0.76)
  const glass = surface('Lens', 0.12, 0.28)
  function node(name, origin = [0, 0, 0], parent = scene) {
    const n = doc.createNode(name).setTranslation(origin)
    parent.addChild(n)
    return n
  }
  const parts = new Map()
  function paint(n, material, color, g) {
    if (!parts.has(n)) parts.set(n, new Map())
    const batches = parts.get(n)
    if (!batches.has(material)) batches.set(material, [])
    const mesh = g.index ? g.toNonIndexed() : g
    mesh.deleteAttribute('uv')
    const rgb = new T.Color(color)
    const col = new Float32Array(mesh.attributes.position.count * 3)
    for (let i = 0; i < col.length; i += 3) rgb.toArray(col, i)
    mesh.setAttribute('color', new T.BufferAttribute(col, 3))
    batches.get(material).push(mesh)
  }
  function flush() {
    for (const [n, batches] of parts) {
      if (!n.getMesh()) n.setMesh(doc.createMesh(n.getName() + 'Parts'))
      for (const [m, items] of batches) emit(n.getMesh(), mergeGeometries(items), m)
    }
  }
  function animation(name) {
    const clip = doc.createAnimation(name)
    return (n, path, frames, mode = 'LINEAR') => {
      const acc = (type, arr) =>
        doc.createAccessor().setBuffer(buffer).setType(type).setArray(Float32Array.from(arr))
      const sampler = doc
        .createAnimationSampler()
        .setInterpolation(mode)
        .setInput(
          acc(
            'SCALAR',
            frames.map((f) => f[0]),
          ),
        )
        .setOutput(
          acc(
            path === 'rotation' ? 'VEC4' : 'VEC3',
            frames.flatMap((f) => f[1]),
          ),
        )
      clip
        .addSampler(sampler)
        .addChannel(
          doc.createAnimationChannel().setSampler(sampler).setTargetNode(n).setTargetPath(path),
        )
    }
  }
  return { doc, emit, node, surface, trim, metal, glass, paint, flush, animation }
}

export function rotation(axis, theta) {
  return new T.Quaternion().setFromAxisAngle(new V(...axis).normalize(), theta).toArray()
}

export function box(center, size, rx = 0, ry = 0, rz = 0) {
  return new T.BoxGeometry(...size)
    .rotateX(rx)
    .rotateY(ry)
    .rotateZ(rz)
    .translate(...center)
}

// Обвод в XY, экструзия вдоль Z. Фаска сохраняет непрерывный блик по внешнему контуру.
export function panel(center, [w, h, d], r, b = 0.0015, rx = 0, ry = 0, rz = 0) {
  const shape = new T.Shape(),
    x = w / 2 - r,
    y = h / 2 - r
  for (const [i, [u, v]] of [
    [x, y],
    [-x, y],
    [-x, -y],
    [x, -y],
  ].entries())
    shape.absarc(u, v, r - b, (i * tau) / 4, ((i + 1) * tau) / 4)
  return new T.ExtrudeGeometry(shape, {
    depth: d - b * 2,
    curveSegments: 2,
    bevelEnabled: b > 0,
    bevelSegments: 1,
    bevelSize: b,
    bevelThickness: b,
  })
    .translate(0, 0, b - d / 2)
    .rotateX(rx)
    .rotateY(ry)
    .rotateZ(rz)
    .translate(...center)
}
export function rod(from, to, r, segments = 8, r2 = r) {
  const a = new V(...from),
    b = new V(...to),
    axis = b.clone().sub(a)
  return new T.CylinderGeometry(r2, r, axis.length(), segments)
    .applyQuaternion(new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), axis.normalize()))
    .translate(...a.lerp(b, 0.5).toArray())
}
export function pipe(path, r, sides = 6) {
  const curve = new T.CatmullRomCurve3(path.map((p) => new V(...p)))
  return new T.TubeGeometry(curve, path.length * 2, r, sides)
}
