import * as T from 'three'

export const random = (seed) => () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
function canvas(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  map.wrapS = map.wrapT = T.RepeatWrapping
  return map
}
function fade(ctx, x, y, w, h, top, bottom) {
  const g = ctx.createLinearGradient(x, y, x, y + h)
  g.addColorStop(0, top)
  g.addColorStop(1, bottom)
  ctx.fillStyle = g
  ctx.fillRect(x, y, w, h)
}

export function facade(type, night = false) {
  const r = random(type * 954 + 1)
  const sizePx = night ? 512 : 1024
  return canvas(sizePx, sizePx, (ctx, w, h) => {
    if (night) ctx.scale(0.5, 0.5)
    const paints = ['#c2b9a7', '#bbc4c9', '#ad998b', '#7a8188']
    const balconies = ['#907866', '#697788', '#8f5543', '#545c62']
    const size = 128
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        const x = i * size,
          y = j * size,
          balcony = i % 4 === 0 || type === 3
        ctx.fillStyle = night
          ? balcony
            ? '#192131'
            : '#253044'
          : balcony
            ? balconies[type]
            : paints[type]
        ctx.fillRect(x, y, size, size)
        ctx.fillStyle = 'rgba(0,0,0,' + r() * 0.085 + ')'
        ctx.fillRect(x, y, size, size)
        ctx.fillStyle = '#1817195c'
        ctx.fillRect(x, y, 1, 128)
        ctx.fillRect(x, y, 128, 2)
        const u = x + (balcony ? 5 : 21),
          v = y + (balcony ? 8 : 26),
          wide = balcony ? 118 : 87
        fade(ctx, u - 2, v + 58, wide + 5, 24, '#1c18168c', '#28262600')
        ctx.fillStyle = '#4e4b46'
        ctx.fillRect(u - 2, v - 2, wide + 4, 68)
        ctx.fillStyle = type === 3 ? '#293542' : '#d0cdc3'
        ctx.fillRect(u, v, wide, 64)
        const n = balcony ? 4 : 3,
          s = (wide - 3) / n
        if (night) {
          ctx.fillStyle = '#111927'
          ctx.fillRect(u - 2, v - 2, wide + 4, 68)
          const lit = r() < 0.39,
            warm = r() < 0.74
          for (let k = 0; k < n; k++) {
            const light = lit && r() < 0.87
            fade(
              ctx,
              u + 3 + k * s,
              v + 3,
              s - 3,
              58,
              light ? (warm ? '#ffda91' : '#c6def2') : '#26344f',
              light ? (warm ? '#ad6634' : '#56768a') : '#121927',
            )
            if (light && r() < 0.65) {
              ctx.fillStyle = '#26243290'
              ctx.fillRect(u + 3 + k * s, v + 3, s - 3, 9 + r() * 26)
            }
          }
          continue
        }
        const color = ['#344350', '#607783', '#273641', '#83919b', '#455768'][Math.floor(r() * 5)]
        for (let k = 0; k < n; k++) {
          const a = u + 3 + k * s
          fade(ctx, a, v + 3, s - 3, 58, color, '#233241')
          if (r() > 0.55) {
            const q = 10 + Math.floor(r() * 46)
            ctx.fillStyle = 'rgba(212,207,189,' + r() * 0.55 + ')'
            ctx.fillRect(a, v + 3, s - 3, q)
          }
          ctx.fillStyle = '#2427326b'
          ctx.fillRect(a, v + 3, s - 3, 7)
        }
        ctx.fillStyle = '#ede8db'
        ctx.fillRect(u - 2, v + 62, wide + 4, 3)
        if (!balcony && r() < 0.21) {
          ctx.fillStyle = '#392d2766'
          ctx.fillRect(u + 49, v + 75, 32, 28)
          ctx.fillStyle = '#d2d2c8'
          ctx.fillRect(u + 47, v + 72, 31, 24)
          ctx.fillStyle = '#595855'
          ctx.beginPath()
          ctx.arc(u + 58, v + 84, 9, 0, Math.PI * 2)
          ctx.fill()
        }
        if (balcony) fade(ctx, x, y, 128, 19, '#0006', '#0000')
      }
    if (night) return
    for (let i = 0; i < 18000; i++) {
      ctx.fillStyle = r() < 0.5 ? '#00000009' : '#ffffff09'
      ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 7)
    }
  })
}

export function sign(title, subtitle, color = '#09559b', exit = false) {
  return canvas(1024, 320, (ctx, w, h) => {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, w, h)
    ctx.beginPath()
    ctx.roundRect(10, 10, w - 20, h - 20, 20)
    ctx.lineWidth = 7
    ctx.strokeStyle = 'white'
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 117px Arial'
    ctx.fillText(title, 48, 150, 763)
    ctx.font = 'bold 71px Arial'
    ctx.fillText(subtitle, 52, 249, 754)
    ctx.translate(892, 159)
    if (exit) ctx.rotate(0.68)
    ctx.lineWidth = 23
    ctx.beginPath()
    ctx.moveTo(0, 91)
    ctx.lineTo(0, -95)
    ctx.moveTo(-54, -33)
    ctx.lineTo(0, -95)
    ctx.lineTo(54, -33)
    ctx.stroke()
  })
}
export function parking() {
  return canvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#0558ab'
    ctx.fillRect(8, 8, 240, 240)
    ctx.fillStyle = 'white'
    ctx.font = 'bold 212px Arial'
    ctx.fillText('P', 60, 202)
  })
}

