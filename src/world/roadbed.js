import { wetSurface } from './wet.js'
import * as T from 'three'
import { beamShader, pavementLights } from './night.js'
import { bakeVerge, intensity } from './shadow.js'
import { block, lane, laneWidth, ground } from './ring.ts'
import { crossingSurface } from './river.ts'
import { parkBounds } from './masks.ts'
import { cycleStation } from './cycle.ts'
import { branch } from '../simulation/journey.ts'

// Local parking coordinates (x, ±r). Every offset is measured in the plane
// normal to the tangent, including the safety fence and the painted shoulder.
export function edge(r, offset) {
  const p = branch(r)
  return [p.x + offset * p.cos, r + offset * p.sin]
}

function pavement(exit) {
  const canvas = document.createElement('canvas')
  // Без съезда обе обочины и полосы укладываются в 54 м по ширине.
  // Генерируем один период пунктира. Полная маска съезда остаётся в масштабе A.
  canvas.width = exit ? 3072 : 1024
  canvas.height = exit ? 3072 : 256
  const g = canvas.getContext('2d')
  g.scale(canvas.width / (exit ? 108 : 54), canvas.height / (exit ? 108 : 12))
  g.translate(40, 0)
  const paint = '#e7e5df',
    tar = '#98999b',
    wear = '#2025231a'
  function rect(x, r, w, h, c) {
    g.fillStyle = c
    g.fillRect(x - w * 0.5, r - h * 0.5, w, h)
  }
  function line(points, w, c, dashes = []) {
    g.beginPath()
    for (const [x, r] of points) g.lineTo(x, r)
    g.lineWidth = w
    g.setLineDash(dashes)
    g.strokeStyle = c
    g.stroke()
  }
  function curve(start, end, offset, w, c) {
    const pts = []
    for (let i = 0; i <= 150; i++) pts.push(edge(start + ((end - start) * i) / 150, offset))
    line(pts, w, c)
  }
  rect(-16.5, 54, 41, 108, tar)
  if (exit) {
    rect(lane + 0.5, 11.5, 27, 23, '#a2a3a4')
    curve(22.9, 93, 0, 6.36, tar)
    rect(5, 66.4, 2.4, 6.7, tar)
    // Fan out the shoulders at the apron, keeping the driving lane straight.
    g.fillStyle = tar
    for (const dir of [-1, 1]) {
      g.beginPath()
      for (const [x, z] of [
        [0, 22],
        [6, 22],
        [3, 26],
        [0, 26],
      ])
        g.lineTo(lane + dir * x, z)
      g.fill()
    }
    for (const d of [-1, 1]) {
      curve(23, 76, d * 0.86, 0.64, wear)
      curve(23, 76, d * 0.86, 0.99, '#1a1e200b')
      curve(23, d < 0 ? 73 : 83, d * 2.19, 0.17, paint)
      curve(26, d < 0 ? 62 : 80, d * 2.91, 0.37, '#27282558')
    }
    // Painted separation nose between the expressway and the diverging lane.
    g.save()
    g.beginPath()
    g.moveTo(2.1, 75)
    for (let r = 75; r > 63.5; r -= 0.1) g.lineTo(...edge(r, -2.29))
    g.lineTo(2.1, 63.5)
    g.clip()
    for (let r = 62; r < 77; r += 1.46)
      line(
        [
          [2, r],
          [5, r - 3],
          [8, r],
        ],
        0.42,
        paint,
      )
    g.restore()
    line(
      [
        [1.98, 0],
        [1.98, 74],
      ],
      0.17,
      paint,
    )
    line(
      [
        [1.98, 74],
        [1.98, 94],
      ],
      0.24,
      paint,
      [1.2, 1.3],
    )
    line(
      [
        [1.98, 94],
        [1.98, 108],
      ],
      0.17,
      paint,
    )
  } else
    line(
      [
        [1.98, 0],
        [1.98, 108],
      ],
      0.17,
      paint,
    )
  for (const [a, dir] of [
    [0, -1],
    [-19.1, -1],
  ]) {
    for (let i = 0; i < 5; i++) {
      const x = a + dir * laneWidth * i
      for (const s of [-1, 1]) {
        const b = x + s * 0.84,
          gradient = g.createLinearGradient(b - 0.62, 0, b + 0.62, 0)
        gradient.addColorStop(0, '#1c202300')
        gradient.addColorStop(0.5, '#1c202325')
        gradient.addColorStop(1, '#1c202300')
        rect(b, 54, 1.24, 108, gradient)
      }
      if (i) for (let r = 6; r < 108; r += 12) rect(x + laneWidth / 2, r, 0.16, 4, paint)
    }
  }
  for (const x of [-36.05, -17.57, -16.22]) rect(x, 54, 0.17, 108, paint)
  for (const x of [-17, -37, 3.98]) {
    const fade = g.createLinearGradient(x - 1.6, 0, x + 1.6, 0)
    fade.addColorStop(0, '#18191700')
    fade.addColorStop(0.5, '#141616a1')
    fade.addColorStop(1, '#14161600')
    if (x > 0 && exit) {
      rect(x, 31.5, 3.2, 63, fade)
      rect(x, 97.5, 3.2, 21, fade)
    } else rect(x, 54, 3.2, 108, fade)
  }
  const map = new T.CanvasTexture(canvas)
  if (!exit) map.wrapT = T.RepeatWrapping
  map.flipY = false
  map.anisotropy = 8
  return map
}

