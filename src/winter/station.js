import * as T from 'three'
import { random } from '../world/surfaces.js'

// По верхней кромке атласа висит длинная световая нить.
// В двух других полосах поздравление и две пропорции окон.
export function ribbon() {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 512
  const g = c.getContext('2d')
  const r = random(801)
  g.fillStyle = '#283538'
  const frost = (x, y, w, h) => {
    g.save()
    g.translate(x, y)
    g.beginPath()
    g.rect(0, 0, w, h)
    g.clip()
    for (let i = 0; i < 4; i++) {
      const len = i % 2 ? h : w
      const thickness = i === 2 ? 39 : 19
      const fade = g.createLinearGradient(0, 0, 0, thickness * 2)
      fade.addColorStop(0, '#def4ffba')
      fade.addColorStop(1, '#cee5ff00')
      g.fillStyle = fade
      g.fillRect(0, 0, len, thickness * 2)
      g.strokeStyle = '#c6ebff87'
      g.beginPath()
      for (let j = 0; j < len; j++) {
        const d = thickness * (0.4 + r() ** 3)
        const shift = (r() - 0.5) * d
        g.moveTo(j, 0)
        g.lineTo(j + shift, d)
        for (let k = 1; k < 7; k++) {
          const side = k % 2 ? 1 : -1
          g.moveTo(j + (shift * k) / 7, (d * k) / 7)
          g.lineTo(j + (shift * k) / 7 + d * 0.21 * side, d * (k / 7 + 0.2))
        }
      }
      g.stroke()
      g.translate(len, 0)
      g.rotate(Math.PI / 2)
    }
    g.restore()
  }
  frost(4, 260, 149, 248)
  frost(164, 260, 427, 248)
  g.textAlign = 'center'
  g.font = 'bold 80px Arial'
  g.shadowColor = '#ea8e30'
  g.shadowBlur = 9
  g.fillStyle = '#fff0c1'
  g.fillText('С НОВЫМ ГОДОМ!', 512, 220)
  g.shadowBlur = 0
  g.strokeStyle = '#283538'
  g.lineWidth = 2
  g.beginPath()
  const wire = (x) => 18 + 40 * Math.sin((x * Math.PI) / 512) ** 2
  for (let x = 0; x <= 1024; x += 4) g.lineTo(x, wire(x))
  const bulbs = []
  for (let x = 8; x < 1024; x += 16) {
    const y = wire(x)
    const drop = r() * 18 + (x % 64 === 24 ? 40 : 8)
    g.moveTo(x, y)
    g.lineTo(x, y + drop)
    bulbs.push([x, y + drop])
  }
  g.stroke()
  const glow = g.createRadialGradient(0, 0, 2.35, 0, 0, 16)
  glow.addColorStop(0, '#fff5cd')
  glow.addColorStop(0.2, '#ffb634aa')
  glow.addColorStop(0.47, '#ffa23733')
  glow.addColorStop(1, '#ff942000')
  g.fillStyle = glow
  for (const [x, y] of bulbs) {
    g.save()
    g.translate(x, y)
    g.fillRect(-23, -23, 46, 46)
    g.restore()
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// Привязываем пробег света к торможению, без отдельного таймера и
// дополнительных кадров на стоянке. На любом фасаде ель у отметки +19 м.
export function welcome() {
  let started = false,
    done = false
  const centre = { value: -24 }
  function frame(sim, lamps, reduced) {
    if (done) return
    const { road } = sim
    const arriving =
      road.mode === 'enter' &&
      sim.mode === 'enter' &&
      road.station != null &&
      sim.current !== 'velo' &&
      sim.current !== 'kater'
    if (!started && arriving && road.remaining <= 7 && lamps >= 0.5) started = true
    if (!started) return
    if (!arriving || reduced || !lamps) {
      done = true
      centre.value = -24
    } else centre.value = Math.min(20, 50 - 10 * road.remaining)
  }
  return { centre, frame }
}

// Отделяем лёд на стекле от ламп выборкой по координате в атласе.
// Отражение штатных окон видно в середине панели.
export function windowDress(map, lamps, seconds, centre) {
  const mat = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
  mat.forceSinglePass = true
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.lamps = lamps
    shader.uniforms.seconds = seconds
    shader.uniforms.centre = centre
    // Координаты местные, без зеркального разворота в нечётном секторе.
    // Мост, велостанция и дальние станции остаются в штатном режиме.
    shader.vertexShader =
      'varying float stationZ;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        stationZ=position.x>12. && position.x<15. ? (abs(modelMatrix[3].z)<64. ? position.z : 40.) : 100.;
      `,
      )
    shader.fragmentShader =
      'uniform float lamps, seconds, centre; varying float stationZ;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      if(vMapUv.y>.5){
        if (vMapUv.y>.75 && stationZ<50.) {
          float wave=(1.-smoothstep(.4,5.6,abs(stationZ-centre)))*lamps;
          outgoingLight*=vec3(1.,.84,.52)*(.69+2.5*lamps)+vec3(19.,5.,.04)*wave;
          diffuseColor.a=min(1.,diffuseColor.a*(1.+wave*4.4));
        } else {
          float t=fract(vMapUv.x-.22*seconds);
          float wave=1.-smoothstep(.0,.13,abs(t-.5));
          outgoingLight*=vec3(1.,.84,.52)*(.69+(2.5+wave*1.35)*lamps);
        }
        if(vMapUv.y>.75) diffuseColor.a*=.54+.46*lamps;
      }
      else outgoingLight*=1.-.77*lamps;
      #include <opaque_fragment>
    `,
      )
  }
  return mat
}

