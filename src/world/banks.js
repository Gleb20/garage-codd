import * as T from 'three'
import { pier } from './pier.js'
import { bankLimit, bankWidth, bridge, berth } from './river.ts'
import { bankside } from './bankside.js'
import { random } from './surfaces.js'
import { waterMaterial } from './water.js'
import { ground } from './ring.ts'

const { minX, maxX, waterY, span } = bridge
const smooth = T.MathUtils.smoothstep

// Один ряд поперёк откоса, от подводной подошвы до газона.
// Первая и последняя вершины заходят ниже смежных поверхностей.
function profile(x, d) {
  const edge = bankWidth(x, d)
  const dist = Math.max(minX - x, x - maxX)
  const k = smooth(dist, 0, 18)
  const noise = d * Math.sin(x * 2.7) * 0.09 + Math.sin(x * 0.72) * 0.17
  const crest = T.MathUtils.lerp(span / 2, edge + 0.8 * (bankLimit - edge), k)
  const rise = Math.sin(x * 0.26 + d) * 0.47 + noise
  const row = [
    [edge - 0.12, waterY - 0.45, '#454132'],
    [edge, waterY, '#484638'],
    [edge + 0.38, waterY + 0.26 + k * 0.11 * noise, '#978566'],
    [edge + 0.74, waterY + 0.49 + k * noise, '#a5a061'],
    [edge + 0.44 * (crest - edge), -4.55 + k * (noise + rise), '#798742'],
    [edge + 0.69 * (crest - edge), -2.27 + k * rise, '#606f37'],
    [crest, bridge.y + k * (0.65 + rise), '#839249'],
    [bankLimit, bridge.y, '#758142'],
    [bankLimit, ground.y - 0.01, '#566538'],
  ]
  if (d > 0) {
    // Посадочное место для трёх маршей, заподлицо с газоном наверху.
    const blend = 1 - smooth(Math.abs(x - berth.x), 2, 5)
    for (let i = 3; i <= 6; i++)
      row[i][1] = T.MathUtils.lerp(row[i][1], waterY + [0.45, 2.38, 3.98, 5.74][i - 3], blend)
  }
  return row
}

function surface(parent, name, mat) {
  const vertices = [],
    colors = [],
    coords = [],
    indices = []
  const color = new T.Color()
  function row(x, points, d, first) {
    for (const [j, [z, y, tint, gain = 1]] of points.entries()) {
      const i = vertices.length / 3,
        a = i - points.length
      vertices.push(x, y, d * z)
      if (tint) {
        coords.push(x / 105, (z + y) / 52)
        colors.push(...color.set(tint).multiplyScalar(gain).toArray())
      } else coords.push(bankWidth(x, -1), bankWidth(x, 1))
      if (!first && j)
        indices.push(...(d > 0 ? [a - 1, a, i, a - 1, i, i - 1] : [a - 1, i, a, a - 1, i - 1, i]))
    }
  }
  function finish() {
    const geo = new T.BufferGeometry()
    geo.setIndex(indices)
    for (const [attr, array, n] of [
      ['position', vertices, 3],
      ['color', colors, 3],
      ['uv', coords, 2],
    ])
      if (array.length) geo.setAttribute(attr, new T.Float32BufferAttribute(array, n))
    if (colors.length) geo.computeVertexNormals()
    const mesh = new T.Mesh(geo, mat)
    mesh.name = name
    parent.add(mesh)
    return mesh
  }
  return { row, finish }
}

// Один канал мелкого зерна для травы, песка и влажной кромки.
// Крупные пятна читаются из следующих уровней той же пирамиды.
function grain() {
  const size = 256
  const r = random(907)
  const map = new T.DataTexture(
    Uint8Array.from({ length: size * size }, () => 255 * r()),
    size,
    size,
    T.RedFormat,
  )
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

// Маска плиты покрывает и верхние кромки берега. Вне плиты
// оставляем только рассеянную тень у основания рощ.
export function banks(parent, diff, m, { shadowFade, lampsPower }, maps) {
  bankside(parent, m, profile)
  const shade = { value: null }
  const grass = new T.MeshStandardMaterial({ map: diff, vertexColors: true, roughness: 1 })
  const soil = grain()
  grass.addEventListener('dispose', () => soil.dispose())
  grass.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { shade, shadowFade, soil: { value: soil } })
    shader.vertexShader =
      'varying vec3 bank;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
      #include <uv_vertex>
      bank=position;
    `,
      )
    shader.fragmentShader =
      'varying vec3 bank;uniform sampler2D shade,soil;uniform float shadowFade;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec2 p=vMapUv;
      float moss=texture2D(soil,p*.025).r;
      float fleck=texture2D(soil,p*.28).r;
      float grit=texture2D(soil,p*1.6).r;
      diffuseColor.rgb*=(.09+.06*moss+.085*fleck+.13*grit)*mix(vec3(.84,.9,.76),vec3(1.13,1.05,.94),moss);
      vec2 uv=(bank.xz+vec2(130.,108.))/216.;
      float fade=smoothstep(0.,.04,min(uv.x,1.-uv.x));
      float ao=texture2D(shade,uv).r;
      vec2 st=vec2(uv.x,1.-uv.y)*vec2(27.,14.);
      vec3 lawn=vec3(.113,.148,.053)*(.50+2.6*texture2D(map,st).g+texture2D(map,st*.14).g*1.65);
      diffuseColor.rgb=mix(diffuseColor.rgb,lawn,fade*smoothstep(27.,30.,abs(bank.z)));
      diffuseColor.rgb*=mix(1.,ao,fade*(1.-.88*shadowFade));
    `,
      )
  }
  const terrain = surface(parent, 'Откосы', grass)
  const water = surface(parent, 'Река', waterMaterial(maps))
  const r = ground.size / 2
  // Координаты обоих берегов в каждой вершине для отражений и полосы пены.
  for (const d of [-1, 1]) {
    for (let x = -r; x <= r; x += x < -160 || x >= 160 ? 8 : 1) {
      const w = bankWidth(x, d)
      water.row(
        x,
        [0, w * 0.72, w - 0.35, w + 0.54].map((z) => [z, waterY]),
        d,
        x === -r,
      )
      if (x > minX && x < maxX) continue
      const points = profile(x, d)
      for (const [i, p] of points.entries()) {
        const shade = 0.5 + 0.5 * smooth(Math.max(minX - x, x - maxX), 0, 6)
        p.push((i < 4 ? 3.5 : 4.6) * shade * (1 + 0.11 * Math.sin(x * 2.24 + i)))
      }
      terrain.row(x, points, d, x === -r || x === maxX)
    }
  }
  terrain.finish()
  pier(parent, lampsPower, shadowFade)
  return { shade, uniforms: water.finish().material.uniforms }
}
