import { box, gradient, line, oval, paper, shape, type } from './print.js'

export function urban(g, title) {
  const lime = '#bcf727',
    violet = '#745fff'
  paper(g, '#10101e')
  // Матрица глобуса расходится к экватору.
  for (let row = -13; row <= 13; row++) {
    const a = row * 0.109
    for (let col = -17; col <= 17; col++) {
      const b = col * 0.088
      const x = 845 + 305 * Math.cos(a) * Math.sin(b),
        y = 285 + 297 * Math.sin(a)
      const size = 2 + 5 * Math.cos(a) * Math.cos(b)
      box(g, '#5e5e85', x, y, size, size)
    }
  }
  g.save()
  g.translate(815, 323)
  const point = (x, y) => [34 * (x - y), 18 * (x + y)]
  const path = (...pts) => 'M' + pts.map(([x, y]) => point(x, y).join(' ')).join('L')
  shape(g, '#29224f', path([-4, -4], [4, -4], [4, 4], [-4, 4]))
  for (let i = -4; i <= 4; i++) line(g, '#7569b5', 2, path([i, -4], [i, 4]) + path([-4, i], [4, i]))
  line(g, lime, 14, path([-3, 2], [-1, 2], [-1, 1], [2, 1], [2, -3], [4, -3]))
  // Высоты столбцов условные, без привязки к показателям конкретного города.
  for (const [x, y, h, accent] of [
    [-3, -1, 96],
    [-2, -3, 42],
    [-1, -1, 211],
    [0, -3, 145],
    [0, 0, 89],
    [1, -1, 163, 1],
    [3, 0, 97],
    [1, 3.2, 44],
    [0, 3.2, 82],
    [3.3, 2.4, 43],
  ]) {
    g.save()
    g.translate(...point(x, y))
    shape(g, accent ? '#b3ed18' : violet, `M-30 0l30 15v-${h}l-30 -15Z`)
    shape(g, accent ? '#578e2a' : '#392bc9', `M30 0l-30 15v-${h}l30 -15Z`)
    shape(g, accent ? '#f1ff97' : '#c1c1ff', `M-30 -${h}l30 -15 30 15 -30 15Z`)
    g.restore()
  }
  for (const [x, y] of [
    [-3, 2],
    [-1, 1],
    [2, 1],
    [2, -3],
  ]) {
    const [u, v] = point(x, y)
    oval(g, lime, u, v, 19, 12)
    oval(g, '#10101e', u, v, 9, 5)
  }
  g.restore()
  const [city, transport, data] = title.split(' ')
  type(g, city, '#eaeaff', 45, 156, 382, 141)
  type(g, transport, '#eaeaff', 41, 283, 536, 135)
  type(g, data, lime, 45, 437, 314, 154)
  box(g, violet, 386, 392, 46, 46)
}

export function metro(g, title) {
  const ice = '#61fffa'
  paper(g, gradient(g, 0, 0, 850, 0, '#101520', '#132836', '#143b42'))
  // Рёбра потолка, колонны и световой след на полу станции.
  g.save()
  g.clip(new Path2D('M465 -15H1020V520H465Z'))
  const vp = 765
  shape(g, gradient(g, 0, 295, 0, 500, '#538388', '#162532'), 'M457 298H1020V520H457Z')
  for (let i = -5; i <= 5; i++) {
    const x = vp + i * 92
    line(g, i % 2 ? '#63838a' : '#32525f', i % 2 ? 7 : 21, `M${vp} 253L${x} -25`)
    line(g, '#223b42', 3, `M${vp} 250L${x} 525`)
  }
  for (const d of [-1, 1]) {
    g.save()
    g.translate(vp, 262)
    g.scale(d, 1)
    for (const k of [0.31, 0.51, 0.85, 1.42]) {
      g.save()
      g.scale(k, k)
      shape(g, '#631d37', 'M120 -131L158 -173V112L120 85Z')
      shape(g, '#b52f45', 'M158 -173H196V112H158Z')
      shape(g, '#d4405233', 'M120 85L158 112H196L164 249L120 200Z')
      line(g, '#9ccfcf', 5, 'M119 85V-93Q101 -123 0 -123')
      g.restore()
    }
    g.restore()
  }
  g.restore()
  box(g, gradient(g, 460, 0, 727, 0, '#12202d', '#11263300'), 445, -10, 282, 520)
  // Два контура. Узлы распределены вдоль бирюзовой петли.
  const path = 'M742 93C938 -103 1061 265 816 442C705 526 461 325 579 163C615 114 690 134 742 93Z'
  const heart = 'M757 171C909 45 996 244 758 384C520 244 607 45 757 171Z'
  for (const [d, c] of [
    [heart, '#fe324e'],
    [path, ice],
  ]) {
    line(g, c + '23', 42, d)
    line(g, c + '4a', 25, d)
    line(g, c, 11, d)
    line(g, '#ffffff8c', 3, d)
  }
  // Длины отрезков считаются один раз при сборке атласа.
  const curve = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  curve.setAttribute('d', path)
  const step = curve.getTotalLength() / 31
  for (let i = 0; i < 31; i++) {
    const p = curve.getPointAtLength(step * i)
    oval(g, '#2fb6bd', p.x, p.y, 11)
    oval(g, '#efffff', p.x, p.y, 8)
  }
  const [online, bkl] = title.split('-')
  type(g, online, '#ebffff', 45, 191, 442, 134)
  type(g, bkl, ice, 47, 384, 423, 230, 0.025)
}
