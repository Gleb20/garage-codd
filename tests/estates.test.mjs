import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, Group, Matrix4, MeshBasicMaterial, PlaneGeometry } from 'three'
import { sectors } from '../src/world/ring.ts'
import { verges } from '../src/world/verges.js'

test('Все грани восьми домов отделены от экранов и ограды, крыши совпадают с верхом фасадов', () => {
  const materials = {
    plane: new PlaneGeometry(),
    box: new BoxGeometry(),
    solid: new MeshBasicMaterial(),
    trees: Array.from({ length: 3 }, () => new MeshBasicMaterial()),
    estates: {
      walls: Array.from({ length: 4 }, () => new MeshBasicMaterial()),
      roof: new MeshBasicMaterial(),
    },
  }
  const matrix = new Matrix4()
  for (const sector of sectors) {
    const group = new Group()
    verges(group, materials, sector)
    const walls = [],
      roofs = []
    for (const mesh of group.children) {
      if (!mesh.isInstancedMesh) assert.fail('Лишняя сетка или источник света')
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        const e = matrix.elements
        const base = e[13] - e[5] * 0.5
        const top = e[13] + e[5] * 0.5
        if (materials.estates.walls.includes(mesh.material)) {
          assert.equal(mesh.geometry, materials.plane)
          assert.equal(base, 0)
          walls.push(top)
        } else if (mesh.material === materials.estates.roof) {
          assert.equal(mesh.geometry, materials.box)
          assert.ok(Math.abs(e[12]) > 100)
          roofs.push(base)
        } else if (mesh.material === materials.solid)
          assert.ok(top < 10, 'Часть дома осталась в дорожном тумане')
      }
    }
    const count = [0, 1, 3, 5].includes(sector.index) ? 2 : 0
    assert.equal(walls.length, count * 4)
    assert.equal(roofs.length, count * 6)
    // Карниз опущен на сантиметр относительно края стены.
    for (const h of walls) assert.ok(roofs.some((y) => Math.abs(y + 0.01 - h) < 0.0001))
  }
})
