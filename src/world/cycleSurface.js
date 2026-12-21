import { wetSurface } from './wet.js'
import * as T from 'three'
import { cycleLength, cyclePoint, cycleStation } from './cycle.ts'
import { ground, block, halfBlock } from './ring.ts'
import { bakeVerge, intensity } from './shadow.js'
import { parkBounds } from './masks.ts'
import { random } from './surfaces.js'

const { left, width, scale } = parkBounds
export function bikeSymbol(g, x, y, w, h, color) {
  g.save()
  g.translate(x, y)
  g.scale(w / 112, h / 70)
  g.lineJoin = g.lineCap = 'round'
  g.lineWidth = 5
  g.strokeStyle = color
  for (const x of [-34, 34]) {
    g.beginPath()
    g.arc(x, 13, 19, 0, Math.PI * 2)
    g.stroke()
  }
  g.stroke(
    new Path2D(
      'M-34 13 L-14 -14 L-2 13 Z M-2 13 L23 -14 H-14 L-18 -24 M-26 -24 H-11 M34 13 L18 -29 H29 Q38 -29 34 -21',
    ),
  )
  g.restore()
}

function markings() {
  const c = document.createElement('canvas'),
    g = c.getContext('2d')
  c.width = 384
  c.height = 2048
  g.fillStyle = '#ab5040'
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = '#311c2212'
  for (const x of [133, 227]) g.fillRect(x, 0, 24, 2048)
  const paint = '#f5f0d9'
  for (const side of [-1, 1]) {
    const x = side < 0 ? 0 : 366
    g.fillStyle = '#b9b6ab'
    g.fillRect(x, 0, 18, 2048)
    g.fillStyle = '#514c45'
    for (let i = 0; i < 24; i++) g.fillRect(x, (i * 2048) / 24, 18, 2)
    g.fillRect(side < 0 ? 17 : 365, 0, 2, 2048)
    g.fillStyle = paint
    g.fillRect(side < 0 ? 32 : 344, 0, 8, 2048)
  }
  bikeSymbol(g, 192, 1030, 133, 143, paint)
  g.fillStyle = paint
  g.fill(new Path2D('M192 734 L234 814 L203 802 V892 H181 V802 L150 814 Z'))
  const r = random(320)
  for (let i = 0; i < 18000; i++) {
    g.fillStyle = i % 3 ? '#220e091d' : '#fff8dd26'
    g.fillRect(r() * 384, r() * 2048, 1 + r() * 2, 1 + r() * 3)
  }
  const map = new T.CanvasTexture(c)
  map.wrapT = T.RepeatWrapping
  map.anisotropy = 8
  map.colorSpace = T.SRGBColorSpace
  return map
}

// Трава и полотно делят граничные вершины. Разметка живёт в UV
// полотна, в том числе в точке замыкания петли.
export function surfaceGeometry() {
  const points = [],
    tex = [],
    indices = []
  const outer = [],
    inner = []
  const count = 16 * 48
  for (let i = 0; i <= count; i++) {
    const p = cyclePoint(cycleLength * (i / count))
    for (const side of [-1, 1]) {
      const x = p.x - side * 2.15 * p.dz,
        z = cycleStation.s - p.s + side * 2.15 * p.dx
      points.push(x, ground.roadY, z)
      tex.push((side + 1) / 2, (16 * i) / count + 0.5)
      if (i < count) (side < 0 ? outer : inner).push(new T.Vector2(x, z))
    }
    const a = 2 * i
    if (i < count) indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
  }
  function lawn(contour, holes) {
    const base = points.length / 3
    for (const triangle of T.ShapeUtils.triangulateShape(contour, holes)) {
      indices.push(base + triangle[2], base + triangle[1], base + triangle[0])
    }
    for (const v of [...contour, ...holes.flat()]) {
      points.push(v.x, ground.roadY, v.y)
      tex.push(-1, 0)
    }
  }
  lawn(inner, [])
  lawn(
    [
      new T.Vector2(left, -halfBlock),
      new T.Vector2(left + width, -halfBlock),
      new T.Vector2(left + width, halfBlock),
      new T.Vector2(left, halfBlock),
    ],
    [outer],
  )
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(tex, 2))
  geo.setIndex(indices)
  // Полотно и газон лежат в одной плоскости. На прямом бордюре после
  // округления до Float32 есть вырожденные треугольники. Нулевая нормаль
  // даёт NaN, который при фильтрации портит всю карту отражений.
  const normals = new Float32Array(points.length)
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1
  geo.setAttribute('normal', new T.BufferAttribute(normals, 3))
  return geo
}