// Bake the bridge footprints along the direction of sunlight. Soft penumbra
// and diffused skylight are stored once per junction, in linear space.
export function bridgeLight(paths, parent, m) {
  const canvas = document.createElement('canvas')
  const scale = 5
  canvas.width = canvas.height = 216 * scale
  const g = canvas.getContext('2d')
  g.fillStyle = 'white'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.scale(scale, scale)
  g.translate(130, 108)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  bakeVerge(g, parent, m)
  // Общая тень плиты, включая прямую и временную обочины.
  const site = parent.userData.sector?.prismatron
  if (site) {
    g.save()
    g.translate(site.x, -site.offset + 0.28)
    g.transform(1, 0, -0.746, 0.505, 0, 0)
    g.filter = 'blur(1px)'
    g.fillStyle = '#777'
    g.fillRect(-0.36, 0, 0.72, site.y - 1.8)
    g.fillRect(-site.width / 2 - 0.15, site.y - 1.83, site.width + 0.3, 3.66)
    g.restore()
  }
  const contour = (path, factor, color, blur) => {
    g.filter = blur ? 'blur(' + blur + 'px)' : 'none'
    g.strokeStyle = color
    g.lineWidth = path[0][2] * factor
    g.beginPath()
    for (const [x, z, , h] of path) g.lineTo(x - 0.746 * h, z + 0.505 * h)
    g.stroke()
  }
  for (const p of paths) if (p.length > 1) contour(p, 1.34, '#dcdcdc', 12)
  for (const p of paths) if (p.length > 1) contour(p, 1, '#888888', 2)
  return intensity(g)
}

