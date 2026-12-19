import * as T from 'three'
import { bankLimit, bankWidth, bridge } from './river.ts'
import { bankside } from './bankside.js'
import { random } from './surfaces.js'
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
  return [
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
      coords.push(x / 105, (z + y) / 52)
      colors.push(...color.set(tint).multiplyScalar(gain).toArray())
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
      geo.setAttribute(attr, new T.Float32BufferAttribute(array, n))
    geo.computeVertexNormals()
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
export function banks(parent, diff, m, night) {
  bankside(parent, m, profile)
  const shade = { value: null }
  const grass = new T.MeshStandardMaterial({ map: diff, vertexColors: true, roughness: 1 })
  const soil = grain()
  grass.addEventListener('dispose', () => soil.dispose())
  grass.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { shade, night, soil: { value: soil } })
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
      'varying vec3 bank;uniform sampler2D shade,soil;uniform bool night;\n' +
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
      diffuseColor.rgb*=mix(1.,ao,fade*(night?.12:1.));
    `,
      )
  }
  const terrain = surface(parent, 'Откосы', grass)
  const water = surface(parent, 'Река', new T.MeshLambertMaterial({ vertexColors: true }))
  const r = ground.size / 2
  // Вершины обеих половин воды совпадают на оси. Тень пролёта и
  // затемнение от берега заданы цветом вершин без прохода отражений.
  for (const d of [-1, 1]) {
    for (let x = -r; x <= r; x += x < -160 || x >= 160 ? 8 : 1) {
      const w = bankWidth(x, d)
      const shadow = smooth(Math.max(minX - x - 5, x - maxX + 5), -1.6, 1.8)
      const g = 0.22 + 0.78 * shadow
      water.row(
        x,
        [
          [0, waterY, '#4b7076', g],
          [w * 0.72, waterY, '#406364', g],
          [w - 0.35, waterY, '#2d5850', g],
          [w + 0.54, waterY, '#273b32', g],
        ],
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
  water.finish()
  return shade
}
