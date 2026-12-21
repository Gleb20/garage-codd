import * as T from 'three'

// Groups of construction elements with the same material use a single draw.
export function batches(parent, materials, lampPositions) {
  const groups = new Map(),
    tmp = new T.Object3D()
  function place(shape, mat, x, y, z, w, h, d, c, ry = 0, rz = 0, night, lamp) {
    tmp.position.set(x, y, z)
    tmp.scale.set(w, h, d)
    tmp.rotation.set(0, ry, rz, 'YXZ')
    tmp.updateMatrix()
    if (!groups.has(mat)) groups.set(mat, { shape, list: [] })
    groups.get(mat).list.push([tmp.matrix.clone(), new T.Color(c), night, lamp])
  }
  return {
    roof(x, y, z, w, h, d, c) {
      place('box', materials.solid, x, y, z, w, h, d, c)
      ;(parent.userData.roofs ??= []).push([x, y + h / 2, z, w, d])
    },
    box: (x, y, z, w, h, d, c, ry = 0, rz = 0) =>
      place('box', materials.solid, x, y, z, w, h, d, c, ry, rz),
    lamp: (x, y, z, w, h, d, c, ry = 0) =>
      place('box', materials.solid, x, y, z, w, h, d, c, ry, 0, [24, 16, 8], true),
    flood: (x, y, z, ry, rz, beam) =>
      place(
        'box',
        materials.solid,
        x,
        y,
        z,
        0.035,
        0.35,
        1.13,
        '#d7e1e3',
        ry,
        rz,
        [27, 24, 21],
        beam,
      ),
    lit: (x, y, z, w, h, d, c, night) =>
      place('box', materials.solid, x, y, z, w, h, d, c, 0, 0, night),
    rail: (x, y, z, w, h, d, c, ry = 0) => place('box', materials.rail, x, y, z, w, h, d, c, ry),
    pole: (x, y, z, w, h, d, c, rz = 0) =>
      place('pole', materials.steel, x, y, z, w, h, d, c, 0, rz),
    face: (mat, x, y, z, w, h, ry = 0, c = '#ffffff') =>
      place('plane', mat, x, y, z, w, h, 1, c, ry),
    end() {
      for (const [m, { list, shape }] of groups) {
        const mesh = new T.InstancedMesh(materials[shape], m, list.length)
        list.forEach(([matrix, col, night, lamp], i) => {
          mesh.setMatrixAt(i, matrix)
          mesh.setColorAt(i, col)
          if (lamp && lampPositions)
            lampPositions.push(new T.Vector3().setFromMatrixPosition(matrix))
          if (night) materials.lights.add(parent, mesh, i, matrix, col, night, lamp)
        })
        mesh.receiveShadow = m === materials.solid
        mesh.castShadow = false
        mesh.computeBoundingSphere()
        parent.add(mesh)
      }
    },
  }
}
