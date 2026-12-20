import { Float32BufferAttribute, MathUtils } from 'three'

// В trim.mjs оба баллона объединены по материалу. Сталь целиком остаётся
// на крыше, тросы и чёрные наконечники находятся в одной сетке Seal.
export function fenders(scene) {
  const skins = ['FendersParts', 'FendersParts_1'].map((name) => {
    const geometry = scene.getObjectByName(name).geometry
    const base = geometry.attributes.position
    const position = new Float32BufferAttribute(new Float32Array(base.count * 3), 3)
    geometry.setAttribute('position', position)
    return { geometry, base, position }
  })
  let last
  function move(stow) {
    if (last === stow) return
    last = stow
    // Сначала поднять нижний торец над планширем, затем перенести
    // внутрь и осадить на палубу. На заходе обратный порядок.
    const lift = MathUtils.smoothstep(stow, 0, 0.64)
    const tuck = MathUtils.smoothstep(stow, 0.57, 1)
    const out = 0.005 * MathUtils.smoothstep(stow, 0, 0.2) * (1 - tuck)
    const rise = 0.942 * lift - 0.084 * MathUtils.smoothstep(stow, 0.84, 1)
    for (const { geometry, base, position } of skins) {
      for (let i = 0; i < base.count; i++) {
        const x = base.getX(i),
          y = base.getY(i),
          z = base.getZ(i)
        const bow = z < -1
        // До ушка перемещение жёсткое. Выбираем трос от ушка к
        // перегибу за крышей, верхний участок остаётся на опоре.
        const dx = out - (bow ? 0.287 : 0.218) * tuck
        const dz = (bow ? -0.116 : 0.076) * tuck
        if (y <= 1.3681) {
          position.setXYZ(i, x + dx, y + rise, z + dz)
          continue
        }
        // Центр кольца трубки из trim.mjs. Одинаковое смещение всех
        // вершин кольца сохраняет диаметр троса при выборке слабины.
        const n = geometry.attributes.normal
        const cy = y - 0.011 * n.getY(i)
        const top = bow ? 2.709 : 2.67
        const w = MathUtils.clamp((top - cy) / (top - 1.355), 0, 1)
        const tx = MathUtils.lerp(bow ? 1.325 : 1.358, 1.568, w)
        const tz = MathUtils.lerp(bow ? -2.784 : -0.084, bow ? -3.094 : 0.78, w)
        const straight = cy < top ? lift : 0
        // На корме трос огибает верхнюю кромку крыши.
        const lip = !bow && cy > 2.75 && x > 1.08 ? 0.027 : 0
        position.setXYZ(
          i,
          x + dx * w + straight * (tx - x + 0.011 * n.getX(i)),
          y + rise * w + lip,
          z + dz * w + straight * (tz - z + 0.011 * n.getZ(i)),
        )
      }
      position.needsUpdate = true
      geometry.computeBoundingBox()
      geometry.computeBoundingSphere()
    }
  }
  move(0)
  return move
}