export function parkShadow(group, m) {
  const c = document.createElement('canvas'),
    g = c.getContext('2d')
  c.width = width * scale
  c.height = block * scale
  g.fillStyle = 'white'
  g.fillRect(0, 0, c.width, c.height)
  g.scale(scale, scale)
  g.translate(-left, halfBlock)
  bakeVerge(g, group, m)
  // Контактные тени опор, скамеек и основания навесов.
  const matrix = new T.Matrix4()
  for (const mesh of group.children) {
    if (!mesh.isInstancedMesh || m.trees.includes(mesh.material)) continue
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      const e = matrix.elements
      const a = e[0],
        h = e[5],
        b = e[10],
        x = e[12],
        y = e[13],
        z = e[14]
      if (y - h * 0.5 > 0.11) continue
      g.save()
      g.translate(x, z)
      // Для травы важен небольшой отпечаток у основания. Крупные
      // тени нескольких перекрывающихся плоскостей давали чёрную полосу.
      const grass = mesh.geometry === m.plane
      if (grass) g.scale(0.67, 0.6)
      else g.scale(Math.abs(a) + 0.38, Math.abs(b) + 0.38)
      const contact = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      contact.addColorStop(0, grass ? '#32461947' : '#111921ca')
      contact.addColorStop(1, '#11192100')
      g.fillStyle = contact
      g.fillRect(-1, -1, 2, 2)
      g.restore()
    }
  }
  const shade = g.createLinearGradient(left, 0, left + 4, 0)
  shade.addColorStop(0, '#1c2026b0')
  shade.addColorStop(1, '#1c202600')
  g.fillStyle = shade
  g.fillRect(left, -14, 4, 28)
  return intensity(g)
}

export function cycleSurface(group, m, maps, { lampsPower, shadowFade, wet }, baked, owned) {
  const [diff, normal, arm] = maps
  const shade = baked ?? parkShadow(group, m)
  const paint = markings()
  const pools = m.lights.parkPools(group, parkBounds)
  owned.push(shade, paint, pools)
  const mat = new T.MeshStandardMaterial({
    map: diff,
    normalMap: normal,
    normalScale: new T.Vector2(0.27, 0.27),
    roughnessMap: arm,
    roughness: 0.94,
  })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      lampsPower,
      shadowFade,
      wet,
      shade: { value: shade },
      paint: { value: paint },
      pools: { value: pools },
    })
    shader.vertexShader =
      'varying vec4 vPark;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
      #include <uv_vertex>
      vPark=vec4(position.xz,uv);
      vMapUv=vNormalMapUv=vRoughnessMapUv=position.xz/vec2(5.,7.);
    `,
      )
    shader.fragmentShader =
      'varying vec4 vPark; uniform sampler2D shade,paint,pools; uniform float lampsPower,shadowFade;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec2 p=vPark.xy;
      vec2 uv=(p-vec2(${left}.,-${halfBlock}.))/vec2(${width}.,${block}.);
      vec2 stop=p-vec2(${cycleStation.cycle.x}.,0.);
      float grain=texture2D(map,vMapUv).g;
      vec3 grass=vec3(.11,.155,.05)*(.45+2.55*grain+texture2D(map,vMapUv*.11).g*1.95);
      vec3 ink=texture2D(paint,vPark.zw).rgb;
      float wear=clamp(.51+2.55*grain,.53,1.42);
      if(vPark.z>=0.){
        float band=1.-smoothstep(5.2,5.25,abs(stop.y));
        if(abs(stop.x)<1.9 && ink.g<.25) ink=mix(ink,vec3(.022,.24,.14),band);
        diffuseColor.rgb=ink*wear;
      }else if(p.x<82. && abs(stop.y)<14.4){
        vec2 joint=abs(fract(p*vec2(1.25,2.5))-.5);
        float seam=smoothstep(.472,.5,max(joint.x,joint.y))*(1.-smoothstep(5.,17.,length(vViewPosition)));
        diffuseColor.rgb=vec3(.36,.35,.32)*wear*(1.-.45*seam);
      }else diffuseColor.rgb=grass;
      float shadow=texture2D(shade,uv).r;
      diffuseColor.rgb*=mix(shadow,1.,.88*shadowFade);
      if(lampsPower>0.)totalEmissiveRadiance+=lampsPower*diffuseColor.rgb*vec3(1.28,1.04,.76)*texture2D(pools,uv).r*(vPark.z<0. ? .62 : 1.);
    `,
      )
    wetSurface(shader, m.lights.nearest, 'vPark.z>=0. ? 1. : 0.', false, m.tracks)
  }
  m.pavement.push([mat, false])
  const mesh = new T.Mesh(surfaceGeometry(), mat)
  mesh.receiveShadow = true
  mesh.name = 'Велопетля'
  group.add(mesh)
  return shade
}
