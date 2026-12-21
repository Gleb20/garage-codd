import { Mesh, PlaneGeometry, ShaderMaterial, type Group } from 'three'
import type { Indicator, LampLayout } from '../vehicles/types.ts'

// Светящаяся зона и ореол на плоскости рассеивателя. Кузов перекрывает
// дальнюю пару за счёт обычной проверки глубины. Источники света не нужны.
export function turnSignals(root: Group, anchors: LampLayout) {
  return lenses(root, anchors, true)
}

export function runningLights(root: Group, anchors: LampLayout, separateHeadlights = false) {
  const lamps = lenses(root, anchors, false)
  return {
    setNight(on: boolean | number) {
      // Днём светится узкая секция. У Poer при закате её заменяет клип из GLB.
      const night = Number(on)
      const fill = separateHeadlights ? 0 : night
      const power = separateHeadlights ? 0.94 * (1 - night) : 0.94 + 0.06 * night
      lamps.indicate(power ? 'both' : null, power)
      for (const { lamp, end } of lamps.lenses) {
        const { width, height } = anchors[end]
        lamp.scale.set(width * (0.78 + 0.22 * fill), height * (0.53 + 0.47 * fill), 1)
      }
    },
    dispose: lamps.dispose,
  }
}

export function fogLights(root: Group, front: LampLayout['front']) {
  const lamps = lenses(root, { front }, false)
  return {
    setNight(headlights: number) {
      lamps.indicate(headlights < 1 ? 'both' : null, 1 - headlights)
    },
    dispose: lamps.dispose,
  }
}

function lenses(
  root: Group,
  anchors: LampLayout | { front: LampLayout['front']; rear?: never },
  blink: boolean,
) {
  const fog = !anchors.rear
  const geometry = new PlaneGeometry(3, 5)
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 offset;
      void main() {
        offset = position.xy * 2.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    uniforms: {
      power: { value: 1 },
      rear: { value: 0 },
      roundLens: { value: Number(fog && anchors.front.height > anchors.front.width * 0.8) },
    },
    fragmentShader: `
      uniform float rear,power,roundLens;
      varying vec2 offset;
      void main() {
        vec2 p = abs(offset);
        float edge = length(max(p - vec2(.78, .54), 0.) * vec2(2., 1.));
        float lens = 1. - smoothstep(.28, .54, mix(edge, length(p) - .46, roundLens));
        vec2 glow = p * mix(vec2(.8, .49), vec2(.78), roundLens);
        float halo = .73 * exp(-dot(glow, glow));
        ${
          blink
            ? 'vec3 light = mix(vec3(1., .16, .002), vec3(1., .49, .014), lens);'
            : `vec3 white = mix(vec3(.33,.61,1.),vec3(.94,.99,1.),lens);
          vec3 red = mix(vec3(.96,.002,.001),vec3(1.,.026,.009),lens);
          vec3 light = mix(white, red, rear);`
        }
        gl_FragColor = vec4(light, power*max(lens, halo));
        #include <colorspace_fragment>
      }`,
  })
  const tail = blink || fog ? material : material.clone()
  if (tail !== material) tail.uniforms.rear.value = 1
  const lamps: { lamp: Mesh; side: Indicator; end: keyof LampLayout }[] = []
  for (const end of ['front', 'rear'] as const) {
    const pair = anchors[end]
    if (!pair) continue
    for (const side of ['left', 'right'] as const) {
      const lamp = new Mesh(geometry, end === 'rear' ? tail : material)
      const yaw = end === 'front' ? Math.PI - pair.outward : pair.outward
      lamp.name = (blink ? 'Indicator_' : fog ? 'Fog_' : 'Running_') + end + '_' + side
      lamp.position.fromArray(pair[side])
      lamp.rotation.set(-pair.tilt, side === 'right' ? yaw : -yaw, 0, 'YXZ')
      lamp.scale.set(pair.width, pair.height, 1)
      lamp.renderOrder = blink ? 2 : 1
      lamp.visible = false
      lamp.raycast = () => {}
      root.add(lamp)
      lamps.push({ lamp, side, end })
    }
  }
  return {
    lenses: lamps,
    indicate(active: Indicator | 'both' | null, power = 1) {
      material.uniforms.power.value = tail.uniforms.power.value = power
      for (const { lamp, side } of lamps) lamp.visible = active === 'both' || side === active
    },
    dispose() {
      for (const { lamp } of lamps) lamp.removeFromParent()
      lamps.length = 0
      geometry.dispose()
      material.dispose()
      if (tail !== material) tail.dispose()
    },
  }
}
