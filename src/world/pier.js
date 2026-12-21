import * as T from 'three'
import { bridge, berth } from './river.ts'
import { random } from './surfaces.js'

// Геометрия в метрах от воды. Одна статическая сетка на весь причал.
// Признак отделки в четвёртом канале отделён от цвета металла и древесины.
function finish(lampsPower, shadowFade) {
  const size = 256,
    r = random(1919)
  const grain = new T.DataTexture(
    Uint8Array.from({ length: size * size }, () => 255 * r()),
    size,
    size,
    T.RedFormat,
  )
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.generateMipmaps = true
  grain.minFilter = T.LinearMipmapLinearFilter
  grain.magFilter = T.LinearFilter
  grain.needsUpdate = true
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 })
  mat.addEventListener('dispose', () => grain.dispose())
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { lampsPower, shadowFade, grain: { value: grain } })
    shader.vertexShader =
      'attribute float finish; varying float kind; varying vec3 dock;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      dock=position;
      kind=finish;
    `,
      )
    shader.fragmentShader =
      'varying float kind; varying vec3 dock; uniform float lampsPower, shadowFade; uniform sampler2D grain;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec3 p=dock-vec3(48.,0.,0.);
      vec2 uv=vec2(p.x,p.z+p.y*.63);
      float noise=texture2D(grain,uv*.32).r;
      float wear=texture2D(grain,uv*.026).r;
      if(kind>.5 && kind<2.5) {
        vec2 st=kind>1.5?uv.yx:uv;
        st.y+=.024*wear+.07*sin(st.x*1.65+st.y*27.);
        float fiber=texture2D(grain,st*vec2(.018,.58)).r;
        float ring=texture2D(grain,st*vec2(.004,.14)).r;
        diffuseColor.rgb*=.57+.26*noise+.34*fiber+.25*ring;
      } else diffuseColor.rgb*=.83+.18*noise+.14*wear;
      float side=abs(p.x);
      float lamp=length(vec2(side-6.65,p.z-12.65));
      float stepLight=length(vec2(side-1.12,p.z-24.8));
      float pool=exp(-lamp*lamp*.15)+.85*exp(-stepLight*stepLight*.16);
      float joint=length(vec2(mod(p.x+1.6,3.2)-1.6,p.z-10.91));
      float ao=smoothstep(.15,.55,min(min(joint,lamp),abs(p.z-12.91)+.1));
      diffuseColor.rgb*=mix(.48,1.,smoothstep(.0,.54,p.y+.065*wear))*(.63+.37*ao);
      if(kind>.5 && kind<2.5 && shadowFade<1.) {
        vec2 sun=vec2(-.746,.505);
        vec2 postUV=vec2(mod(p.x+1.6,3.2)-1.6,p.z-10.91);
        postUV.x+=postUV.x<-.11?.134:-.134;
        float cap=length(postUV-sun*clamp(dot(postUV,sun)/dot(sun,sun),0.,.31));
        float shadow=1.-smoothstep(.068,.11,cap);
        vec2 lightUV=vec2(p.x-sign(p.x)*6.65,p.z-12.65);
        shadow=max(shadow,1.-smoothstep(.052,.098,length(lightUV-sun*clamp(dot(lightUV,sun)/dot(sun,sun),0.,3.2))));
        float rail=abs(abs(p.x+.746)- (kind<1.5?1.01:8.01));
        shadow=max(shadow,smoothstep(11.9,12.,p.z)*(1.-smoothstep(.02,.07,rail)));
        diffuseColor.rgb*=1.-.52*shadow*(1.-shadowFade);
      }
      if(lampsPower>0.) {
        totalEmissiveRadiance+=lampsPower*diffuseColor.rgb*(vec3(.11,.16,.22)+vec3(1.48,.81,.32)*pool);
        if(kind>2.5)totalEmissiveRadiance+=lampsPower*vec3(8.,4.7,1.9);
      }
    `,
      )
  }
  return mat
}

