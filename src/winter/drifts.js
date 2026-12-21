import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from '../world/surfaces.js'

const snow = '#ccdfef'
const blue = '#2877ad'
const coal = '#253742'

// Декорации неподвижны в системе координат своей группы.
// Одна геометрия на повторяющийся тип участка, без вызова на каждую деталь.
function props() {
  const parts = []
  function append(g, x, y, z, tint) {
    const c = new T.Color(tint)
    const rgb = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)
    for (let i = 0; i < rgb.count; i++) rgb.setXYZ(i, c.r, c.g, c.b)
    g.setAttribute('color', rgb)
    parts.push(g.translate(x, y, z))
  }
  function box(x, y, z, w, h, d, c = snow) {
    append(new T.BoxGeometry(w, h, d), x, y, z, c)
  }
  function ball(x, y, z, r, c = snow, height = 1) {
    const n = r < 0.1 ? 5 : 8
    append(new T.SphereGeometry(r, n, n - 2).scale(1, height, 1), x, y, z, c)
  }
  function snowman(x, y, z, side = 1) {
    ball(x, y + 0.27, z, 0.43)
    ball(x, y + 0.82, z, 0.325)
    ball(x, y + 1.26, z, 0.24)
    ball(x, y + 1.068, z, 0.245, blue, 0.36)
    ball(x, y + 1.45, z, 0.219, '#ad2c2d', 0.87)
    ball(x, y + 1.424, z, 0.233, snow, 0.24)
    ball(x, y + 1.66, z, 0.075)
    for (const d of [-1, 1]) {
      ball(x - 0.214 * side, y + 1.29, z + d * 0.084, 0.03, coal)
      append(
        new T.CylinderGeometry(0.015, 0.026, 0.55, 6).rotateX(d * 1.17),
        x,
        y + 0.92,
        z + d * 0.493,
        '#63442d',
      )
      ball(x, y + 1.02, z + d * 0.73, 0.087, blue, 1.3)
    }
    for (let i = 0; i < 3; i++)
      ball(x - (0.322 - 0.018 * Math.abs(i - 1)) * side, y + 0.704 + 0.12 * i, z, 0.038, coal)
    append(
      new T.ConeGeometry(0.056, 0.24, 7).rotateZ(side * Math.PI * 0.51),
      x - 0.34 * side,
      y + 1.206,
      z,
      '#ff8523',
    )
  }
  function combine() {
    const merged = mergeGeometries(parts)
    for (const part of parts) part.dispose()
    return merged
  }
  return { append, box, snowman, combine }
}

export function verge(service) {
  const { append, snowman, combine } = props()
  const rnd = random(742)
  const half = service ? 56 : 76
  // Снег за правым отбойником обрывается до начала съезда и береговой стенки.
  const bank = new T.PlaneGeometry(2, 2 * half, 6, 46).rotateX(-Math.PI / 2)
  const p = bank.attributes.position
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i)
    const z = p.getZ(i)
    const fade = T.MathUtils.smoothstep(half - Math.abs(z), 0, 8)
    const height = 0.39 + 0.082 * Math.cos(z * 0.73) + 0.08 * Math.sin(z * 0.27)
    p.setX(i, u * (1.26 + 0.23 * Math.sin(z * 0.28) + 0.09 * rnd()))
    p.setY(i, fade * (1 - u * u) * (height + 0.086 * rnd()) - 0.055)
  }
  bank.computeVertexNormals()
  append(bank, 5.48, 0, 0, snow)
  snowman(7.43, 0, 17)
  return combine()
}

export function depotDrifts() {
  const { append, box, snowman, combine } = props()
  box(19.62, 6.675, -5.4, 10.48, 0.124, 17.8)
  box(19.21, 7.748, 8.71, 10.61, 0.14, 11.07)
  box(13.03, 3.376, 5.56, 2.38, 0.092, 4.05)
  // Матовый щит-основание для световой надписи на крыше.
  box(14.55, 7.22, -5.4, 0.2, 1.32, 12.41, '#1c3342')
  box(14.54, 7.91, -5.4, 0.27, 0.078, 12.43)
  for (const s of [-1, 1]) {
    for (const side of [-1, 1]) {
      const x = side < 0 ? -9.04 : 9.66,
        z = s * 19.15
      box(x, 0.227, z, side < 0 ? 7.53 : 8.3, 0.086, 7.29)
      append(new T.SphereGeometry(1, 10, 5).scale(3.21, 0.38, 1.25), x, 0.18, z + s * 1.4, snow)
    }
  }
  for (const z of [-12.7, -4.25, 4.25, 12.7]) box(-11.94, 0.214, z, 1.8, 0.084, 1.91)
  snowman(6.54, 0.268, 18.42)
  return combine()
}

export function cycleDrifts(roofs) {
  const { box, snowman, combine } = props()
  for (const [x, y, z, w, d] of roofs) box(x, y + 0.042, z, w + 0.08, 0.096, d + 0.08)
  snowman(81.93, 0, 5.4)
  return combine()
}
