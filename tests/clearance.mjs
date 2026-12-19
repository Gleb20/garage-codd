import assert from 'node:assert/strict'
import { Box3, Ray, Vector3 } from 'three'

// Сравниваем в системе рамы. Берём только собственные примитивы узла,
// чтобы не посчитать шину препятствием для самой себя или крышку частью стенки.
export function faces(frame, name, bone) {
  const local = frame.matrixWorld.clone().invert()
  const node = typeof name === 'string' ? frame.getObjectByName(name) : name
  const result = []
  for (const mesh of node.isMesh
    ? [node]
    : node.children.filter((o) => o.isMesh && !['Stand', 'TopGear'].includes(o.name))) {
    const {
      index,
      attributes: { position },
    } = mesh.geometry
    const matrix = local.clone().multiply(mesh.matrixWorld)
    const points = Array.from({ length: position.count }, (_, i) =>
      mesh.getVertexPosition(i, new Vector3()).applyMatrix4(matrix),
    )
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
      if (
        bone &&
        !ids.some(
          (j) => mesh.skeleton.bones[mesh.geometry.attributes.skinIndex.getX(j)].name === bone,
        )
      )
        continue
      const vertices = ids.map((j) => points[j])
      result.push({ vertices, bounds: new Box3().setFromPoints(vertices), name: bone ?? mesh.name })
    }
  }
  assert.ok(result.length, name)
  return result
}

// Только сквозное пересечение. Касание концом ребра и общая плоскость
// не означают проникновения. AABB здесь служит только для отсечения.
const ray = new Ray(),
  hit = new Vector3()
function cuts(edges, [a, b, c]) {
  for (let i = 0; i < 3; i++) {
    ray.origin.copy(edges[i])
    ray.direction.subVectors(edges[(i + 1) % 3], ray.origin)
    const length = ray.direction.length()
    ray.direction.normalize()
    if (!ray.intersectTriangle(a, b, c, false, hit)) continue
    const d = hit.distanceTo(ray.origin)
    if (d > 1e-8 && d < length - 1e-8) return true
  }
  return false
}
export function intersections(moving, fixed) {
  const area = new Box3()
  for (const a of moving) area.union(a.bounds)
  const nearby = fixed.filter((b) => area.intersectsBox(b.bounds))
  const pairs = {}
  for (const a of moving)
    for (const b of nearby) {
      if (!a.bounds.intersectsBox(b.bounds)) continue
      if (cuts(a.vertices, b.vertices) || cuts(b.vertices, a.vertices)) {
        const key = a.name + ' × ' + b.name
        pairs[key] = (pairs[key] ?? 0) + 1
      }
    }
  return pairs
}

// Дерево отсечения собирается один раз в координатах каждой жёсткой
// детали. На каждом шаге меняется только поза движущейся сетки.
export function tree(triangles) {
  const bounds = new Box3()
  for (const tri of triangles) bounds.union(tri.bounds)
  if (triangles.length <= 8) return { bounds, triangles }
  const size = bounds.getSize(new Vector3())
  const axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z'
  triangles.sort((a, b) => a.bounds.min[axis] - b.bounds.min[axis])
  const mid = Math.floor(triangles.length / 2)
  return { bounds, children: [tree(triangles.slice(0, mid)), tree(triangles.slice(mid))] }
}
export function collisions(node, tri, report) {
  if (!node.bounds.intersectsBox(tri.bounds)) return
  if (node.children) {
    for (const child of node.children) collisions(child, tri, report)
  } else {
    for (const key of Object.keys(intersections([tri], node.triangles))) report(key)
  }
}
