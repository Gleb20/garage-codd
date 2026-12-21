import { mask, parkBounds } from './masks.ts'
import { hullMask, hullPaint, panels, poerTrim, trimMask } from '../rendering/paintRain.js'
import { materialHooks } from '../rendering/materialHooks.ts'
import * as T from 'three'

// Rasterise the lamp columns, crash barriers, screens, trees and apron into
// a sun projection once. Shadow maps in the viewer can then focus on the car.
export function bakeVerge(g, group, m) {
  const matrix = new T.Matrix4(),
    local = new T.Matrix4()
  group.updateMatrixWorld(true)
  function shade(x, z, w, d) {
    const s = g.createRadialGradient(x, z, 0, x, z, w)
    s.addColorStop(0, '#131f1dd9')
    s.addColorStop(1, '#192a2700')
    g.fillStyle = s
    g.fillRect(x - w, z - d, w * 2, d * 2)
  }
  g.save()
  group.traverse((mesh) => {
    if (!mesh.isInstancedMesh) return
    const tree = m.trees.includes(mesh.material)
    if (!tree && mesh.material !== m.rail && mesh.material !== m.solid && mesh.material !== m.steel)
      return
    const xy = matrix.elements
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, local)
      matrix.multiplyMatrices(mesh.matrixWorld, local)
      const x = xy[12],
        z = xy[14],
        y = xy[13]
      const a = Math.hypot(xy[0], xy[1], xy[2]),
        h = Math.hypot(xy[4], xy[5], xy[6]),
        d = Math.hypot(xy[8], xy[9], xy[10])
      if (tree) {
        if (i % 2 === 0) shade(x, z, h * 0.32, h * 0.32)
        g.save()
        g.globalAlpha = 0.41
        // Project a vertical cutout into the sun direction.
        g.translate(x, z)
        g.transform(0.563 * a, 0.83 * a, 0.746 * h, -0.505 * h, 0, 0)
        g.drawImage(mesh.material.map.image, -0.5, -1, 1, 1)
        g.restore()
      } else if (y < 14 && (h > 0.46 || a > 2 || d > 1.3)) {
        const high = h >= d && h >= a
        const n = high ? 4 : d >= a ? 8 : 0
        const px = x - 0.746 * y,
          pz = z + 0.505 * y
        const dx = (xy[n] - 0.746 * xy[n + 1]) * 0.5,
          dz = (xy[n + 2] + 0.505 * xy[n + 1]) * 0.5
        g.lineWidth = Math.max(0.15, high ? Math.max(a, d) : Math.min(1.7, h) + Math.min(a, d))
        g.strokeStyle = high ? '#979797' : '#a2a3a2'
        g.beginPath()
        g.moveTo(px - dx, pz - dz)
        g.lineTo(px + dx, pz + dz)
        g.stroke()
        if (high && a > 0.3) shade(x, z, a, a)
      }
    }
  })
  g.restore()
}

export function intensity(g) {
  const { width: w, height: h } = g.canvas
  const pixels = g.getImageData(0, 0, w, h).data
  const data = new Uint8Array(w * h)
  for (let i = 0; i < data.length; i++) data[i] = pixels[i * 4]
  return mask(data, w, h)
}
export function sideLight(group, m) {
  const c = document.createElement('canvas')
  c.width = 648
  c.height = 1296
  const g = c.getContext('2d')
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  g.scale(6, 6)
  g.translate(15, 108)
  bakeVerge(g, group, m)
  return intensity(g)
}

// Свет неба и фонарей на наружных панелях. Отражения лака добавляются отдельно.
// Под пролётом остаётся рассеянный рефлекс. Облачность ослабляет
// дневную полусферу ещё до дождя. Светлая печать возвращает больше
// рассеянного света неба. Прямой свет фонаря учитывается один раз ниже.
const skyLight = /* glsl */ `
  if(dusk>0. || cloudCover>0.) {
    float shelter=mix(1.,.72+.28*openSky,shade);
    irradiance *= (1.-mix(.60*cloudCover,.12,dusk))*shelter;
    iblIrradiance *= (1.-mix(.50*cloudCover,.18,dusk))*shelter;
    radiance *= (1.-.22*shade)*shelter;
  }
  #ifdef BODY_PRINT
    float ink=smoothstep(.18,.75,min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b)));
    irradiance*=1.+ink*dusk*dusk*3.1;
  #endif
`
const bodyLight =
  skyLight +
  /* glsl */ `
  if(lampsPower>0.) {
    vec3 n=inverseTransformDirection(normal,viewMatrix);
    float pool=0.;
    for(int i=0;i<6;i++) {
      vec4 lamp=bodyLamps[i];
      vec3 delta=lamp.xyz-worldPos;
      float d2=max(dot(delta,delta),.01);
      vec3 l=delta*inversesqrt(d2);
      float facing=max(dot(n,l),0.);
      pool+=lamp.w*facing*max(l.y,0.)*148./(36.+d2);
    }
    vec3 tint=vec3(1.,.76,.49);
    if(inspection>0.) {
      vec3 studio=vec3(1.76,1.81,1.93)+n.x*vec3(.46,.13,-.24);
      tint=mix(tint,studio,inspection);
      float edge=pow4(1.-saturate(dot(normal,normalize(vViewPosition))));
      float back=max(0.,dot(n,vec3(-.72,.41,.56)));
      radiance+=vec3(.48,.72,1.)*edge*back*pool*lampsPower*inspection;
      pool+=inspection*(.12+.05*n.y);
    }
    irradiance+=lampsPower*tint*pool*mix(.18,1.,openSky);
  }
`

