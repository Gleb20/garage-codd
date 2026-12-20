import * as T from 'three'
import { facade } from './surfaces.js'

// Плита уходит целиком. Отсчёт от её центра, независимо от поворота камеры,
// положения фасада внутри плиты и текущего начала координат на кольце.
export const tileRadius = 366

export function estateMaterials(solid, owned) {
  const air = { value: 0 }
  const cover = { value: 0 }
  const dusk = { value: 0 }
  const windows = { value: 0 }
  const maps = []
  function perspective(mat, lit) {
    // Небо уже нарисовано. Оставляем запись глубины для непрозрачных
    // граней дома, плавно открываем фон только на дальнем плане.
    mat.name = lit ? 'Жилые дома · фасады' : 'Жилые дома · крыши и рёбра'
    mat.transparent = true
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { air, cover, dusk, windows })
      const common = /* glsl */ `
        uniform float air, cover, dusk;
        varying float visibility;
        #ifdef USE_MAP
          varying float apartment;
        #endif
      `
      shader.vertexShader =
        common +
        shader.vertexShader.replace(
          '#include <fog_vertex>',
          /* glsl */ `
          #include <fog_vertex>
          #ifdef USE_MAP
            apartment = fract(dot(instanceMatrix[3].xz, vec2(.271,.82)));
          #endif
          float range = length(mvPosition.xyz);
          float tile = abs(modelMatrix[3].z);
          visibility = 1. - smoothstep(280., ${tileRadius}.0, tile);
          visibility *= 1. - air * smoothstep(248., 408., range);
          #ifdef USE_FOG
            float height = (instanceMatrix * vec4(transformed,1.)).y;
            float upper = smoothstep(1.,32.,height);
            float day = vFogDepth;
            #ifdef USE_MAP
              day *= 1. - .32 * upper * (1. - smoothstep(225.,300.,vFogDepth));
            #endif
            // В дождь плотность FogExp2 растёт. Сохраняем более плотный
            // приземный слой и часть контраста на верхних этажах.
            float scale = mix(.58, .32, upper) * (1. - .21 * cover);
            vFogDepth = mix(day, range * scale, air);
          #endif
        `,
        )
      shader.fragmentShader =
        common +
        shader.fragmentShader.replace(
          '#include <fog_fragment>',
          /* glsl */ `
          #include <fog_fragment>
          #ifdef USE_FOG
            vec3 cool = mix(vec3(.86,.95,1.04),vec3(.69,.87,1.02),dusk);
            gl_FragColor.rgb += fogColor * (cool - 1.) * air * fogFactor;
          #endif
          gl_FragColor.a *= visibility;
        `,
        )
      if (!lit) return
      shader.uniforms.lit = lit
      shader.fragmentShader =
        'uniform sampler2D lit; uniform float windows;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          /* glsl */ `
          vec3 wall = texture2D(map,vMapUv).rgb;
          if(dusk>0.) {
            vec3 evening = texture2D(lit,vMapUv).rgb;
            vec2 cell = floor(vMapUv*8.);
            float order = fract(dot(cell,vec2(.377,.719)));
            float lamp = smoothstep(.04,.31,max(evening.r,evening.g));
            float blend = mix(dusk,smoothstep(.78*order,.78*order+.22,windows),lamp);
            // Выбор квартиры привязан к ячейке, включая повтор атласа по высоте.
            float bright = smoothstep(.48,.75,fract(apartment+dot(cell,vec2(.733,.319))));
            evening *= mix(vec3(.73,.88,1.03),vec3(.08+1.6*bright),lamp);
            wall = mix(wall,evening,blend);
          }
          diffuseColor.rgb *= wall;
        `,
        )
    }
    return mat
  }
  const walls = [0, 1, 2, 3].map((i) => {
    const map = facade(i)
    map.repeat.set(1, i === 3 ? 3 : 2)
    owned.push(map)
    const lit = { value: null }
    maps.push(lit)
    return perspective(new T.MeshBasicMaterial({ map }), lit)
  })
  return {
    walls,
    roof: perspective(solid.clone()),
    illuminate(sample) {
      cover.value = sample.cover ?? 0
      dusk.value = sample.dusk
      air.value = dusk.value + (1 - dusk.value) * 0.68 * sample.gold
      windows.value = sample.windows
      for (const [i, mat] of walls.entries()) {
        if (dusk.value > 0 && !maps[i].value) {
          maps[i].value = facade(i, true)
          owned.push(maps[i].value)
        }
        mat.color.setScalar(1 - cover.value * 0.23 * (1 - dusk.value))
      }
    },
  }
}
