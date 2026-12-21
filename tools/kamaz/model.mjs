import { closeDoorTrim, cabinControls } from './controls.mjs'
import { cabinDetails } from './details.mjs'
import { workshop, V, box, panel, rod, pipe } from '../moskvich/parts.mjs'
import { film, finishCabin } from './finish.mjs'
import { wheels } from './wheels.mjs'
import { workshopBody } from './body.mjs'
import { tools } from './equipment.mjs'
import { badges, signals } from './signals.mjs'
import { windshieldTexture, windshieldUV } from './windshield.mjs'
import { behindCab } from './behind-cab.mjs'
import * as T from 'three'

// Оси разнесены до 4180 мм. Обе части шасси перемещаются как жёсткие сборки.
const shift = 0.32708
function donor(w, geom, mat, i) {
  const { position: p } = geom.attributes
  const fixed = []
  let replaced = 0
  const pulls = [0, 0]
  const ids = geom.index.array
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
    // Пять островов вперемешку. Колонка, руль, переключатель (777)
    // и обе части старого рычага КПП (133 + 154) заменены целиком.
    const triangle = k / 3
    if (
      (i === 0 && triangle >= 2155 && triangle <= 3218) ||
      (i === 23 && triangle >= 72 && triangle < 80)
    ) {
      replaced++
      continue
    }
    // Скобы и ниши отлиты вместе с обшивкой. Вырезаем по периметру
    // каждого углубления, не затрагивая соседние уплотнители окна.
    if (
      i === 0 &&
      f.every((j) => {
        const x = Math.abs(p.getX(j) + 0.04)
        const z = p.getZ(j) - shift
        return (
          x > 0.8 && x < 1.035 && z > -3.1 && z < -2.732 && p.getY(j) > 1.906 && p.getY(j) < 2.06
        )
      })
    ) {
      pulls[Number(p.getX(f[0]) > 0)]++
      continue
    }
    fixed.push(...f)
  }
  if ((i === 0 && replaced !== 1064) || (i === 23 && replaced !== 8))
    throw Error('Изменилась сетка органов управления ' + i + ' ' + replaced)
  if (i === 0) {
    if (pulls.some((n) => n !== 89)) throw Error('Изменилась сетка дверных карт КамАЗа')
    closeDoorTrim(geom, fixed)
  }
  if (!fixed.length) return
  if (i === 0)
    mat.setMetallicFactor(0).setRoughnessFactor(0.53).setBaseColorFactor([0.024, 0.028, 0.032, 1])
  if (mat.getName() === 'Plastic_WY') mat.setMetallicFactor(0).setRoughnessFactor(0.51)
  if (i === 6)
    mat
      .setMetallicFactor(0.08)
      .setRoughnessFactor(0.29)
      .setBaseColorFactor([0.033, 0.038, 0.045, 1])
  if (i === 35)
    mat
      .setBaseColorFactor([0.08, 0.133, 0.167, 0.41])
      .setRoughnessFactor(0.056)
      .setMetallicFactor(0)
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
    if (i === 0 && x < -0.42 && z > -2.665 && z < -1.96 && y > 1.49 && y < 2.42 && x > -0.972)
      p.setY(j, y - 0.106)
  }
  if (i === 36) windshieldUV(geom)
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
  // Козырёк, утопленный щиток и центральная панель по панораме кабины.
  const graphite = 0x202428
  const screen = (p, d, tint, angle) => add(box(p, d, angle), tint)
  // Закрываем весь проём прежнего щитка под приподнятым кожухом.
  screen([-0.644, 1.947, -3.344], [0.498, 0.18, 0.124], 0x292f33, -0.28)
  screen([-0.626, 2.053, -3.35], [0.484, 0.181, 0.105], graphite, -0.28)
  screen([-0.626, 2.15, -3.348], [0.5, 0.025, 0.166], 0x292f33, -0.1)
  for (const s of [-1, 1])
    screen([-0.626 + s * 0.233, 2.053, -3.29], [0.022, 0.177, 0.069], 0x262b30, -0.28)
  w.details.face(n, [4, 3, 504, 158], [-0.626, 2.057, -3.294], [0.441, 0.143], -0.28)
  // Общая наклонная плоскость под дисплеем исключает утопленные в торпедо кнопки.
  const base = [-0.041, 1.866, -3.166],
    angle = -0.21
  const fit = (g, c, m) => add(g.rotateX(angle).translate(...base), c, m)
  fit(panel([0, 0, -0.071], [0.313, 0.304, 0.14], 0.022, 0.004), graphite)
  w.details.face(n, [2, 173, 252, 226], base, [0.293, 0.28], angle)
  for (const s of [-1, 1]) {
    fit(rod([s * 0.12, 0.108, 0], [s * 0.12, 0.108, 0.017], 0.018, 12), 0x6a6f72, w.metal)
    for (let i = 0; i < 4; i++)
      fit(box([s * 0.139, 0.018 - i * 0.022, 0.003], [0.01, 0.012, 0.008]), 0x73787b)
  }
  for (const x of [-0.088, 0, 0.088]) {
    // Одно кольцо и одна торцевая крышка на регулятор.
    const dial = new T.LatheGeometry(
      [
        [0.025, 0],
        [0.025, 0.023],
        [0.021, 0.029],
        [0, 0.029],
      ].map(([r, h]) => new T.Vector2(r, h)),
      12,
    )
    fit(dial.rotateX(Math.PI / 2).translate(x, -0.11, 0), 0x353b40)
    fit(box([x, -0.095, 0.03], [0.003, 0.009, 0.002]), 0xf6efde)
  }
  // Ручка пассажира, выдвижной лоток и воздуховод.
  add(box([0.478, 1.905, -3.34], [0.535, 0.228, 0.045], -0.26), 0x31373d)
  for (const x of [0.25, 0.666])
    add(box([x, 1.926, -3.306], [0.034, 0.037, 0.086], -0.17), graphite)
  add(rod([0.241, 1.923, -3.267], [0.675, 1.923, -3.267], 0.018, 10), graphite)
  add(box([0.478, 2.032, -3.374], [0.54, 0.024, 0.143]), 0x15191c)
  // Стойка продолжается до пола, на оси рулевого колеса отдельный кожух.
  add(rod([-0.681, 1.295, -3.413], [-0.6234, 1.979, -3.157], 0.048, 12, 0.052), graphite)
  add(rod([-0.6234, 1.89, -3.185], [-0.6234, 2.033, -3.139], 0.083, 16, 0.061), 0x282e33)
  for (const y of [1.894, 1.917, 1.94]) {
    const r = 0.086 - (y - 1.89) * 0.14
    add(
      rod(
        [-0.6234, y, -3.185 + (y - 1.89) * 0.325],
        [-0.6234, y + 0.012, -3.181 + (y - 1.89) * 0.325],
        r,
        12,
      ),
      0x171b1e,
    )
  }
  // Ручная тангента со шнуром справа от водителя.
  add(box([-0.246, 1.871, -3.246], [0.051, 0.095, 0.044], -0.19), graphite)
  add(panel([-0.246, 1.871, -3.214], [0.077, 0.123, 0.052], 0.017, 0.005, -0.19), 0x171b20)
  for (let i = 0; i < 5; i++)
    add(
      box([-0.246, 1.888 + 0.008 * i, -3.189 - 0.0015 * i], [0.046, 0.003, 0.004], -0.19),
      0x596062,
    )
  add(
    pipe(
      [
        [-0.246, 1.821, -3.19],
        [-0.249, 1.734, -3.153],
        [-0.221, 1.687, -3.125],
        [-0.197, 1.714, -3.127],
        [-0.195, 1.775, -3.17],
      ],
      0.005,
      5,
    ),
    0x191b1d,
  )
  // Рычаги под рулём закреплены на неподвижном кожухе.
  for (const s of [-1, 1]) {
    add(
      rod([-0.6234 + s * 0.035, 1.998, -3.136], [-0.6234 + s * 0.226, 2.037, -3.178], 0.009),
      graphite,
    )
    add(
      rod(
        [-0.6234 + s * 0.166, 2.025, -3.165],
        [-0.6234 + s * 0.232, 2.038, -3.179],
        0.017,
        10,
        0.021,
      ),
      0x1e2228,
    )
  }
  cabinControls(add)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 5; j++)
        add(
          box([-0.04 + s * 1.214, 0.713 + i * 0.262, -3.28 + j * 0.046], [0.091, 0.022, 0.042]),
          0x13181c,
          w.metal,
        )
  }
  add(box([0.38, 2.012, -3.33], [0.239, 0.069, 0.043]), 0x101316)
  for (let i = 0; i < 5; i++)
    add(box([0.38, 1.99 + i * 0.013, -3.304], [0.231, 0.005, 0.028]), 0x212429)
  // Мягкая накладка на двух спицах. Положение обода и ось хвата сохранены.
  const rim = w.rim,
    tilt = -Math.atan2(1, 0.325)
  const turn = (g, c, m = w.trim) => w.paint(rim, m, c, g.rotateX(tilt))
  turn(new T.TorusGeometry(0.24, 0.018, 8, 56), 0x202428)
  turn(rod([0, 0, -0.123], [0, 0, -0.012], 0.049, 20, 0.065), 0x191d21)
  for (const s of [-1, 1]) {
    turn(box([s * 0.145, -0.019, -0.016], [0.166, 0.051, 0.029], 0, -s * 0.2, -s * 0.145), 0x2d3439)
    turn(box([s * 0.143, 0.007, -0.015], [0.155, 0.008, 0.021], 0, -s * 0.2, -s * 0.145), 0x1c2024)
  }
  turn(panel([0, 0, -0.006], [0.163, 0.117, 0.052], 0.037, 0.009), 0x30363c)
  turn(panel([0, 0, 0.022], [0.131, 0.084, 0.013], 0.027, 0.003), 0x282f34)
  turn(box([0, 0, 0.03], [0.046, 0.012, 0.003]), 0xabb1ac, w.metal)
}
export async function truckModel(doc, scene, buffer, emit, items) {
  const w = workshop(doc, scene, buffer, emit)
  w.Body = scene.listChildren()[0]
  if (
    items.length !== 38 ||
    items[1][1].getName() !== 'Zelenka_CODD' ||
    items[36][1].getName() !== 'Transparent_CODD.001'
  )
    throw Error('Раскладка донора КамАЗа изменилась')
  w.vinyl = items[1][1]
  w.center = new V(-0.6234, 2.153, -2.773 - shift)
  w.axis = new V(0, 1, 0.325).normalize()
  w.mesh = (name, origin) => w.node(name, origin).setMesh(doc.createMesh(name + 'Parts'))
  w.rim = w
    .mesh('SteeringWheel', w.center.toArray())
    .setExtras({ axis: w.axis.toArray(), ratio: 15 })
  w.windows = w.mesh('Windows')
  w.beam = w.mesh('Beam')
  w.hook = w.mesh('TowHook')
  w.hitch = w.mesh('Hitch')
  items[36][1].getBaseColorTexture().setImage(await windshieldTexture()).setMimeType('image/png')
  items.forEach((item) => donor(w, ...item))
  w.details = await cabinDetails(w)
  cabin(w)
  await behindCab(w)
  await wheels(w)
  workshopBody(w)
  tools(w)
  await finishCabin(w)
  await badges(w)
  signals(w)
  w.flush()
  w.details.flush()
}
