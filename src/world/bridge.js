import * as T from 'three'
import { bridge } from './river.ts'
import { batches } from './batches.js'
import { random } from './surfaces.js'

// Следы опалубки, выщелачивание и мелкие поры. Масштаб в метрах,
// один материал для обеих стенок, ригелей и низа плиты.
function concrete(lampsPower) {
  const size = 256
  const pixels = new Uint8Array(size * size * 4)
  const r = random(1080)
  for (let u = 0; u < size; u++) {
    const streak = r() ** 5
    for (let v = 0; v < size; v++) {
      const seam = u % 128 === 0 || v % 64 === 0
      const hole = Math.hypot((u % 64) - 32, (v % 32) - 16) < 1.6
      const n = seam || hole ? 0.54 : 0.86 + 0.14 * r() - (0.1 * streak * (v % 64)) / 64
      const i = (u + v * size) * 4
      pixels.fill(n * 255, i, i + 3)
      pixels[i + 3] = 255
    }
  }
  const map = new T.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const mat = new T.MeshStandardMaterial({ map, roughness: 0.88 })
  mat.addEventListener('dispose', () => map.dispose())
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.lampsPower = lampsPower
    shader.vertexShader =
      'varying vec3 pier;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
      #include <uv_vertex>
      pier=(instanceMatrix*vec4(position,1.)).xyz;
      vMapUv=vec2(abs(normal.x)>.5?pier.z:pier.x,abs(normal.y)>.5?pier.z:pier.y)*.25;
    `,
      )
    shader.fragmentShader =
      'varying vec3 pier;uniform float lampsPower;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      float outer=max(${bridge.minX.toFixed(1)}-pier.x,pier.x-${bridge.maxX.toFixed(1)});
      float open=smoothstep(-5.,.5,outer);
      float y=pier.y-(${bridge.waterY.toFixed(1)});
      diffuseColor.rgb*=mix(.32,1.,open)*mix(.38,1.,smoothstep(.25,.68,y))*(.8+.20*smoothstep(.02,.25,y));
      if(lampsPower>0.) {
        vec2 toLamp=vec2(mod(pier.x+16.,6.)-3.,pier.y+2.25);
        float penumbra=exp(-dot(toLamp,toLamp)*.36)*smoothstep(5.,7.,abs(pier.z));
        totalEmissiveRadiance+=lampsPower*diffuseColor.rgb*(vec3(.21,.29,.45)+vec3(3.1,1.58,.65)*penumbra);
      }
    `,
      )
  }
  return mat
}

export function crossing(parent, m, lampsPower) {
  const { minX, maxX, span, y, channelWidth, waterY } = bridge
  const center = (minX + maxX) / 2,
    width = maxX - minX
  const end = span / 2,
    edge = channelWidth / 2
  const structure = new T.Group()
  structure.name = 'Пролёт МКАД'
  parent.add(structure)
  const stone = batches(structure, { ...m, solid: concrete(lampsPower) })
  const b = batches(structure, {
    ...m,
    solid: new T.MeshStandardMaterial({ roughness: 0.62, metalness: 0.22 }),
  })
  const { box } = stone
  // Плита и два торца насыпи. Между плитой и асфальтом нет второго верхнего полигона.
  box(center, y - 0.241, 0, width, 0.24, span, '#aba99c')
  for (const d of [-1, 1]) {
    const wall = (za, zb, lo, hi, color) =>
      box(center, (lo + hi) / 2, (d * (za + zb)) / 2, width, hi - lo, zb - za, color)
    wall(edge + 0.35, end, waterY - 0.7, -2.16, '#a9a698')
    wall(edge + 0.08, end, -2.2, -1.65, '#d0cdc1')
    wall(edge + 0.22, end, -2.34, -2.17, '#737770')
    wall(end - 0.48, end, -1.66, y - 0.35, '#736f64')
    wall(edge + 0.17, end, waterY - 0.6, waterY + 0.42, '#545949')
    wall(edge + 0.11, edge + 0.4, waterY + 0.35, waterY + 0.53, '#797769')
    for (let x = minX + 1.5; x < maxX; x += 3) {
      // Опорный столик, эластомер и стальная плита под каждой балкой.
      box(x, -1.585, d * 8.46, 1.04, 0.15, 1.15, '#928f81')
      b.box(x, -1.46, d * 8.46, 0.63, 0.12, 0.58, '#292e33')
      b.box(x, -1.394, d * 8.46, 0.81, 0.053, 0.73, '#697478')
      box(x, -4.47, d * (edge + 0.24), 0.74, 4.59, 0.42, '#bab7a8')
      box(x, -2.55, d * (edge + 0.3), 0.95, 0.49, 0.59, '#87877b')
    }
    for (let x = minX + 3; x < maxX; x += 6) {
      b.box(x, -2.32, d * (edge + 0.17), 0.82, 0.35, 0.21, '#2c3b43')
      b.lit(x, -2.36, d * (edge + 0.051), 0.65, 0.115, 0.045, '#dad8bb', [13, 7.8, 3.8])
      b.box(x, -3.62, d * (edge + 0.328), 0.14, 1.74, 0.092, '#35454b')
      for (let j = 0; j < 4; j++)
        b.lit(
          x,
          -3.04 - j * 0.38,
          d * (edge + 0.271),
          0.126,
          0.182,
          0.032,
          '#e3ab4f',
          [0.96, 0.48, 0.12],
        )
    }
  }
  for (let x = minX + 1.5; x < maxX; x += 3) {
    b.box(x, -0.81, 0, 0.21, 1, 18.86, '#365460')
    b.box(x, -0.445, 0, 0.74, 0.185, 18.87, '#283941')
    b.box(x, -1.302, 0, 0.71, 0.155, 18.88, '#456776')
    for (const z of [-8.45, 0, 8.45]) b.box(x, -0.86, z, 0.64, 0.8, 0.072, '#577980')
  }
  for (const z of [-7.36, 0, 7.36]) {
    b.box(center, -0.76, z, width - 3, 0.6, 0.126, '#314954')
    b.box(center, -1.06, z, width - 3, 0.079, 0.32, '#53696e')
  }
  for (const d of [-1, 1]) {
    const x = center + d * (width / 2 - 0.18)
    box(x, -0.235, 0, 0.32, 0.615, span, '#dddacc')
    b.box(x, -0.62, 0, 0.28, 0.18, span - 0.04, '#3b5860')
    // Фасадная балка с рёбрами и опознавательными огнями.
    const rib = x - d * 0.22
    b.box(rib, -0.84, 0, 0.21, 1.01, 18.94, '#306269')
    b.box(rib, -1.26, 0, 0.62, 0.126, 18.96, '#69a09b')
    for (let z = -9; z <= 9; z += 1.5) b.box(rib + d * 0.13, -0.94, z, 0.25, 0.58, 0.065, '#548989')
    for (const z of [-8.46, 8.46]) {
      box(rib, -1.56, z, 0.69, 0.22, 1.08, '#9b9788')
      b.box(rib, -1.38, z, 0.51, 0.155, 0.74, '#34393b')
    }
    for (const z of [-6.4, 6.4]) {
      b.box(x, -0.95, z, 0.31, 0.52, 0.45, '#273d42')
      b.lit(x + d * 0.155, -0.95, z, 0.034, 0.34, 0.27, '#f3d9a1', [14, 8, 2])
    }
  }
  stone.end()
  b.end()
}
