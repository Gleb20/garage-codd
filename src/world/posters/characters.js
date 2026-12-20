import { box, gradient, line, oval, paper, shape, type } from './print.js'

function flash(g, color, x, y, r) {
  g.save()
  g.translate(x, y)
  g.scale(r, r)
  shape(g, color, 'M0 -1Q.1 -.13 .94 0Q.18 .12 0 1Q-.18 .12 -.94 0Q-.1 -.13 0 -1')
  g.restore()
}

export function kids(g, title) {
  const ink = '#102065',
    yellow = '#ffdf40',
    red = '#f32743'
  paper(g, gradient(g, 300, 0, 480, 500, '#443acf', '#007ddf', '#7bf3ff'))
  for (let i = 0; i < 11; i++) {
    const x = i * 102 - 41,
      y = 330 + ((i * 29) % 80)
    box(g, '#50abee', x, y, 89, 204, 8)
    for (let k = 0; k < 6; k++)
      box(g, '#91ddff', x + 18 + (k % 2) * 34, y + 19 + Math.floor(k / 2) * 40, 20, 28, 4)
  }
  shape(g, red, 'M775 330Q624 344 386 512H719Z')
  shape(g, '#ac1951', 'M775 355Q663 402 578 512H704Z')
  const [city, transport, children] = title.split(' ')
  type(g, city, '#fff9e7', 44, 135, 541, 105)
  type(g, transport, '#fff9e7', 46, 237, 495, 116)
  g.save()
  g.translate(34, 309)
  g.rotate(-0.07)
  box(g, '#962965', 0, 10, 494, 164, 50)
  box(g, red, 0, 0, 494, 162, 50)
  type(g, children.toUpperCase(), yellow, 28, 123, 441, 124)
  g.restore()
  // Летящий трамвай с молнией на крыше, зеркалами и фарами-щёчками.
  g.save()
  g.translate(798, 280)
  g.rotate(0.14)
  line(g, ink, 17, 'M-24 -133L52 -215H152')
  shape(g, yellow, 'M-53 -224H12L-17 -189H24L-62 -124L-34 -173H-82Z')
  box(g, ink, -149, 57, 334, 138, 63)
  box(g, gradient(g, -72, -147, 61, 195, '#ffd53b', '#ff9031', '#e63b38'), -181, -151, 415, 320, 86)
  box(g, '#ffc035', -181, -149, 328, 322, 90)
  box(g, ink, -167, -128, 295, 250, 78)
  box(g, gradient(g, -30, -112, 11, 101, '#ebffff', '#fffefa', '#a5dfff'), -151, -113, 265, 215, 66)
  box(g, ink, 164, -114, 59, 208, 29)
  box(g, '#478adc', 178, -99, 35, 133, 16)
  for (const x of [-84, 40]) {
    oval(g, ink, x, -18, 32, 49)
    oval(g, '#3572cb', x, -2, 21, 24)
    oval(g, ink, x - 3, -12, 20, 23)
    oval(g, 'white', x - 11, -33, 12)
    oval(g, 'white', x + 9, -10, 5)
    oval(g, '#ff838b', x + (x < 0 ? -22 : 22), 41, 21, 12)
    oval(g, ink, x, 140, 32, 19)
    oval(g, '#fffad9', x, 138, 26, 13)
  }
  shape(g, ink, 'M-67 38 Q-29 54 18 35 C10 97 -53 98 -67 38')
  shape(g, '#ff556b', 'M-52 67 Q-34 46 2 62 Q-21 94 -52 67')
  g.lineCap = 'round'
  line(g, ink, 12, 'M-177 6Q-206 -8 -205 -47M-114 -79Q-95 -98 -72 -89M20 -84Q41 -97 69 -80')
  box(g, '#fc4940', -230, -104, 49, 86, 24)
  box(g, '#ff9280', -224, -93, 13, 39, 7)
  g.restore()
  for (const [x, y, r] of [
    [639, 73, 31],
    [568, 281, 36],
    [945, 127, 21],
    [521, 453, 21],
  ])
    flash(g, yellow, x, y, r)
}

export function stars(g, title) {
  const red = '#e50025',
    ink = '#201a32',
    skin = '#ffad9e',
    blue = '#4559cf',
    white = '#ffefea'
  paper(g, '#e1dbe2')
  shape(g, red, 'M405 520L655 18L807 196L976 6H1030V520H929V289L831 447L692 267L582 520Z')
  const cut = title.indexOf(' ')
  type(g, title.slice(0, cut), ink, 43, 199, 474, 147)
  type(g, title.slice(cut + 1), red, 44, 327, 437, 137)
  // Гостья в очках и микрофон интервьюера.
  shape(
    g,
    ink,
    'M691 307Q601 279 630 159C668 10 876 43 888 181Q894 236 954 257L919 269L1007 310L888 393Z',
  )
  shape(g, blue, 'M666 131Q718 58 820 98C922 144 832 262 1002 311Q844 305 807 254L908 355L677 283Z')
  shape(
    g,
    skin,
    'M665 138L795 160L783 243L815 314L734 381L683 328L716 276Q638 279 650 214L621 217L648 179Z',
  )
  shape(g, '#e84c56', 'M716 277L766 246L700 308Z')
  shape(g, ink, 'M640 139Q685 25 811 104L836 212L775 195L739 132L734 165L709 130Z')
  oval(g, skin, 789, 203, 20, 23)
  oval(g, white, 802, 232, 13)
  line(g, ink, 6, 'M703 184L790 178')
  for (const x of [641, 712]) {
    oval(g, ink, x, 181, 35, 34)
    line(g, white, 4, `M${x - 18} 180l15 -16M${x - 6} 183l13 -14`)
  }
  shape(g, red, 'M652 233Q668 227 700 226Q671 268 652 233')
  shape(g, white, 'M654 233L691 229Q670 244 654 233')
  shape(g, blue, 'M546 530L605 354L697 301L730 372L806 290L936 332L1030 472V530Z')
  shape(
    g,
    '#899cff',
    'M555 518L602 350L694 302L731 387L681 371L741 514M814 291L885 309L818 377L851 395L742 513Z',
  )
  line(g, ink, 4, 'M631 508L641 445M944 514L891 392M741 514L732 392')
  shape(g, '#e34b58', 'M352 514L457 411L531 453L490 516Z')
  shape(g, skin, 'M450 427L516 364Q539 352 554 377L576 408Q568 451 507 465Z')
  line(g, ink, 37, 'M443 526L570 335')
  line(g, white, 9, 'M478 479L557 363')
  oval(g, ink, 567, 324, 49)
  line(g, white, 5, 'M527 318L589 362')
  g.lineCap = 'round'
  for (let i = 0; i < 4; i++) line(g, skin, 17, `M${522 - i * 9} ${378 + i * 16}l39 22`)
  flash(g, white, 903, 213, 56)
  flash(g, red, 489, 62, 33)
  flash(g, white, 940, 132, 18)
  flash(g, red, 119, 427, 51)
}