export function pier(parent, lampsPower, shadowFade, lamps) {
  const vertices = [],
    normals = [],
    colors = [],
    kinds = [],
    indices = []
  const cube = new T.BoxGeometry(),
    tube = new T.CylinderGeometry(1, 1, 1, 12)
  const up = new T.Vector3(0, 1, 0),
    point = new T.Vector3(),
    tint = new T.Color()
  const q = new T.Quaternion(),
    matrix = new T.Matrix4(),
    normal = new T.Matrix3()
  function piece(geo, color, x, y, z, w, h, d, kind = 0, rotation) {
    const base = vertices.length / 3
    matrix.compose(point.set(x, y, z), rotation ?? q.identity(), new T.Vector3(w, h, d))
    normal.getNormalMatrix(matrix)
    tint.set(color)
    const a = geo.attributes
    for (let i = 0; i < a.position.count; i++) {
      point.fromBufferAttribute(a.position, i).applyMatrix4(matrix)
      vertices.push(point.x, point.y, point.z)
      point.fromBufferAttribute(a.normal, i).applyNormalMatrix(normal)
      normals.push(point.x, point.y, point.z)
      colors.push(tint.r, tint.g, tint.b)
      kinds.push(kind)
    }
    for (const i of geo.index.array) indices.push(i + base)
  }
  const box = (...args) => piece(cube, ...args)
  const post = (color, x, y, z, r, h, kind) => piece(tube, color, x, y, z, r, h, r, kind)
  function bar(color, a, b, r) {
    const direction = new T.Vector3().fromArray(b).sub(point.fromArray(a))
    const h = direction.length()
    point.lerp(new T.Vector3().fromArray(b), 0.5)
    piece(
      tube,
      color,
      point.x,
      point.y,
      point.z,
      r,
      h,
      r,
      0,
      q.setFromUnitVectors(up, direction.normalize()),
    )
  }
  const steel = 0x45535b,
    zinc = 0xadb6b5,
    dark = 0x253034,
    yellow = 0xf9b52e,
    rubber = 0x22262b
  const r = random(593),
    wood = () => new T.Color(0xc29d77).multiplyScalar(0.69 + r() * 0.39)
  const deck = berth.deck
  // Сваи, поперечины, продольный обвязочный швеллер, оцинкованный кант.
  for (let i = -2; i <= 2; i++) {
    const x = 48 + 3.9 * i
    for (const z of [10.86, 12.67]) {
      post(dark, x, -0.1, z, 0.16, 1.15)
      post(steel, x, 0.389, z, 0.19, 0.12)
    }
    box(steel, x, 0.47, 11.76, 0.21, 0.16, 2.52)
  }
  for (const z of [10.56, 11.76, 12.96]) {
    box(dark, 48, 0.56, z, 16.3, 0.27, 0.12)
    box(zinc, 48, 0.689, z, 16.38, 0.04, 0.16)
  }
  for (let i = 0; i < 96; i++) {
    const x = 39.84 + (i + 0.5) * 0.17
    box(wood(), x, deck - 0.046, 11.76, 0.164, 0.092, 2.6, 2)
    for (const z of [10.61, 12.89]) post(steel, x, deck, z, 0.012, 0.004)
  }
  // Вертикальные резиновые отбойники, щеки креплений и парные кнехты.
  for (let i = -5; i <= 5; i++) {
    const x = 48 + i * 1.6
    post(rubber, x, 0.324, 10.36, 0.126, 0.79)
    for (const h of [0.45, 0.61]) {
      box(steel, x, h, 10.462, 0.37, 0.11, 0.15)
      post(dark, x, h, 10.36, 0.132, 0.065)
      for (const s of [-1, 1])
        bar(zinc, [x + s * 0.155, h, 10.37], [x + s * 0.155, h, 10.41], 0.022)
    }
    post(yellow, x, 0.724, 10.36, 0.12, 0.021)
    if (i % 2 !== 0) continue
    box(steel, x, deck + 0.022, 10.91, 0.54, 0.044, 0.27)
    for (const s of [-1, 1]) {
      post(dark, x + s * 0.134, deck + 0.158, 10.91, 0.069, 0.25)
      post(yellow, x + s * 0.134, deck + 0.295, 10.91, 0.097, 0.046)
      for (const d of [-1, 1])
        post(zinc, x + s * 0.215, deck + 0.049, 10.91 + d * 0.09, 0.016, 0.018)
    }
  }
  function lamp(x, y, z) {
    post(steel, x, y + 0.07, z, 0.16, 0.14)
    post(dark, x, y + 1.58, z, 0.06, 3.12)
    post(steel, x, y + 2.99, z, 0.18, 0.09)
    lamps?.push(new T.Vector3(x, bridge.waterY + y + 3.16, z))
    post(0xfff1c1, x, y + 3.16, z, 0.145, 0.25, 3)
    post(dark, x, y + 3.31, z, 0.21, 0.055)
    post(steel, x, y + 3.36, z, 0.102, 0.049)
  }
  function rail(a, b) {
    for (const h of [0.49, 1.02])
      bar(h > 1 ? zinc : steel, [a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.032)
  }
  function upright(x, y, z) {
    post(steel, x, y + 0.51, z, 0.035, 1.044)
    post(zinc, x, y + 0.032, z, 0.062, 0.064)
  }
  for (const sign of [-1, 1]) {
    lamp(48 + sign * 6.65, deck, 12.65)
    const outer = 48 + sign * 8.01
    rail([outer, deck, 11.44], [outer, deck, 12.91])
    upright(outer, deck, 11.44)
    for (let j = 0; j <= 5; j++) upright(48 + sign * (1.01 + j * 1.4), deck, 12.91)
    rail([48 + sign * 1.01, deck, 12.91], [outer, deck, 12.91])
    const x = 48 + sign * 3.81
    box(dark, x, deck + 1.01, 12.82, 0.14, 0.09, 0.19)
    for (let i = 0; i < 8; i++) {
      const ring = new T.TorusGeometry(0.298, 0.065, 8, 7, Math.PI / 4)
      piece(
        ring,
        i % 2 ? 0xf35315 : 0xfff4dd,
        x,
        deck + 0.71,
        12.72,
        1,
        1,
        1,
        0,
        q.setFromAxisAngle(point.set(0, 0, 1), (i * Math.PI) / 4),
      )
      ring.dispose()
    }
  }
  // Переход на берег, три марша с промежуточными площадками.
  for (let i = 0; i < 24; i++)
    box(wood(), 48, deck - 0.05, 13.06 + (i + 0.5) * 0.165, 2.18, 0.1, 0.159, 1)
  for (const side of [-1, 1]) {
    const x = 48 + side * 1.01
    box(steel, x, deck - 0.193, 15.04, 0.13, 0.19, 4.14)
    post(dark, x, 0.21, 15.85, 0.106, 0.65)
    upright(x, deck, 15)
    rail([x, deck, 12.91], [x, deck, 17.02])
  }
  const rise = (6.994 - deck) / 36
  for (let flight = 0; flight < 3; flight++) {
    const z = 17.02 + flight * 4.11,
      y = deck + flight * 12 * rise
    for (let i = 0; i < 12; i++) {
      const height = y + (i + 1) * rise
      box(0x9b9e99, 48, height - 1, z + (i + 0.5) * 0.27, 2.3, 2, 0.27)
      box(
        i === 0 || i === 11 ? yellow : zinc,
        48,
        height - 0.018,
        z + i * 0.27 + 0.019,
        2.27,
        0.04,
        0.042,
      )
    }
    const landing = y + 12 * rise
    const length = flight === 2 ? 1.51 : 0.87
    box(0x939891, 48, landing - 0.78, z + 3.24 + length / 2, 2.3, 1.56, length)
    for (const side of [-1, 1]) {
      const x = 48 + side * 1.01
      for (const i of [0, 6, 12]) upright(x, y + i * rise, z + i * 0.27)
      rail([x, y, z], [x, landing, z + 3.24])
      rail([x, landing, z + 3.24], [x, landing, z + 3.24 + length])
      if (flight === 2) upright(x, landing, z + 3.24 + length - 0.07)
    }
  }
  lamp(49.02, deck + 24 * rise, 24.8)
  cube.dispose()
  tube.dispose()
  const geo = new T.BufferGeometry()
  geo.setIndex(indices)
  for (const [name, data, size] of [
    ['position', vertices, 3],
    ['normal', normals, 3],
    ['color', colors, 3],
    ['finish', kinds, 1],
  ])
    geo.setAttribute(name, new T.Float32BufferAttribute(data, size))
  const mesh = new T.Mesh(geo, finish(lampsPower, shadowFade))
  mesh.position.y = bridge.waterY
  mesh.name = 'Пирс'
  parent.add(mesh)
}
