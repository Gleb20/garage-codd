import { box, gradient, line, oval, paper, shape, type } from './print.js'

export function codd(g, title) {
  paper(g, gradient(g, 0, 50, 900, 450, '#163c39', '#327539', '#98db5f'))
  const ash = '#232638',
    lime = '#bcfb71'
  // Дуга магистрали под знаком ЦОДД.
  shape(g, ash, 'M-20 411Q572 444 698 278H899L489 532H-20Z')
  line(g, '#f1ffe3', 6, 'M-20 411Q572 444 698 278')
  g.setLineDash([66, 31])
  line(g, '#ddf5cf', 8, 'M-20 482Q498 475 685 323')
  line(g, '#ddf5cf', 10, 'M256 522Q526 472 687 365')
  g.setLineDash([])
  for (let i = 0; i < 3; i++) shape(g, lime, `M${39 + i * 69} 154l74 -96h48l-74 96Z`)
  const [site, brand] = title.split(' ')
  type(g, site, '#e8f4e3', 318, 154, 229, 111)
  type(g, brand, '#f1faea', 44, 334, 505, 187, 0.038)
  // Корпус светофора в сильном ракурсе. Горит нижний сигнал.
  g.save()
  g.translate(779, 283)
  g.rotate(0.25)
  box(g, ash, -43, 161, 96, 164)
  box(g, '#627078', -40, 180, 13, 142)
  box(g, '#475865', -163, -590, 352, 808, 64)
  box(g, '#d7e4dc', -174, -594, 333, 803, 53)
  box(g, '#12182a', -162, -584, 310, 780, 42)
  for (const [y, on] of [
    [-261, false],
    [26, true],
  ]) {
    g.save()
    g.translate(-4, y)
    oval(g, '#050918', 0, 0, 136)
    oval(g, on ? '#128254' : '#423742', 0, 0, 120)
    oval(g, on ? gradient(g, 0, -94, 0, 100, '#00cb69', '#84ff70') : '#695141', 0, 0, 108)
    if (on) {
      g.save()
      g.clip(new Path2D('M101 0A101 101 0 1 1 -101 0A101 101 0 1 1 101 0'))
      for (let y = -8; y < 9; y++)
        for (let x = -8; x < 9; x++) oval(g, '#d6ff96', x * 14 + (y % 2) * 7, y * 14, 4)
      g.restore()
    } else {
      for (let i = 0; i < 5; i++) oval(g, i % 2 ? '#473c37' : '#593f30', 0, 0, 96 - i * 9)
    }
    shape(
      g,
      gradient(g, -137, 0, 172, 0, '#1c2633', '#44515f', '#121729', '#0b0e1b'),
      'M-137 4V-74C-123 -221 120 -217 146 -77L135 21C130 -160 -127 -159 -137 4Z',
    )
    line(g, '#9bafae', 5, 'M-138 5C-121 -163 115 -167 135 20')
    g.restore()
  }
  g.restore()
}

export function cycle(g, title) {
  const ink = '#242922',
    yellow = '#d6e400',
    paperWhite = '#ffffe1'
  paper(g, yellow)
  const bend = 'M-50 510Q1015 448 807 256C618 102 571 49 995 -55'
  line(g, '#a5bf00', 219, bend)
  line(g, '#f1f5a6', 166, bend)
  g.setLineDash([39, 22])
  line(g, '#fffef1', 8, bend)
  g.setLineDash([])
  for (const [x, y] of [
    [290, 475],
    [615, 83],
  ]) {
    oval(g, paperWhite, x, y, 27)
    oval(g, ink, x, y, 17)
    oval(g, yellow, x, y, 9)
  }
  const [green, ring] = title.split(' ')
  type(g, green, ink, 40, 198, 488, 127)
  type(g, ring, ink, 42, 331, 428, 153)
  // Велосипедист наклонён вперёд, заднее колесо входит в изгиб маршрута.
  g.save()
  g.translate(727, 347)
  g.rotate(-0.16)
  for (const x of [-111, 151]) {
    oval(g, ink, x, 0, 115)
    oval(g, paperWhite, x, 0, 101)
    oval(g, yellow, x, 0, 93)
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * i) / 6
      line(g, '#acbf00', 2, `M${x} 0l${93 * Math.cos(angle)} ${93 * Math.sin(angle)}`)
    }
    oval(g, ink, x, 0, 12)
  }
  g.lineJoin = g.lineCap = 'round'
  line(g, ink, 11, 'M-30 -140L-111 0H7L102 -101H-19L7 0M151 0L91 -139H129L142 -126')
  line(g, ink, 17, 'M-66 -142H-9')
  oval(g, ink, 7, 0, 24)
  line(g, ink, 9, 'M-24 26L37 -25')
  line(g, '#697c24', 36, 'M-39 -173L-65 -94L-39 18')
  line(g, ink, 24, 'M-53 20H-4')
  line(g, ink, 47, 'M-32 -170L56 -129L20 -37')
  line(g, paperWhite, 28, 'M21 -44L58 -32')
  shape(g, ink, 'M-74 -173Q-62 -228 34 -270L69 -202L-18 -143Z')
  line(g, ink, 26, 'M43 -244L81 -250')
  shape(g, '#008465', 'M-70 -188Q-37 -257 45 -273L68 -204L-28 -159Z')
  shape(g, paperWhite, 'M-55 -213Q-21 -258 33 -270L54 -243Q-4 -224 -38 -195Z')
  line(g, ink, 29, 'M36 -224L62 -163L135 -137')
  line(g, '#008465', 45, 'M29 -244L46 -202')
  line(g, paperWhite, 10, 'M30 -195L60 -209')
  shape(g, ink, 'M54 -270L122 -270L136 -224L123 -223Q117 -182 69 -208L54 -225Z')
  shape(g, ink, 'M42 -262Q86 -334 144 -253L81 -259L59 -225Z')
  line(g, paperWhite, 7, 'M81 -283L87 -277M100 -280L105 -274M90 -242H129')
  g.restore()
}
