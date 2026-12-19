import * as T from 'three'

// Разрезы UV не должны отделять половину детали при выборе подвижного узла.
export function islands(source) {
  const result = []
  for (const n of source.listNodes())
    for (const p of n.getMesh().listPrimitives()) {
      const g = new T.BufferGeometry()
      for (const [key, name] of Object.entries({
        position: 'POSITION',
        normal: 'NORMAL',
        uv: 'TEXCOORD_0',
      })) {
        const a = p.getAttribute(name)
        if (a) g.setAttribute(key, new T.BufferAttribute(a.getArray().slice(), a.getElementSize()))
      }
      g.applyMatrix4(new T.Matrix4().fromArray(n.getWorldMatrix())).normalizeNormals()
      const ids = p.getIndices().getArray(),
        pos = g.attributes.position
      const links = new Map(),
        edges = []
      const find = (i) => (edges[i] === i ? i : (edges[i] = find(edges[i])))
      for (let i = 0; i < ids.length; i += 3) {
        edges[i] = i
        for (const j of ids.subarray(i, i + 3)) {
          const key = new T.Vector3()
            .fromBufferAttribute(pos, j)
            .toArray()
            .map((x) => Math.round(x * 1e5))
            .join('/')
          if (links.has(key)) edges[find(i)] = find(links.get(key))
          else links.set(key, i)
        }
      }
      const groups = new Map()
      for (let i = 0; i < ids.length; i += 3) {
        const k = find(i)
        if (!groups.has(k)) groups.set(k, [])
        groups.get(k).push(ids[i], ids[i + 1], ids[i + 2])
      }
      result.push(
        [...groups.values()].map((indices) => {
          const geom = new T.BufferGeometry()
          const unique = [...new Set(indices)],
            remap = new Map(unique.map((v, i) => [v, i]))
          geom.setIndex(indices.map((v) => remap.get(v)))
          for (const [key, a] of Object.entries(g.attributes))
            geom.setAttribute(
              key,
              new T.Float32BufferAttribute(
                unique.flatMap((v) =>
                  Array.from(a.array.subarray(v * a.itemSize, (v + 1) * a.itemSize)),
                ),
                a.itemSize,
              ),
            )
          geom.computeBoundingBox()
          return geom
        }),
      )
    }
  return result
}