export function lightsGeometry(side, cycle = false, bridge) {
  const positions = [],
    indices = [],
    uv = []
  const bulb = [0, 2, 1024, 121],
    pane = [4, 260, 149, 248],
    slit = [164, 260, 427, 248],
    sign = [0, 130, 1024, 120]
  function panel(x, y, z, w, h, [tx, ty, tw, th], across = false) {
    const first = positions.length / 3
    for (const dy of [-0.5, 0.5])
      for (const u of [-0.5, 0.5]) {
        positions.push(x + (across ? w * u : 0), y + dy * h, z + (across ? 0 : w * u))
        uv.push((tx + (0.5 + u) * tw) / 1024, 1 - (ty + (0.5 - dy) * th) / 512)
      }
    for (const i of [0, 1, 2, 1, 3, 2]) indices.push(first + i)
  }
  if (bridge) {
    // Держим гирлянду выше опознавательных огней моста.
    for (const x of [bridge.minX - 0.05, bridge.maxX + 0.05])
      for (const d of [-1, 1])
        panel(x, -0.34, d * bridge.span * 0.25, bridge.span * 0.5, 0.71, bulb)
  } else if (cycle) {
    for (const d of [-1, 1]) {
      panel(70.95, 5.72, d * 7, 14, 1.04, bulb)
      for (const y of d > 0 ? [1.65, 4.1] : [4.1]) {
        for (let i = -3; i <= 3; i++) panel(70.98, y, d * 9.38 + i * 1.16, 1.09, 1.64, pane)
      }
    }
    panel(72.92, 2.93, 0, 9.96, 0.79, bulb)
  } else {
    const office = side * 8.71
    panel(13.71, 7.51, office, 10.66, 0.53, bulb)
    panel(13.74, 5.88, office, 10.66, 0.66, bulb)
    panel(13.74, 3.23, office, 10.66, 0.6, bulb)
    panel(14.15, 6.38, side * -5.4, 17.4, 0.95, bulb)
    panel(14.32, 7.22, side * -5.4, 12.4, 1.41, sign)
    for (let i = 0; i < 2; i++) {
      const y = 1.84 + i * 2.99
      const n = i ? 8 : 5
      const middle = side * (i ? 8.71 : 10.42)
      for (let j = 0; j < n; j++)
        panel(13.89, y, middle + side * (j - (n - 1) / 2) * 1.16, 1.084, 1.71, pane)
      for (let j = 0; j < 6; j++) panel(16.2 + j * 1.24, y, 14.26 * side, 1.16, 1.7, pane, true)
    }
    for (let i = 0; i < 3; i++) {
      const z = side * (-11.16 + i * 5.76)
      panel(14.13, 4.65, z, 4.78, 0.53, bulb)
      for (let j = -2; j <= 2; j++) panel(14.19, 2.79, z + 0.875 * j, 0.78, 0.45, slit)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  return geometry
}