export function roadbed(m, diff, normal, arm, owned) {
  const lights = pavementLights()
  const plain = pavement(false),
    junction = pavement(true)
  owned.push(plain, junction)
  const travelBlur = { value: 0 },
    tile = new T.PlaneGeometry(216, block)
  const base = new T.MeshStandardMaterial({
    map: diff,
    normalMap: normal,
    normalScale: new T.Vector2(0.47, 0.47),
    roughnessMap: arm,
    roughness: 0.99,
    aoMap: arm,
    aoMapIntensity: 0.68,
  })
  // Ground plane is centered on the *crossing*, so a mask covers the second
  // half of the previous service area and first half of the next one.
  // Две половины плит примыкают к парку ребром без наложения.
  function border({ crossing, bridge }) {
    if (bridge) return crossingSurface()
    if (Math.abs(crossing - cycleStation.s) !== block / 2) return tile
    const parkSide = crossing < cycleStation.s ? 1 : -1
    const vertices = [],
      coords = []
    for (const sign of [1, -1]) {
      const right = sign === parkSide ? parkBounds.left : 86
      for (const [x, v] of [
        [-130, 1],
        [-130, 0],
        [right, 1],
        [-130, 0],
        [right, 0],
        [right, 1],
      ]) {
        const y = ((sign - 1 + 2 * v) * block) / 4
        vertices.push(x + 22, y, 0)
        coords.push((x + 130) / 216, 0.5 + y / block)
      }
    }
    const out = new T.BufferGeometry()
    out.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    out.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
    out.computeVertexNormals()
    return out
  }
  function add(parent, paths, baked) {
    const mat = base.clone(),
      shade = baked ?? bridgeLight(paths, parent, m)
    owned.push(shade)
    const pools = { value: null },
      services = { value: new T.Vector2() }
    const right = { value: null },
      left = { value: null }
    const front = { value: plain },
      back = { value: plain }
    const span = parent.userData.sector.bridge?.span ?? 0
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        ...lights.uniforms,
        span: { value: span },
        pools,
        services,
        travelBlur,
        front,
        back,
        right,
        left,
        shade: { value: shade },
      })
      shader.vertexShader =
        'varying vec2 vRoad;\n' +
        shader.vertexShader.replace(
          '#include <uv_vertex>',
          '#include <uv_vertex>\n vRoad=vec2(uv.x*216.-130.,108.-uv.y*216.);',
        )
      shader.fragmentShader =
        beamShader +
        'varying vec2 vRoad;uniform sampler2D front,back,shade,right,left;uniform float travelBlur,span;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `
        vec2 st=vec2(vRoad.x+40.,108.-abs(vRoad.y))/108.;
        vec2 stF=textureSize(front,0).y==256 ? vec2(2.,9.) : vec2(1.);
        vec2 stB=textureSize(back,0).y==256 ? vec2(2.,9.) : vec2(1.);
        vec4 mask=vec4(0.);
        vec3 asphalt=vec3(0.);
        if(travelBlur==0.){
          mask=vRoad.y<0.?texture2D(front,st*stF):texture2D(back,st*stB);
          asphalt=texture2D(map,vMapUv).rgb;
        }else{
        for(int j=0;j<5;j++){
          float z=travelBlur*(float(j)-2.)*.25;
          vec2 offset=vec2(0.,z/108.);
          mask+=vRoad.y<0.?texture2D(front,(st+offset)*stF):texture2D(back,(st+offset)*stB);
          asphalt+=texture2D(map,vMapUv+vec2(0.,z/16.)).rgb;
        }
        mask*=.2;
        asphalt*=.2;
        }
        float ink=smoothstep(.71,.84,mask.r);
        float grain=asphalt.g;
        vec3 paved=mix(asphalt*mask.rgb*vec3(1.02,1.08,1.02),pow(mask.rgb,vec3(2.2))*(.48+grain*1.26),ink);
        vec3 grass=vec3(.113,.148,.053)*(.50+2.6*grain+texture2D(map,vMapUv*.14).g*1.65);
        float shadow=texture2D(shade,(vRoad+vec2(130.,108.))/216.).r;
        vec2 edgeUV=vec2((vRoad.x+15.)/108.,.5+vRoad.y/216.-.5*sign(vRoad.y));
        float nearby=vRoad.y<0.?texture2D(right,edgeUV).r:texture2D(left,edgeUV).r;
        float visibility = mix(min(nearby,shadow),1.,.88*shadowFade);
        diffuseColor.rgb=mix(grass,paved,mask.a)*visibility;
        if (span>0.) {
          float seam=abs(vRoad.y)-.5*span;
          float width=max(.012,fwidth(vRoad.y));
          float edge=1.-smoothstep(0.,2.,seam);
          vec3 shoulder=vec3(.31,.30,.265)*(.44+grain*3.1);
          diffuseColor.rgb=mix(diffuseColor.rgb,shoulder*visibility,edge*(1.-mask.a));
          float joint=1.-smoothstep(.028,.028+width,abs(seam));
          diffuseColor.rgb*=1.-.72*joint*min(1.,.07/width);
        }
        if(lampsPower>0. || headlights>0.) {
          vec2 uv = (vRoad+vec2(44.,108.))/vec2(128.,216.);
          vec2 street = texture2D(pools,uv).rg;
          float strength = mix(street.r, street.g, vRoad.y<0. ? services.x : services.y);
          vec3 spill = vec3(.87,.64,.41) * lampsPower * strength * (.28+.72*mask.a);
          vec2 p = (cameraPosition-vec3(vec4(vViewPosition,0.)*viewMatrix)).xz;
          if(beams[0].w>0. && abs(p.x)<80. && abs(p.y)<96.) {
            spill += headlights * lamps(p-vec2(lateral.x,0.),beams[0],spread.x);
            if(beams[1].w>0.) spill += headlights * lamps(p-vec2(lateral.y,0.),beams[1],spread.y);
          }
          if(signalAxis.z!=0.) {
            float turn=signalSpill(p-signalLights[0].xz,-1.)+signalSpill(p-signalLights[1].xz,1.);
            spill+=headlights*mask.a*vec3(2.42,.61,.012)*turn;
          }
          totalEmissiveRadiance += diffuseColor.rgb * spill;
        }
      `,
        )
      wetSurface(shader, m.lights.nearest, 'mask.a', true, m.tracks)
    }
    m.pavement.push([mat, true])
    const mesh = new T.Mesh(border(parent.userData.sector), mat)
    mesh.position.set(-22, ground.roadY, 0)
    mesh.rotation.x = -Math.PI / 2
    mesh.receiveShadow = true
    parent.add(mesh)
    return {
      shade,
      mark(next, prior) {
        if (lights.uniforms.headlights.value && !pools.value) {
          pools.value = m.lights.pools(next, prior)
          owned.push(pools.value)
        }
        services.value.set(Number(next.enabled), Number(prior.enabled))
        front.value = next.enabled ? junction : plain
        back.value = prior.enabled ? junction : plain
        right.value = next.light[next.enabled ? 1 : 0]
        left.value = prior.light[prior.enabled ? 1 : 0]
      },
    }
  }
  return { travelBlur, add, lights, plain, junction }
}
