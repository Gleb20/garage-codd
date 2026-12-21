import {
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  Sphere,
  Vector3,
  type Group,
} from 'three'

type Arm = {
  pivot: number
  reach: number
  rise: number
  length: number
  sweep: number
  delay?: number
  rake?: number
  hub?: number
  offset?: number
}
export type Windshield = {
  base: [number, number, number]
  slope: number
  depth: (h: number, q: number) => number
  arms: Arm[]
}

// Сечения в локальной плоскости щётки. Рычаг, зажим и гибкая лента
// вращаются вокруг одного вала. Вся машина добавляет один вызов отрисовки.
function linkage(arm: Arm, vertices: number[], indices: number[]) {
  const { reach, rise, length, rake = 0 } = arm
  const side = Math.sign(reach)
  const span = Math.abs(reach)
  const scale = length > 0.8 ? 1.55 : 1
  const hub = arm.hub ?? 0.038 * scale
  const start = vertices.length / 3
  function strip(rows: number[][]) {
    let i = vertices.length / 3
    function quad(a: number, b: number, c: number, d: number) {
      if (side > 0) indices.push(a, b, c, a, c, d)
      else indices.push(a, d, c, a, c, b)
    }
    quad(i, i + 1, i + 2, i + 3)
    for (const [u, v, width, lower, upper] of rows) {
      const w = width * scale
      vertices.push(u, v - w, lower, u, v + w, lower)
      vertices.push(u, v + w * 0.72, upper, u, v - w * 0.72, upper)
      i += 4
    }
    quad(i - 1, i - 2, i - 3, i - 4)
    for (let j = i - rows.length * 4; j < i - 4; j += 4) {
      for (let k = 0; k < 4; k++) {
        const a = j + k,
          b = j + ((k + 1) % 4)
        quad(a, a + 4, b + 4, b)
      }
    }
  }
  if (!arm.hub)
    strip([
      [-0.019 * scale, 0, 0.019, 0.004, hub],
      [0.019 * scale, 0, 0.019, 0.004, hub],
    ])
  const rotating = vertices.length / 3
  strip([
    [0, 0, 0.012, hub - 0.012, hub + 0.008],
    [span * 0.12, rise * 0.23, 0.013, hub - 0.009, hub + 0.008],
    [span * 0.5, rise * 0.93, 0.009, 0.023 * scale, 0.038 * scale],
    [span, rise, 0.006, 0.02 * scale, 0.031 * scale],
  ])
  strip(
    [-1, 1].map((sign) => [span + sign * 0.027 * scale, rise, 0.012, 0.013 * scale, 0.034 * scale]),
  )
  const blade = []
  for (let i = -5; i <= 5; i++) {
    const t = i / 5,
      dx = t * length * 0.5
    blade.push([
      span + dx,
      rise + dx * rake - 0.006 * t * t,
      0.009 - 0.004 * t * t,
      0.004,
      0.004 + (0.016 - 0.009 * t * t) * scale,
    ])
  }
  strip(blade)
  return { arm, start, rotating, end: vertices.length / 3 }
}

export function mountWipers(root: Group, glass: Windshield) {
  const vertices: number[] = [],
    indices: number[] = []
  const parts = glass.arms.map((arm) => linkage(arm, vertices, indices))
  const positions = new Float32BufferAttribute(vertices, 3).setUsage(DynamicDrawUsage)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', positions)
  geometry.setIndex(indices)
  // Общая сфера хода, чтобы верхняя точка не отсекалась по нижней позе.
  geometry.boundingSphere = new Sphere(new Vector3(...glass.base), 2)
  const material = new MeshStandardMaterial({
    color: 0x171b21,
    roughness: 0.56,
    metalness: 0.22,
    flatShading: true,
  })
  const mesh = new Mesh(geometry, material)
  mesh.name = 'Wipers'
  mesh.receiveShadow = true
  mesh.raycast = () => {}
  root.add(mesh)
  const [x0, y0, z0] = glass.base
  const c = 1 / Math.hypot(1, glass.slope),
    s = glass.slope * c
  // Проекция на криволинейное стекло после поворота в плоскости (x,h).
  function pose(travel: number) {
    for (const { arm, start, rotating, end } of parts) {
      // На MAN верхняя щётка начинает первой и возвращается последней.
      const { delay = 0, offset = 0 } = arm
      const t = Math.max(0, (travel - delay) / (1 - delay))
      const angle = arm.sweep * (Math.PI / 360) * (1 - Math.cos(t * Math.PI))
      const cos = Math.cos(angle),
        sin = Math.sin(angle)
      const side = Math.sign(arm.reach)
      for (let i = start; i < end; i++) {
        const u = vertices[i * 3],
          v = vertices[i * 3 + 1]
        const fixed = i < rotating
        const x = arm.pivot + side * (fixed ? u : u * cos - v * sin)
        const h = offset + (fixed ? v : u * sin + v * cos)
        const d = glass.depth(h, (x - x0) ** 2) + vertices[i * 3 + 2]
        positions.setXYZ(i, x, y0 + c * h + s * d, z0 + s * h - c * d)
      }
    }
    positions.needsUpdate = true
  }
  pose(0)
  const stroke = 1.2,
    period = stroke + 0.3
  let time = 0
  return {
    frame(dt: number, rain: number, reduced: boolean) {
      const previous = time
      if (reduced) time = 0
      else if (rain > 0) time = (time + dt) % period
      else time = time === 0 || time + dt >= stroke ? 0 : time + dt
      const moving = time > 0 && time < stroke - 1e-9
      if (time !== previous && (moving || (previous > 0 && previous < stroke - 1e-9)))
        pose(moving ? 1 - Math.abs(1 - (2 * time) / stroke) : 0)
      return moving
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
