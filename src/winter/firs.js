import * as T from 'three'
import { random } from '../world/surfaces.js'

// Сезонный атлас. На каждом ярусе тёмная внутренняя хвоя, пучки
// лап и неровная кромка снега, через которую видны нижние ветви.
function fir(g, seed, decorated) {
  const r = random(seed)
  g.fillStyle = '#504530'
  g.fillRect(188, 63, 8, 326)
  g.fillStyle = '#173b34'
  g.beginPath()
  g.moveTo(192, 2)
  g.lineTo(208, 93)
  g.lineTo(176, 93)
  g.fill()
  const width = 126 + r() * 45
  const tiers = 14 + Math.floor(6 * r())
  for (let i = tiers; i >= 0; i--) {
    const f = (i / tiers) ** 1.11
    const radius = 7 + width * Math.pow(f, 0.81)
    const centre = 192 + f * 6 * Math.sin(f * 13 + 2 * seed)
    for (let j = 0; j < 8; j++) {
      const side = j % 2 ? 1 : -1
      const x = side * radius * (0.75 + 0.25 * r()) * (1 - Math.floor(j / 2) * 0.24)
      const y = 10 + f * 282 + f * r() * 19
      const dy = (10 + 34 * f) * (0.6 + r() * 0.37) * (1 + j * 0.088)
      const limbs = new Path2D()
      const dust = new Path2D()
      const fineness = 1.1 + f * 2.9
      const length = 8 + Math.abs(x) * 0.24
      limbs.moveTo(centre, y)
      limbs.lineTo(centre + x, y + dy)
      for (let k = 0; k <= length; k++) {
        const s = k / length
        const rise = dy * s * (1.8 - 0.8 * s)
        const branchX = centre + x * s
        const branchY = y + rise
        const snow = r() > 0.27 && i > 0
        for (let l = 0; l < 5; l++) {
          const q = branchX + side * fineness * (0.4 + 4 * r())
          const top = branchY + fineness * (l - 2.7 + 1.4 * r())
          limbs.moveTo(branchX, branchY)
          limbs.lineTo(q, top + fineness * 1.6)
          if (snow && l < 3) {
            dust.moveTo(branchX, branchY - fineness)
            dust.lineTo(q, top)
          }
        }
      }
      g.strokeStyle = r() > 0.6 ? '#173339' : '#09292b'
      g.lineWidth = fineness * 1.35
      g.stroke(limbs)
      g.strokeStyle = r() < 0.5 ? '#407063' : '#22504b'
      g.lineWidth = fineness * 0.54
      g.stroke(limbs)
      g.strokeStyle = r() < 0.53 ? '#659192' : '#95b3bf'
      g.lineWidth = fineness
      g.stroke(dust)
      if (r() > 0.3) {
        g.strokeStyle = r() > 0.37 ? '#b9d1da' : '#f1f8ff'
        g.lineWidth = fineness * 0.53
        g.stroke(dust)
      }
    }
  }
  if (!decorated) return
  // Отблески только на занятой ветками поверхности.
  g.globalCompositeOperation = 'source-atop'
  for (let row = 1; row <= 6; row++) {
    const w = 17 + row * 19
    const n = row * 5 + 2
    for (let i = 0; i < n; i++) {
      const u = (2 * i) / (n - 1) - 1
      const x = 192 + w * u
      const y = row * 46 + 35 * (1 - u * u) + 9 * u
      const bulb = i % 5
      g.beginPath()
      g.arc(x, y, bulb ? 2.95 : 6, 0, Math.PI * 2)
      g.fillStyle = bulb ? '#ffe9a2' : r() > 0.5 ? '#ffac30' : '#f11d3b'
      g.fill()
    }
  }
}

function atlas() {
  const c = document.createElement('canvas')
  const g = c.getContext('2d')
  c.width = c.height = 768
  g.lineCap = 'round'
  for (let i = 0; i < 4; i++) {
    g.save()
    g.translate((i % 2) * 384, i < 2 ? 384 : 0)
    g.beginPath()
    g.rect(0, 0, 384, 384)
    g.clip()
    fir(g, 392 + i * 31, i === 3)
    g.restore()
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return map
}

// Положение корней в системе родительской плиты одинаково для
// пересекающихся крон одной ели. При переносе сектора выбор не меняется.
export function firs(world, trees) {
  const mat = trees[0].clone()
  mat.map = atlas()
  // Оттенком всей растительности продолжает управлять route.illuminate.
  mat.color = trees[0].color
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <uv_vertex>',
        `
        #include <uv_vertex>
        vec2 roots=instanceMatrix[3].xz;
        float id=fract(dot(roots,vec2(.89713,.34871)));
        // Нарядная ель в клумбе у диспетчерской и ещё около 5% по маршруту.
        float tile=id>.95 || distance(roots, vec2(9.68,19.15))<.01 ? 3. : floor(id*3.13);
        vMapUv=.5*(vMapUv+vec2(mod(tile,2.),floor(.5*tile)));
      `,
      )
      .replace(
        '#include <color_vertex>',
        `
        #include <color_vertex>
        vColor.rgb=mix(vec3(1.),vColor.rgb,.22);
      `,
      )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
        #include <opaque_fragment>
        float lamp=smoothstep(.15,.55,sampledDiffuseColor.r-sampledDiffuseColor.b);
        gl_FragColor.rgb+=lamp*sampledDiffuseColor.rgb*2.7;
      `,
    )
  }
  const backups = new Map()
  world.traverse((node) => {
    if (!node.isInstancedMesh || !trees.includes(node.material)) return
    backups.set(node, node.material)
    node.material = mat
  })
  return () => {
    for (const [node, original] of backups) node.material = original
    mat.map.dispose()
    mat.dispose()
  }
}
