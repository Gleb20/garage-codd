import { Mesh, PlaneGeometry, ShaderMaterial, type Group } from 'three'
import type { Indicator, LampLayout } from '../vehicles/types.ts'

// Светящаяся зона и ореол на плоскости рассеивателя. Кузов перекрывает
// дальнюю пару за счёт обычной проверки глубины. Источники света не нужны.
export function turnSignals(root: Group, anchors: LampLayout) {
  return lenses(root, anchors, 'Indicator')
}

export function runningLights(root: Group, anchors: LampLayout, separateTail = false) {
  const lamps = lenses(root, anchors, 'Running')
  return {
    setNight(on: boolean | number) {
      const night = Number(on)
      // У Poer штатный задний контур плавно заменяет дневную секцию.
      lamps.indicate('both', 0.94 + 0.06 * night)
      for (const { lamp, end } of lamps.lenses) {
        const { width, height } = anchors[end]
        if (separateTail && end === 'rear') {
          lamp.visible = night < 1
          lamp.material.uniforms.power.value = 0.94 * (1 - night)
        }
        const base = end === 'front' ? 0.94 : 0.7
        lamp.scale.set(width * (0.94 + 0.06 * night), height * (base * (1 - night) + night), 1)
      }
    },
    dispose: lamps.dispose,
  }
}

// Пары без задних секций. Повторитель не участвует в расчёте
// двух пятен на асфальте, но включается синхронно с ними.
export function frontPair(
  root: Group,
  front: LampLayout['front'],
  role: 'LowBeam' | 'Fog' | 'Repeater',
) {
  return lenses(root, { front }, role)
}

function lenses(
  root: Group,
  anchors: LampLayout | { front: LampLayout['front']; rear?: never },
  role: 'Indicator' | 'Running' | 'LowBeam' | 'Fog' | 'Repeater',
) {
  const blink = role === 'Indicator' || role === 'Repeater'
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
      roundLens: {
        value: Number(
          !blink && !anchors.rear && anchors.front.height >= anchors.front.width * 0.74,
        ),
      },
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
  const tail = blink || !anchors.rear ? material : material.clone()
  if (tail !== material) tail.uniforms.rear.value = 1
  const lamps: {
    lamp: Mesh<PlaneGeometry, ShaderMaterial>
    side: Indicator
    end: keyof LampLayout
  }[] = []
  for (const end of ['front', 'rear'] as const) {
    const pair = anchors[end]
    if (!pair) continue
    for (const side of ['left', 'right'] as const) {
      const lamp = new Mesh(geometry, end === 'rear' ? tail : material)
      const yaw = end === 'front' ? Math.PI - pair.outward : pair.outward
      lamp.name = role + '_' + end + '_' + side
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
