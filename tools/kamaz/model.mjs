import { workshop, V, box, panel, rod } from '../moskvich/parts.mjs'
import { film, finishCabin } from './finish.mjs'
import { wheels } from './wheels.mjs'
import { workshopBody } from './body.mjs'
import { tools } from './equipment.mjs'
import { badges, signals } from './signals.mjs'
import { behindCab } from './behind-cab.mjs'
import * as T from 'three'

// Оси разнесены до 4180 мм. Обе части шасси перемещаются как жёсткие сборки.
const shift = 0.32708
function donor(w, geom, mat, i) {
  const { position: p } = geom.attributes
  const fixed = [],
    moving = []
  const ids = geom.index.array,
    v = new V()
  for (let k = 0; k < ids.length; k += 3) {
    const f = ids.slice(k, k + 3)
    const z = Math.min(...Array.from(f, (j) => p.getZ(j)))
    const y = Math.max(...Array.from(f, (j) => p.getY(j)))
    // Сняты старый фургон с имитацией люков, колёса, запаска и верхушка мачты.
    if ([18, 20, 21, 22, 24, 25, 26].includes(i)) continue
    if (i === 19 && y > 2.91) continue
    // Заднюю стенку кабины оставляем. Обе лестницы и крепления за ней строятся заново.
    if (i === 1 && z > -1.46) continue
    if (i === 0 && z > -1.05 && z < 3.41) continue
    // У старого бачка крышка была отдельной частью чёрного пластика кабины.
    if (i === 0 && z > -1.73 && z < -1.58 && y > 2 && y < 2.05) continue
    if ([3, 4, 5, 10, 13, 14].includes(i) && z > -1.05) continue
    if (i === 6 && z > -1.57 && y > 1.26) continue
    // Удаляем целиком прежние впуск, бачок, хомуты, выпуск и вторую стойку мачты.
    if ([9, 15, 16, 17].includes(i) || (i === 11 && z > -2)) continue
    const onRim =
      i === 0 &&
      Array.from(f).every((j) => {
        v.fromBufferAttribute(p, j).sub(w.old)
        return v.length() < 0.261 && Math.abs(v.dot(w.axis)) < (v.length() < 0.143 ? 0.111 : 0.05)
      })
    ;(onRim ? moving : fixed).push(...f)
  }
  if (!moving.length && !fixed.length) return
  if (i === 0)
    mat
      .setMetallicFactor(0.04)
      .setRoughnessFactor(0.64)
      .setBaseColorFactor([0.066, 0.077, 0.091, 1])
  if (i === 6)
    mat
      .setMetallicFactor(0.49)
      .setRoughnessFactor(0.34)
      .setBaseColorFactor([0.033, 0.038, 0.045, 1])
  if (i === 35)
    mat
      .setBaseColorFactor([0.08, 0.133, 0.167, 0.41])
      .setRoughnessFactor(0.073)
      .setMetallicFactor(0.08)
  const grip = new Set(moving)
  for (let j = 0; j < p.count; j++) {
    const x = p.getX(j),
      y = p.getY(j),
      z = p.getZ(j)
    const dz =
      i === 6 && z >= -1.936 && z <= 1.765 && y < 1.2
        ? shift * T.MathUtils.clamp((z + 0.15) / 1.2, -1, 1)
        : z < 0
          ? -shift
          : shift
    p.setZ(j, z + dz)
    if (i === 36) {
      p.setY(j, 2.626 + (y - 2.626) * 0.57)
      p.setZ(j, z + dz + (2.626 - y) * 0.243)
    }
    if (
      !grip.has(j) &&
      i === 0 &&
      x < -0.42 &&
      z > -2.665 &&
      z < -1.96 &&
      y > 1.49 &&
      y < 2.42 &&
      x > -0.972
    )
      p.setY(j, y - 0.106)
  }
  const target =
    i === 35
      ? w.windows
      : i >= 30 && i <= 33
        ? w.beam
        : i === 37
          ? w.hook
          : i === 12
            ? w.hitch
            : w.Body
  if (i === 1) w.emit(target.getMesh(), film(geom, fixed), mat)
  else if (fixed.length) w.emit(target.getMesh(), geom, mat, fixed)
  if (moving.length)
    w.emit(
      w.rim.getMesh(),
      geom.clone().translate(...w.center.clone().negate().toArray()),
      mat,
      moving,
    )
}
function cabin(w) {
  const n = w.node('Cabin')
  const add = (g, c, m = w.trim) => w.paint(n, m, c, g)
  const grey = 0x46525c
  // Центральное место, подголовники, подушки и рельеф обивки.
  for (const x of [-0.694, -0.04, 0.6]) {
    const y = x < -0.4 ? -0.106 : 0
    if (x === -0.04) {
      add(panel([x, 2.08, -2.425], [0.48, 0.61, 0.118], 0.054, 0.007, -0.15), grey)
      add(panel([x, 1.77, -2.68], [0.48, 0.48, 0.126], 0.049, 0.006, Math.PI / 2), grey)
      add(box([x, 1.542, -2.57], [0.36, 0.3, 0.34]), 0x242931)
    }
    add(panel([x, 2.456 + y, -2.383], [0.318, 0.227, 0.124], 0.048, 0.008, -0.11), 0x52616e)
    for (const dx of [-0.09, 0.09])
      add(rod([x + dx, 2.27 + y, -2.42], [x + dx, 2.4 + y, -2.4], 0.01), 0x889299, w.metal)
    add(box([x + 0.224, 1.85 + y, -2.53], [0.046, 0.058, 0.043], -0.22), 0xc12815)
  }
  for (const x of [-0.805, -0.546]) {
    add(box([x, 1.339, -3.317], [0.109, 0.025, 0.166], 0.13), 0x15191d)
    for (let i = -2; i <= 2; i++)
      add(box([x, 1.353 - i * 0.004, -3.317 + i * 0.029], [0.098, 0.009, 0.009]), 0x67696b)
  }
  // Навигатор, радиостанция, центральная консоль и ручки.
  add(panel([-0.075, 2.174, -3.31], [0.311, 0.189, 0.037], 0.016, 0.002, -0.19), 0x161b22)
  add(rod([-0.075, 1.96, -3.34], [-0.075, 2.14, -3.32], 0.022), grey)
  add(box([-0.037, 1.824, -3.236], [0.32, 0.292, 0.082], -0.21), 0x242831)
  for (let i = -2; i <= 2; i++)
    for (let j = 0; j < 3; j++)
      add(
        box(
          [-0.037 + i * 0.051, 1.845 + j * 0.04, -3.193 + j * 0.009],
          [0.042, 0.024, 0.018],
          -0.17,
        ),
        i || j ? 0x596670 : 0xb43226,
      )
  for (let i = -1; i <= 1; i++)
    add(
      rod([-0.037 + i * 0.081, 1.757, -3.23], [-0.037 + i * 0.081, 1.768, -3.175], 0.028, 12),
      0x707982,
      w.metal,
    )
  for (const s of [-1, 1]) {
    add(box([-0.04 + s * 0.946, 1.903, -2.85], [0.056, 0.054, 0.308]), grey)
    add(box([-0.04 + s * 0.951, 1.969, -2.847], [0.026, 0.018, 0.193]), 0xa1a3a6, w.metal)
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 5; j++)
        add(
          box([-0.04 + s * 1.214, 0.713 + i * 0.262, -3.28 + j * 0.046], [0.091, 0.022, 0.042]),
          0x13181c,
          w.metal,
        )
  }
  // Воздуховоды и клавиши управления.
  for (let i = 0; i < 6; i++)
    add(box([0.396, 1.987 + i * 0.014, -3.319], [0.277, 0.005, 0.028]), 0x22252c)
  for (let i = 0; i < 4; i++)
    add(box([-0.037 + i * 0.031, 1.862, -3.163], [0.018, 0.012, 0.007]), 0xc6ceca)
  // Новый обод с круглым сечением и центральная клавиша.
  const rim = w.rim,
    tilt = -Math.atan2(1, 0.325)
  w.paint(rim, w.trim, 0x22262b, new T.TorusGeometry(0.24, 0.018, 8, 56).rotateX(tilt))
  w.paint(rim, w.metal, 0x9ba1a5, box([0, 0.034, 0.011], [0.055, 0.006, 0.02], -0.32))
}
export async function truckModel(doc, scene, buffer, emit, items) {
  const w = workshop(doc, scene, buffer, emit)
  w.Body = scene.listChildren()[0]
  if (items.length !== 38 || items[1][1].getName() !== 'Zelenka_CODD')
    throw Error('Раскладка донора КамАЗа изменилась')
  w.vinyl = items[1][1]
  w.old = new V(-0.6234, 2.153, -2.773)
  w.center = w.old.clone().add(new V(0, 0, -shift))
  w.axis = new V(0, 1, 0.325).normalize()
  w.mesh = (name, origin) => w.node(name, origin).setMesh(doc.createMesh(name + 'Parts'))
  w.rim = w
    .mesh('SteeringWheel', w.center.toArray())
    .setExtras({ axis: w.axis.toArray(), ratio: 15 })
  w.windows = w.mesh('Windows')
  w.beam = w.mesh('Beam')
  w.hook = w.mesh('TowHook')
  w.hitch = w.mesh('Hitch')
  items.forEach((item) => donor(w, ...item))
  cabin(w)
  await behindCab(w)
  await wheels(w)
  workshopBody(w)
  tools(w)
  await finishCabin(w)
  await badges(w)
  signals(w)
  w.flush()
}