// Мягкое заполнение на месте осмотра проявляет диски и содержимое отсеков.
const detailLight = /* glsl */ `
  if(dusk>0.) {
    vec3 n = inverseTransformDirection(normal, viewMatrix);
    float overhead = .67 + .33*n.y;
    vec3 tint=mix(vec3(.69,.50,.31), vec3(.87,.94,1.08), inspection);
    irradiance += overhead * (dusk * vec3(.43,.50,.62) + lampsPower * street * tint);
    radiance += vec3(.11,.14,.19)*overhead*lampsPower*inspection;
    iblIrradiance *= 1.+.65*dusk;
    radiance *= 1.+.45*dusk;
  }
`

// На КамАЗе зелёные ступени и мачта делят Graphite с отделкой.
// Наружный белый кожух и обивка кунга тоже объединены в одном материале.
// Границы берём из локальных координат GLB до перемещения машины.
function surface(car, name) {
  if (panels.has(name)) return 'panel'
  if (name === poerTrim || name === 'Logos_1' || name === 'Logo_Glass_Front') return 'vinylTrim'
  if (name === 'Canopy / folded returns') return 'panel'
  if (name === 'MAN • Серая плёнка') return 'trim'
  if (name === hullPaint) return 'hull'
  if (name === 'Graphite' && car.getObjectByName('Ladders')) return 'trim'
  if (name === 'Insulated walls') return 'roof'
  return 'detail'
}

function exteriorMask(shader, kind) {
  const varying = 'varying float vExterior;\n'
  const test = kind === 'roof' ? 'position.y>3.42' : 'color.g>2.*max(color.r,color.b)'
  shader.vertexShader =
    varying +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
     vExterior=${test} ? 1. : 0.;`,
    )
  shader.fragmentShader = varying + shader.fragmentShader
}

// Одна проекция в карту плиты для прямого света и тени пролёта.
export function underpass(
  { dusk, lampsPower, shadowFade, cloudCover, nearest, inspection } = {},
  street = { value: 0 },
) {
  const crossing = { value: new T.Vector3() },
    lightMap = { value: null }
  const hooks = materialHooks()
  const unlit = { value: 0 }
  function apply(car, afloat = false) {
    return hooks.apply((capture) => {
      car.traverse((o) => {
        const mat = o.material
        if (!mat?.isMeshStandardMaterial || !capture(mat)) return
        mat.needsUpdate = true
        const key = mat.customProgramCacheKey(),
          before = mat.onBeforeCompile
        const kind = surface(car, mat.name)
        const mixed = kind === 'roof' || kind === 'trim'
        const body = kind === 'panel'
        const hull = kind === 'hull'
        const exterior = kind !== 'detail'
        mat.customProgramCacheKey = () => key + '-underpass-' + kind
        mat.onBeforeCompile = function (shader, gl) {
          before.call(this, shader, gl)
          if (mixed) exteriorMask(shader, kind)
          if (kind === 'vinylTrim') trimMask(shader)
          Object.assign(shader.uniforms, {
            crossing,
            bridgeMap: lightMap,
            dusk,
            lampsPower,
            inspection: afloat ? unlit : (inspection ?? unlit),
            shadowFade,
            ...(!body && { street: afloat ? unlit : street }),
            ...(exterior && { cloudCover }),
            ...(exterior && !hull && { bodyLamps: nearest }),
          })
          const hit = 'getDirectionalLightInfo( directionalLight, directLight );'
          const lighting = T.ShaderChunk.lights_fragment_begin.replace(
            hit,
            hit + '\n directLight.color*=skyVisibility;',
          )
          const mask = mixed
            ? 'vExterior>.5'
            : hull
              ? 'paintedHull'
              : kind === 'vinylTrim'
                ? 'coatedTrim'
                : ''
          const direct = exterior
            ? `
            float shade=mix(.82*cloudCover,1.,dusk);
            ${hull ? 'bool paintedHull=shade>0. && ' + hullMask + ';' : ''}
            ${mask ? 'if(' + mask + ')' : ''} skyVisibility*=1.-.48*shade;
          `
            : ''
          let indirect = body ? bodyLight : detailLight
          if (mask)
            indirect = `
            if(${mask}) {
              ${kind === 'roof' ? 'totalEmissiveRadiance*=1.-shade;' : ''}
              ${hull ? skyLight : bodyLight}
            } else { ${detailLight} }
          `
          shader.fragmentShader =
            (body ? '#define BODY_PRINT\n' : '') +
            'uniform sampler2D bridgeMap;uniform vec3 crossing;uniform float dusk,lampsPower,shadowFade,inspection;\n' +
            (exterior ? 'uniform float cloudCover;\n' : '') +
            (exterior && !hull ? 'uniform vec4 bodyLamps[6];\n' : '') +
            (body ? '' : 'uniform float street;\n') +
            shader.fragmentShader
              .replace(
                '#include <lights_fragment_begin>',
                `
            vec3 worldPos=cameraPosition-vec3(vec4(vViewPosition,0.)*viewMatrix);
            vec2 spot=worldPos.xz+worldPos.y*vec2(-.746,.505)+crossing.xy;
            float openSky=smoothstep(.48,.92,texture2D(bridgeMap,spot/vec2(crossing.z,216.)).r);
            float skyVisibility=mix(openSky,1.,.88*shadowFade);
            ${direct}
            ` + lighting,
              )
              .replace(
                '#include <lights_fragment_end>',
                indirect + '\n#include <lights_fragment_end>',
              )
        }
      })
    })
  }
  return {
    apply,
    get bindings() {
      return hooks.size
    },
    dispose: hooks.restore,
    update(map, x, z, park = false) {
      lightMap.value = map
      crossing.value.set(
        park ? x - parkBounds.left : 130 + x,
        108 - z,
        park ? parkBounds.width : 216,
      )
    },
  }
}
