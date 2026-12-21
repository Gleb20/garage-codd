import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { trim } from './trim.mjs'
import { coating, upholstery } from './paint.mjs'
import { cabin } from './cabin.mjs'
import { fittings } from './fittings.mjs'

export async function katerModel(doc, scene, buffer, emit, source, body) {
  const nodes = new Map([['Body', body]]),
    groups = new Map(),
    materials = new Map()
  function node(name, at = [0, 0, 0]) {
    if (!nodes.has(name)) {
      const n = doc.createNode(name).setTranslation(at)
      nodes.set(name, n)
      scene.addChild(n)
    }
    return nodes.get(name)
  }
  function mat(name, color, rough = 0.45, metal = 0.08, alpha = 1) {
    const m = doc
      .createMaterial(name)
      .setBaseColorFactor([...new T.Color(color).toArray(), alpha])
      .setDoubleSided(true)
      .setRoughnessFactor(rough)
      .setMetallicFactor(metal)
    if (alpha < 1) m.setAlphaMode('BLEND')
    materials.set(name, m)
  }
  for (const spec of [
    ['Steel', 0xb7c4c9, 0.22, 0.85],
    ['Seal', 0x22272b, 0.74, 0],
    ['Polymer', 0xebeae4, 0.31],
    ['Glass', 0x7696a2, 0.062, 0, 0.23],
    ['Orange', 0xff5011],
    ['Green', 0x51bc33, 0.29],
    ['Fabric', 0x45535e, 0.92],
    ['Lining', 0xaab3b9, 0.81],
    ['Wood', 0xae754a, 0.58],
    ['Screen', 0x124766, 0.42],
    ['Teal', 0x5c97a1, 0.87],
    ['Red', 0xcd2223],
    ['Blue', 0x1548a7],
    ['Port', 0xf32211, 0.16],
    ['Starboard', 0x20db66, 0.16],
    ['White', 0xfff8de, 0.17],
    ['Lens', 0xe8ecf1, 0.12, 0.43],
  ])
    mat(...spec)
  await upholstery(doc, materials)
  const first = source.listNodes()[0].getMesh().listPrimitives()
  for (const i of [0, 1])
    materials.set(
      i ? 'Paint' : 'Deck',
      await coating(doc, first[i].getMaterial().getBaseColorTexture(), !i),
    )
  const panels = [],
    panes = []
  function applyMark(g) {
    // Посадка рельефа на фактическую обшивку каждой стороны рубки.
    const a = g.attributes.position,
      hit = new T.Vector3(),
      ray = new T.Ray()
    for (let i = 0; i < a.count; i++) {
      const side = Math.sign(a.getX(i))
      ray.origin.set(1.35 * side, a.getY(i), a.getZ(i))
      ray.direction.set(-side, 0, 0)
      if (!panels.some((tri) => tri[0].x * side > 0 && ray.intersectTriangle(...tri, false, hit)))
        throw Error('Трафарет за пределами обшивки')
      a.setX(i, hit.x + side * (side * a.getX(i) > 1.277 ? 0.0012 : -0.0008))
    }
    g.computeVertexNormals()
  }
  function add(name, m, geometry) {
    const n = node(name)
    const local = geometry.index ? geometry.toNonIndexed() : geometry
    local.translate(...n.getTranslation().map((v) => -v))
    if (name === 'Mark') applyMark(local)
    // Поперечины крыши получают покрытие рубки и её свет. Осциллограмма
    // консоли использует прежний одноцветный Green внутри салона.
    if (name === 'Body' && m === 'Green') {
      m = 'Paint'
      const uv = local.attributes.uv
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, 0.1 + 0.08 * uv.getX(i), 0.1 + 0.08 * uv.getY(i))
    }
    // Метрическая проекция на доминирующую плоскость каждой грани.
    if (['Fabric', 'Mat', 'Lining', 'Teal', 'Wood'].includes(m)) {
      const a = local.attributes.position,
        uv = []
      const v = (i) => new T.Vector3().fromBufferAttribute(a, i)
      for (let i = 0; i < a.count; i += 3) {
        const normal = v(i + 1)
          .sub(v(i))
          .cross(v(i + 2).sub(v(i)))
          .toArray()
          .map(Math.abs)
        const major = normal.indexOf(Math.max(...normal))
        for (let j = 0; j < 3; j++) {
          const { x, y, z } = v(i + j)
          const period = m === 'Wood' ? 0.54 : 0.356
          uv.push((major === 0 ? z : x) / period, (major === 1 ? z : -y) / period)
        }
      }
      local.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    } else if (!['Paint', 'Deck'].includes(m)) local.deleteAttribute('uv')
    if (!groups.has(n)) groups.set(n, new Map())
    const list = groups.get(n)
    if (!list.has(m)) list.set(m, [])
    list.get(m).push(local)
  }
  // Донор ориентирован носом по +Z. Сохраняем исходную высоту киля и развёртку.
  for (const [k, n] of source.listNodes().entries()) {
    const matrix = new T.Matrix4()
      .fromArray(n.getWorldMatrix())
      .premultiply(new T.Matrix4().makeScale(-5, 5, -5))
    for (const [i, p] of n.getMesh().listPrimitives().entries()) {
      if (!k && i >= 8 && i <= 10) continue
      const g = new T.BufferGeometry()
      for (const [field, semantic] of Object.entries({
        position: 'POSITION',
        normal: 'NORMAL',
        uv: 'TEXCOORD_0',
      })) {
        const attr = p.getAttribute(semantic)
        if (attr)
          g.setAttribute(
            field,
            new T.BufferAttribute(attr.getArray().slice(), attr.getElementSize()),
          )
      }
      g.applyMatrix4(matrix).normalizeNormals()
      // У части треугольников транца UV свёрнуты точно в стык атласа.
      // Переносим их на чистую краску до разделения корпуса и кожуха.
      if (!k && i === 1) {
        const uv = g.attributes.uv
        for (let j = 0; j < uv.count; j++)
          if (Math.abs(uv.getX(j)) < 0.001 && Math.abs(uv.getY(j) - 1) < 0.001)
            uv.setXY(j, 0.14, 0.14)
      }
      const buckets = new Map(),
        ids = p.getIndices().getArray()
      const point = (v) => new T.Vector3().fromBufferAttribute(g.attributes.position, v)
      const faceAt = (f) => Array.from(ids.slice(f * 3, f * 3 + 3), point)
      // Индексы целых деталей относятся к зафиксированному SHA исходного BIN.
      if (!k && i === 1)
        for (const f of [2070, 2071, 2074, 2178, 2179, 2180]) panels.push(faceAt(f))
      if (!k && i === 11)
        for (const f of [0, 6]) {
          const plane = new T.Plane().setFromCoplanarPoints(...faceAt(f + 4))
          panes.push(plane)
          // Выравниваем рабочую поверхность, сохраняя загиб внешнего угла в уплотнитель.
          for (const v of new Set(ids.slice(f * 3, f * 3 + 18))) {
            const q = point(v)
            if (Math.abs(plane.distanceToPoint(q)) < 0.006)
              g.attributes.position.setZ(v, q.z - plane.distanceToPoint(q) / plane.normal.z)
          }
        }
      for (let j = 0; j < ids.length; j += 3) {
        const f = j / 3
        // Старый настил и провод до задней стенки фары. Новый ввод идёт через ось.
        if (!k && i === 2 && f < 693) continue
        const projector =
          (i === 3 && f >= 185 && f < 205) ||
          (i === 5 && f >= 632 && f < 734) ||
          (i === 4 && f >= 40 && f < 50) ||
          (i === 11 && f >= 12 && f < 18)
        const tri = ids.slice(j, j + 3),
          pt = new T.Vector3()
        for (const v of tri) pt.add(new T.Vector3().fromBufferAttribute(g.attributes.position, v))
        const { x, y, z } = pt.multiplyScalar(1 / 3)
        let name = 'Body',
          m = [
            'Deck',
            'Paint',
            'Seal',
            'Polymer',
            'White',
            'Polymer',
            'Polymer',
            'Steel',
            null,
            null,
            null,
            'Glass',
          ][i]
        if (k) {
          name = 'Rescue'
          m = k > 2 ? 'Steel' : i ? 'Orange' : 'Polymer'
        } else if (projector) {
          name = 'Projector'
          if (i === 11 || i === 4) m = 'Lens'
        } else if (y > 2.86 && z > -0.8) name = 'Radar'
        else if (i === 4 || (i === 11 && y < 1.88 && y > 1.8 && Math.abs(x) > 1.24)) {
          m = x > 0 ? 'Starboard' : 'Port'
          name = 'Sidelights'
        } else if (y < 0.8 && z > 4.65 && i === 2) {
          name = 'Jet'
          m = 'Steel'
        } else if (z > 2 && y > 1.1 && Math.abs(x) < 0.8) name = 'Cover'
        else if (i === 11 && z < -2.95 && y > 1.98) name = 'Windshield'
        else if (i === 11 && y > 1.98) name = 'Windows'
        const key = name + '/' + m
        if (!buckets.has(key)) buckets.set(key, [])
        buckets.get(key).push(...tri)
      }
      for (const [key, indices] of buckets) {
        const [name, m] = key.split('/')
        if (name === 'Projector') node(name, [-0.097, 3.83, 0.148])
        add(name, m, g.setIndex(indices))
      }
    }
  }
  const V = (a) => new T.Vector3(...a)
  function box(n, m, p, d, r = 0, angles = [0, 0, 0]) {
    const g = r ? new RoundedBoxGeometry(...d, 1, r) : new T.BoxGeometry(...d)
    add(
      n,
      m,
      g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...angles))).translate(...p),
    )
  }
  function rod(n, m, a, b, r, t = r, segments = 12) {
    const d = V(b).sub(V(a))
    const g = new T.CylinderGeometry(t, r, d.length(), segments)
    add(
      n,
      m,
      g
        .applyQuaternion(
          new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()),
        )
        .translate(...V(a).lerp(V(b), 0.5).toArray()),
    )
  }
  function cable(n, m, path, r) {
    add(n, m, new T.TubeGeometry(new T.CatmullRomCurve3(path.map(V)), path.length * 4, r, 7))
  }
  function animate(name, tracks, duration = 25) {
    const clip = doc.createAnimation(name)
    const attr = (type, data) =>
      doc.createAccessor().setBuffer(buffer).setType(type).setArray(Float32Array.from(data))
    const frames = Array.from({ length: duration + 1 }, (_, i) => i / duration)
    const input = attr(
      'SCALAR',
      frames.map((t) => (t * duration) / 25),
    )
    for (const [part, axis, angle] of tracks) {
      const rot = frames.flatMap((t) =>
        new T.Quaternion().setFromAxisAngle(V(axis).normalize(), angle(t)).toArray(),
      )
      const sampler = doc.createAnimationSampler().setInput(input).setOutput(attr('VEC4', rot))
      clip
        .addSampler(sampler)
        .addChannel(
          doc
            .createAnimationChannel()
            .setSampler(sampler)
            .setTargetNode(node(part))
            .setTargetPath('rotation'),
        )
    }
  }
  const kit = { box, rod, cable, node, add, animate }
  cabin(kit)
  fittings(kit, panes)
  trim(kit)
  for (const [n, list] of groups) {
    if (!n.getMesh()) n.setMesh(doc.createMesh(n.getName() + 'Parts'))
    for (const [m, gs] of list) emit(n.getMesh(), mergeGeometries(gs), materials.get(m))
  }
}
