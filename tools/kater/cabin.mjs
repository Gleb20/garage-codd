import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Path,
  PlaneGeometry,
  RingGeometry,
  Shape,
  TorusGeometry,
} from 'three'

export function cabin({ box, rod, node, add, animate, cable }) {
  const n = 'Saloon',
    p = 'Console',
    s = 'Skipper',
    w = 'SteeringWheel'
  box(n, 'Mat', [0, 1.19, -1.15], [2.35, 0.055, 3.54])
  box(n, 'Fabric', [0, 1.56, -2.889], [2.226, 0.72, 0.127])
  box(n, 'Lining', [0.635, 1.416, -2.629], [0.94, 0.496, 0.319], 0.023)
  box(n, 'Lining', [0, 2.603, -1.3], [2.3, 0.048, 3.25])
  for (const sign of [-1, 1]) {
    box(n, 'Lining', [1.178 * sign, 1.58, -1.23], [0.046, 0.72, 3.31])
  }
  // Кресло на стойке и опора для ног.
  rod(s, 'Steel', [0.54, 1.21, -1.557], [0.54, 1.62, -1.557], 0.066)
  rod(s, 'Seal', [0.54, 1.21, -1.557], [0.54, 1.26, -1.557], 0.178)
  box(s, 'Fabric', [0.54, 1.603, -1.56], [0.49, 0.129, 0.47], 0.055)
  box(s, 'Fabric', [0.54, 1.874, -1.336], [0.48, 0.526, 0.133], 0.058, [0.12, 0, 0])
  box(s, 'Fabric', [0.54, 2.201, -1.28], [0.326, 0.184, 0.128], 0.048)
  for (const x of [0.28, 0.8]) {
    rod(s, 'Steel', [x, 1.586, -1.421], [x, 1.79, -1.421], 0.019)
    rod(s, 'Steel', [x, 1.62, -1.421], [0.54, 1.62, -1.421], 0.017)
  }
  box(p, 'Seal', [1.141, 1.744, -1.967], [0.064, 0.141, 0.196], 0.022)
  for (const x of [0.28, 0.8]) box(s, 'Seal', [x, 1.79, -1.5], [0.068, 0.064, 0.34], 0.024)
  box(s, 'Seal', [0.54, 1.24, -2.085], [0.72, 0.05, 0.38], 0.02)
  for (let i = -5; i <= 5; i++)
    box(s, 'Steel', [0.54 + i * 0.056, 1.267, -2.085], [0.021, 0.005, 0.35])
  // Штурвал, втулка и три спицы. Ось наклонена к водителю.
  const center = [0.54, 1.938, -2.067],
    tilt = -0.32,
    axis = [0, -Math.sin(tilt), Math.cos(tilt)]
  const at = (d, x = 0, y = 0) =>
    center.map((c, i) => c + d * axis[i] + [x, y * Math.cos(tilt), y * Math.sin(tilt)][i])
  node(w, center).setExtras({ axis, ratio: 6.4 })
  rod(p, 'Polymer', at(-0.327), at(-0.073), 0.09, 0.064, 24)
  rod(w, 'Seal', at(-0.09), at(0.012), 0.057, 0.04, 24)
  rod(w, 'Steel', at(0.01), at(0.014), 0.027, 0.027, 24)
  add(w, 'Seal', new TorusGeometry(0.179, 0.016, 10, 48).rotateX(tilt).translate(...center))
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3
    const end = (r) => at(-0.048 + r * 0.265, r * Math.sin(a), -r * Math.cos(a))
    rod(w, 'Seal', end(0), end(0.178), 0.028, 0.013)
    rod(w, 'Steel', end(0.058), end(0.165), 0.012, 0.013)
  }
  animate('Steering', [[w, axis, (t) => 0.68 * Math.sin(t * 2 * Math.PI)]], 48)
  // Консоль, приборы, дисплеи, радиостанция и рычаг реверса.
  box(p, 'Lining', [0.639, 1.739, -2.621], [1.026, 0.206, 0.733], 0.027)
  // Все семь шкал сидят на одной наклонной плоскости щитка.
  const panel = [0.609, 1.936, -2.793],
    slope = -0.29,
    depth = 0.231
  box(p, 'Seal', panel, [0.94, 0.22, depth], 0.012, [slope, 0, 0])
  for (const [x, y, r, angle] of [
    [0.645, 0.03, 0.059, 0.8],
    [0.745, 0.002, 0.033, -0.3],
    [0.845, 0.03, 0.059, 0.59],
    [0.619, -0.063, 0.033, -0.5],
    [0.703, -0.063, 0.033, 0.42],
    [0.787, -0.063, 0.033, -0.95],
    [0.871, -0.063, 0.033, 0.18],
  ]) {
    const segments = r > 0.04 ? 24 : 16
    const dial = (material, geometry) =>
      add(
        p,
        material,
        geometry
          .translate(x - panel[0], y, depth / 2)
          .rotateX(slope)
          .translate(...panel),
      )
    // Открытая гильза утоплена в щиток на 2 мм. Обод и стекло делят границу.
    dial(
      'Seal',
      new CylinderGeometry(0.96 * r, r, 0.02, segments, 1, true)
        .rotateX(Math.PI / 2)
        .translate(0, 0, 0.008),
    )
    dial('Steel', new RingGeometry(0.89 * r, 0.96 * r, segments).translate(0, 0, 0.018))
    dial('Screen', new CircleGeometry(0.89 * r, segments).translate(0, 0, 0.018))
    const steps = segments / 2 - 2
    for (let i = 0; i <= steps; i++) {
      dial(
        'Polymer',
        new PlaneGeometry(0.045 * r, 0.15 * r)
          .translate(0, 0.68 * r, 0.01835)
          .rotateZ(4.6 * (i / steps - 0.5)),
      )
    }
    dial(
      'Red',
      new PlaneGeometry(0.065 * r, 0.72 * r).translate(0, 0.26 * r, 0.0187).rotateZ(angle),
    )
  }
  for (const x of [0.34, -0.676]) {
    if (x < 0) box(p, 'Lining', [-0.825, 1.57, -2.748], [0.658, 0.546, 0.434])
    box(p, 'Seal', [x, 1.94, -2.68], [0.327, 0.197, 0.09], 0.023)
    box(p, 'Screen', [x - 0.02, 1.94, -2.633], [0.249, 0.153, 0.009])
    for (let i = 0; i < 4; i++) {
      box(p, 'Teal', [x - 0.019, 1.882 + i * 0.037, -2.627], [0.232, 0.002, 0.003])
      box(p, 'Polymer', [x + 0.133, 1.889 + i * 0.034, -2.626], [0.018, 0.015, 0.017])
    }
    cable(
      p,
      'Green',
      [
        [x - 0.128, 1.915, -2.624],
        [x - 0.06, 1.969, -2.624],
        [x + 0.005, 1.938, -2.624],
        [x + 0.081, 1.994, -2.624],
      ],
      0.003,
    )
  }
  box(p, 'Seal', [0.159, 1.94, -2.768], [0.043, 0.156, 0.13], 0.013)
  box(p, 'Seal', [0.94, 1.871, -2.458], [0.241, 0.065, 0.187], 0.015)
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 6; i++)
      box(
        p,
        i === 5 ? 'Red' : 'Lining',
        [0.87 + 0.027 * i, 1.908, -2.51 + 0.032 * j],
        [0.019, 0.009, 0.021],
      )
  cable(
    p,
    'Seal',
    [
      [0.83, 1.86, -2.42],
      [0.79, 1.75, -2.28],
      [0.8, 1.72, -2.249],
      [1.1, 1.94, -2.36],
    ],
    0.01,
  )
  rod(p, 'Steel', [1.126, 1.745, -1.968], [0.961, 1.905, -2.057], 0.016)
  rod(p, 'Red', [0.94, 1.905, -2.057], [1.036, 1.905, -2.057], 0.032)
  // Диваны, рамка стола, кормовая тумба, спасательный жилет.
  box(n, 'Wood', [-0.768, 1.652, -1.408], [0.7, 0.063, 0.87], 0.021)
  rod(n, 'Steel', [-0.77, 1.21, -1.41], [-0.77, 1.64, -1.41], 0.052)
  for (const sign of [-1, 1]) {
    box(n, 'Fabric', [-0.77, 1.688, -1.408 + sign * 0.199], [0.583, 0.009, 0.359])
    box(n, 'Fabric', [-0.79, 1.424, -1.408 + sign * 0.761], [0.724, 0.38, 0.519], 0.047)
    box(n, 'Fabric', [-0.79, 1.71, -1.408 + sign * 0.99], [0.724, 0.42, 0.099], 0.03)
  }
  box(n, 'Wood', [0.875, 1.513, -0.292], [0.545, 0.589, 1.39], 0.03)
  box(n, 'Seal', [0.875, 1.82, -0.292], [0.555, 0.041, 1.398], 0.018)
  for (const x of [0.768, 0.982]) {
    box(n, 'Orange', [x, 2.18, 0.238], [0.193, 0.512, 0.127], 0.049)
    rod(n, 'Steel', [x, 2.421, 0.416], [x, 2.421, 0.269], 0.017)
    box(n, 'Seal', [x, 2.086, 0.164], [0.188, 0.042, 0.029])
  }
  box(n, 'Orange', [0.875, 2.435, 0.238], [0.388, 0.103, 0.119], 0.047)
  for (const x of [-0.135, 0.045]) rod(n, 'Seal', [x, 2.451, -2.937], [x, 2.6, -2.937], 0.023)
  for (const x of [-0.135, 0.045]) {
    rod(n, 'Seal', [x, 2.47, -2.98], [x, 2.47, -2.9], 0.077, 0.077, 24)
    for (let i = -3; i <= 3; i++)
      box(n, 'Steel', [x, 2.47 + 0.016 * i, -2.896], [0.111, 0.004, 0.006])
  }

  // Полка над лобовым стеклом. Две сквозные ниши с общей задней стенкой.
  const shelf = new Shape()
  shelf.moveTo(-1.05, 2.392)
  shelf.lineTo(-1.05, 2.51)
  shelf.lineTo(1.05, 2.51)
  shelf.lineTo(1.05, 2.392)
  shelf.closePath()
  for (const [left, right] of [
    [-0.947, -0.522],
    [-0.465, 0.17],
  ]) {
    const hole = new Path()
    const half = Math.PI / 2
    hole.absarc(right - 0.017, 2.432, 0.017, -half, 0)
    hole.absarc(right - 0.017, 2.471, 0.017, 0, half)
    hole.absarc(left + 0.017, 2.471, 0.017, half, Math.PI)
    hole.absarc(left + 0.017, 2.432, 0.017, Math.PI, 3 * half)
    hole.closePath()
    shelf.holes.push(hole)
  }
  add(
    n,
    'Wood',
    new ExtrudeGeometry(shelf, { depth: 0.064, bevelEnabled: false, curveSegments: 1 }).translate(
      0,
      0,
      -3.062,
    ),
  )
  box(n, 'Seal', [-0.39, 2.451, -3.065], [1.16, 0.093, 0.01])
  box(n, 'Wood', [-0.786, 2.451, -3.03], [0.012, 0.075, 0.055])
  for (let i = 0; i < 5; i++)
    box(n, 'Seal', [0.36 + i * 0.041, 2.45, -2.994], [0.033, 0.029, 0.012])

  // Подвесной монитор в левом углу развёрнут к посту управления.
  box(p, 'Seal', [-0.964, 2.485, -2.796], [0.044, 0.058, 0.033])
  const monitor = (material, geometry) =>
    add(p, material, geometry.rotateY(0.62).rotateX(0.13).translate(-0.964, 2.4, -2.788))
  monitor('Seal', new BoxGeometry(0.245, 0.149, 0.03))
  monitor('Screen', new BoxGeometry(0.213, 0.111, 0.002).translate(0, 0.006, 0.015))
  for (let i = -2; i <= 2; i++)
    monitor('Steel', new BoxGeometry(0.014, 0.006, 0.004).translate(i * 0.023, -0.062, 0.016))
}
