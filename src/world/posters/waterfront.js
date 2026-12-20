import { box, gradient, line, oval, paper, shape, type } from './print.js'

export function electric(g, title) {
  paper(g, gradient(g, 0, 85, 0, 410, '#070917', '#102552', '#476eca', '#121a3b'))
  type(g, title.toUpperCase(), '#e8f4ff', 40, 135, 920, 126)
  // Панорамное остекление и световой пояс круглого павильона.
  box(g, '#0e2249', 726, 215, 320, 113)
  for (let i = 0; i < 14; i++) {
    const x = 884 - 161 * Math.cos(i * 0.21)
    box(g, i % 4 === 2 ? '#9bddff' : '#5486c1', x, 226, 5, 92)
  }
  oval(g, '#84cbff', 889, 237, 196, 23)
  oval(g, '#172854', 889, 235, 196, 20)
  box(g, '#203c76', 693, 204, 400, 29)
  oval(g, '#c7e4ff', 889, 204, 196, 25)
  oval(g, '#385899', 889, 204, 161, 19)
  oval(g, '#9cc8ff', 889, 214, 119, 9)
  line(g, '#e1fbff', 6, 'M694 213 Q774 250 1020 230 M724 315H1020')
  box(g, gradient(g, 0, 323, 0, 505, '#406bcc', '#111b48', '#070b20'), -20, 323, 1040, 202)
  for (let i = 0; i < 50; i++) {
    const x = ((i * 371) % 1080) - 125,
      y = 327 + ((i * 37) % 175)
    shape(
      g,
      ['#577de5', '#283fa3', '#8fc7ff', '#132763'][i % 4],
      `M${x} ${y}l${44 + i * 3} -5 -42 6 -29 2Z`,
    )
  }
  // Нос судна в три четверти. Кромки крыши и борта сходятся к корме слева.
  shape(g, '#0c1128', 'M-30 279L561 178L818 216L865 325L778 396L-30 366')
  shape(
    g,
    gradient(g, 0, 230, 30, 385, '#244582', '#73adfa', '#12284d', '#0d1533'),
    'M-20 293L492 216L542 350L-20 349',
  )
  for (let i = 0; i < 10; i++) {
    const x = 485 - i * 55,
      y = 212 + i * 8
    shape(g, '#1c3360', `M${x} 353v-40q0 -9 12 -9h15v48`)
    line(g, '#0a142d', 7, `M${x} ${y}l16 ${356 - y}`)
    line(g, '#b5e5ff', 3, `M${x - 12} ${y + 9}l-29 5`)
  }
  shape(g, '#a2d7ff40', 'M230 256L325 242L241 349H163ZM380 231L435 223L375 350H302Z')
  shape(
    g,
    gradient(g, 600, 218, 631, 352, '#6194ed', '#192953', '#080f21'),
    'M518 215L789 237L831 316L610 342Q587 344 580 330Z',
  )
  shape(g, '#badfff4d', 'M630 230L727 237L627 337L599 338L582 312Z')
  line(g, '#090d21', 6, 'M716 328L680 230M605 329L653 287M742 319L784 289')
  shape(
    g,
    gradient(g, 0, 189, 0, 281, '#f1ffff', '#839edc', '#d6eeff'),
    'M-25 279L473 177Q524 165 581 170L777 195Q810 198 825 221L864 309L838 315L795 249Q790 238 773 237L513 215L-25 298Z',
  )
  shape(g, '#f3ffff', 'M-12 277L489 175Q533 166 601 174L781 198L507 192Z')
  shape(
    g,
    gradient(g, 0, 331, 0, 402, '#f1faff', '#a7c7ff', '#3c60a4'),
    'M-30 345L541 349Q569 349 579 371L597 410L-30 366Z',
  )
  shape(
    g,
    gradient(g, 594, 333, 852, 372, '#b1daff', '#416bbb', '#244179'),
    'M551 349L890 301Q887 329 842 376L596 410Z',
  )
  line(g, '#defaff', 6, 'M560 352L888 305')
  line(g, '#fff9da', 7, 'M613 365L678 355M813 334L855 327')
  shape(g, '#5882ef', 'M-20 390Q290 402 582 410L852 368Q730 417 594 429L-20 416')
  shape(g, '#c7eaff', 'M-20 370L465 401L202 395L558 426L753 396L612 428Q501 447 355 423L-20 389')
  shape(g, '#6badff', 'M-20 414L499 451L347 449L416 461L-20 437M429 484L837 405L749 433Z')
}

export function river(g, title) {
  paper(g, gradient(g, 0, 92, 0, 367, '#101941', '#483777', '#ba618d', '#ffb18d'))
  type(g, title, '#f4f0ff', 39, 123, 921, 121)
  oval(g, '#ffd3a4', 752, 290, 104)
  // Высотка и арочный пролёт над рекой.
  for (let i = 0; i < 29; i++) box(g, '#804b83', i * 38 - 22, 266 + ((i * 23) % 32), 37, 77)
  const navy = '#131943',
    gold = '#ffd8ac'
  shape(
    g,
    navy,
    'M587 332V273H621V241H634V214H649V184H661L668 162L675 184H687V214H701V241H714V273H747V334Z',
  )
  for (let i = -5; i <= 5; i++) {
    const h = 195 + Math.abs(i) * 21
    box(g, i % 2 ? gold : '#995b91', 666 + i * 13, h, 4, 319 - h)
  }
  shape(g, navy, 'M-20 317H1020V354H-20Z')
  box(g, gradient(g, 0, 346, 0, 494, '#9f5296', '#303170', '#0d1841'), -20, 346, 1040, 180)
  for (let i = 0; i < 14; i++) {
    const w = 157 - i * 6
    box(
      g,
      i % 3 ? '#e9849555' : '#ffa58566',
      746 - w / 2 + 21 * Math.sin(i * 37),
      349 + i * 9,
      w,
      4,
      2,
    )
  }
  line(g, navy, 14, 'M107 340Q324 105 552 340')
  for (let x = 149; x < 539; x += 24)
    line(g, navy, 4, `M${x} 321V${224 + 0.00235 * (x - 327) ** 2}`)
  for (let i = 0; i < 14; i++) {
    const x = i * 78
    line(g, navy, 3, `M${x} 317v-27h12`)
    oval(g, gold, x + 12, 291, 5, 3)
  }
  line(g, gold, 5, 'M-20 317H1020')
  for (let i = 0; i < 4; i++)
    shape(g, navy, `M${i * 320 - 120} 351q160 -52 320 0v34q-160 -90 -320 0Z`)
  // Аудиодорожка вписана в линию набережной.
  const wave = gradient(g, 0, 0, 1000, 0, '#7fdfff', '#edbfff', '#ffeff6', '#91dcff')
  for (let i = 0; i < 81; i++) {
    const amp = 43 + 22 * Math.sin(i * 0.22)
    const h = 9 + amp * (1 + Math.cos(i * 0.53)) * Math.abs(Math.sin(i * 1.1))
    box(g, wave, 17 + i * 12, 421 - h / 2, 8, h, 4)
  }
}
