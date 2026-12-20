import { mask, parkBounds } from './masks.ts'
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

// Project each shaded point on the moving model to the same position in
// the bridge shadow as its sun ray on the pavement, including roof equipment.
export function underpass({ dusk, lampsPower, shadowFade } = {}, street = { value: 0 }) {
  const crossing = { value: new T.Vector3() },
    lightMap = { value: null }
  const hooks = materialHooks()
  function apply(car) {
    return hooks.apply((capture) => {
      car.traverse((o) => {
        const mat = o.material
        if (!mat?.isMeshStandardMaterial || !capture(mat)) return
        mat.needsUpdate = true
        const key = mat.customProgramCacheKey(),
          before = mat.onBeforeCompile
        mat.customProgramCacheKey = () => key + '-underpass'
        mat.onBeforeCompile = function (shader, gl) {
          before.call(this, shader, gl)
          Object.assign(shader.uniforms, {
            crossing,
            bridgeMap: lightMap,
            dusk,
            lampsPower,
            shadowFade,
            street,
          })
          const hit = 'getDirectionalLightInfo( directionalLight, directLight );'
          const lighting = T.ShaderChunk.lights_fragment_begin.replace(
            hit,
            hit + '\n directLight.color*=skyVisibility;',
          )
          shader.fragmentShader =
            'uniform sampler2D bridgeMap;uniform vec3 crossing;uniform float dusk,lampsPower,shadowFade,street;\n' +
            shader.fragmentShader
              .replace(
                '#include <lights_fragment_begin>',
                `
            vec3 worldPos=cameraPosition-vec3(vec4(vViewPosition,0.)*viewMatrix);
            vec2 spot=worldPos.xz+worldPos.y*vec2(-.746,.505)+crossing.xy;
            float skyVisibility=smoothstep(.48,.92,texture2D(bridgeMap,spot/vec2(crossing.z,216.)).r);
            skyVisibility=mix(skyVisibility,1.,.88*shadowFade);
            ` + lighting,
              )
              .replace(
                '#include <lights_fragment_end>',
                `
              if(dusk>0.) {
                vec3 n = inverseTransformDirection(normal, viewMatrix);
                float overhead = .67 + .33*n.y;
                irradiance += overhead * (dusk * vec3(.43,.50,.62) + lampsPower * street * vec3(.69,.50,.31));
                iblIrradiance *= 1.+.65*dusk;
                radiance *= 1.+.45*dusk;
              }
              #include <lights_fragment_end>
            `,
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