// Branches and small sunlit leaf clusters are baked once. Crossed cutouts
// preserve a changing silhouette when passing a tree or orbiting the vehicle.
export function foliage(seed) {
  const r = random(seed)
  // Wide lime, upright poplar and a lighter, loose birch crown. Work in
  // canvas coordinates so each fork has its own reach and attachment.
  const kind = seed === 6 ? 0 : seed === 14 ? 1 : 2
  const crown = [
    [
      [187, 470, 107],
      [557, 453, 121],
      [136, 337, 109],
      [628, 350, 112],
      [254, 229, 136],
      [510, 229, 139],
      [381, 154, 124],
      [310, 503, 121],
      [463, 490, 124],
      [358, 291, 127],
      [260, 356, 118],
      [510, 362, 116],
      [405, 418, 132],
    ],
    [
      [274, 586, 91],
      [466, 554, 117],
      [252, 412, 109],
      [520, 399, 103],
      [298, 245, 95],
      [448, 215, 104],
      [375, 122, 89],
      [364, 606, 88],
      [345, 335, 108],
      [417, 427, 101],
      [350, 485, 102],
      [394, 248, 89],
    ],
    [
      [574, 508, 98],
      [175, 494, 99],
      [232, 347, 118],
      [612, 363, 96],
      [453, 186, 116],
      [324, 119, 96],
      [208, 212, 98],
      [507, 313, 107],
      [397, 286, 99],
      [328, 421, 101],
      [372, 532, 92],
      [485, 406, 105],
    ],
  ][kind]
  const bark = ['#54483a', '#48473c', '#b9ac92'][kind]
  const green = [
    [106, 135, 58],
    [89, 125, 69],
    [124, 147, 67],
  ][kind]
  const tones = Array.from(
    { length: 96 },
    (_, i) => 'rgb(' + green.map((v) => Math.round(13 + v * (0.13 + i * 0.014))).join(',') + ')',
  )
  return canvas(768, 896, (ctx, w, h) => {
    const tau = Math.PI * 2
    const trunk = (y) =>
      w / 2 + Math.sin((h - y) * 0.008) * (0.011 * (h - y)) + [0.02, -0.01, -0.062][kind] * (h - y)
    // Tapered, asymmetric boughs. Secondary forks meet the leaf sprays
    // above their centres, leaving the gaps below each branch irregular.
    function bough(x, y, u, v, s, t, c) {
      const bend = (r() - 0.5) * Math.min(42, Math.abs(y - v) * 0.4)
      const mid = (x + u) / 2 + bend,
        lift = y + 0.24 * (v - y)
      ctx.fillStyle = c
      ctx.beginPath()
      ctx.moveTo(x - s, y)
      ctx.quadraticCurveTo(mid - s * 0.76, lift, u - t, v)
      ctx.lineTo(u + t, v)
      ctx.quadraticCurveTo(mid + s * 0.76, lift, x + s, y)
      ctx.fill()
    }
    for (let y = h; y > 155; y -= 48) {
      const s = 1 + y * 0.012
      bough(trunk(y), y + 1, trunk(y - 48), y - 48, s, s - 0.5, bark)
      if (kind === 2)
        for (let i = 0; i < 5; i++) {
          const py = y - r() * 48
          ctx.fillStyle = '#504f48'
          ctx.fillRect(trunk(py) - s + r() * s, py, 2 + r() * s, 1 + r() * 4)
        }
    }
    const sprays = []
    for (const [x, y, size] of crown) {
      const fork = Math.min(693, y + 117 + r() * 84)
      const u = trunk(fork),
        bx = u + (x - u) * 0.58,
        by = y + size * 0.66
      bough(u, fork, bx, by, 4 + r() * 2, 2.4, bark)
      const count = kind === 2 ? 12 : 16
      for (let j = 0; j < count; j++) {
        const a = (tau * (j + r() * 0.7)) / count,
          rad = j % 3 === 0 ? r() * 0.39 : 0.42 + r() * 0.29
        const dx = Math.cos(a) * rad * size,
          dy = Math.sin(a) * rad * size
        const s = (0.26 + 0.21 * r()) * size
        bough(bx, by, x + dx, y + dy, 1.9, 0.75, '#494438')
        sprays.push([x + dx, y + dy, s, 44 + 24 * r() - y * 0.033 - (16 * dy) / size])
      }
    }
    // Fit the whole branch system inside a transparent border, including
    // the outermost leaf tips. The bottom of the trunk stays on the soil.
    for (const [x, y, s, light] of sprays) {
      const spread = Math.min(s, x - 24, w - x - 24, y - 24)
      for (let j = 0; j < 100; j++) {
        const a = r() * tau,
          rad = Math.sqrt(r()) * spread,
          dy = Math.sin(a) * rad
        const l = Math.round(light + 26 * (r() - 0.5) - (16 * dy) / spread)
        ctx.fillStyle = tones[Math.max(0, Math.min(95, l))]
        ctx.beginPath()
        ctx.ellipse(x + Math.cos(a) * rad, y + dy, 3 + r() * 7, 2 + r() * 5, a + r(), 0, tau)
        ctx.fill()
      }
    }
  })
}

export function pavement() {
  return canvas(1024, 512, (ctx, w, h) => {
    const r = random(52)
    ctx.fillStyle = '#a39e96'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 64)
      for (let x = 0; x < w; x += 128) {
        ctx.fillStyle = 'rgba(20,18,14,' + r() * 0.12 + ')'
        ctx.fillRect(x, y, 128, 64)
        ctx.strokeStyle = '#898681'
        ctx.lineWidth = 3
        ctx.strokeRect(x, y, 128, 64)
        ctx.fillStyle = '#bab7b1'
        ctx.fillRect(x, y + 2, 128, 2)
      }
  })
}
