import { daylight } from '../simulation/conditions.ts'
import { twilight } from '../world/twilight.js'
import { beads, paintProfile, paintRain } from './paintRain.js'
import { roadCoating, roadReflection } from './roadReflection.js'
import { materialHooks } from './materialHooks.ts'
import { compileVisible } from './prepareVehicle.ts'
import * as T from 'three'
import { random } from '../world/surfaces.js'
import { haze } from '../world/route.js'

// Панорама без дневного солнца. У горизонта — рассеянный свет города.
function nightSky() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const g = canvas.getContext('2d')
  const sky = g.createLinearGradient(0, 0, 0, 270)
  for (const [stop, color] of [
    [0, '#060d20'],
    [0.6, '#0e1c39'],
    [0.82, '#1b345a'],
    [0.93, '#3b5272'],
    [0.96, '#695566'],
    [1, '#17243a'],
  ])
    sky.addColorStop(stop, color)
  g.fillStyle = sky
  g.fillRect(0, 0, 1024, 512)
  const r = random(71)
  for (let i = 0; i < 560; i++) {
    const y = 55 + r() * 178
    g.fillStyle = 'rgba(202,224,255,' + r() * (1 - y / 245) + ')'
    g.fillRect(r() * 1024, y, 1, 1)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.mapping = T.EquirectangularReflectionMapping
  return map
}

// Вместо фона Three — тот же куб без параллакса. Обе панорамы читаются
// напрямую, промежуточный фон виден и в локальных отражениях.
function skyBox(sky, stars) {
  const mesh = new T.Mesh(
    new T.BoxGeometry(),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        dayMap: { value: sky },
        nightMap: { value: stars },
        phase: { value: 0 },
        clouds: { value: 0 },
        gold: { value: 0 },
        solar: { value: new T.Vector3() },
        rotationY: { value: new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationY(-1.19)) },
      },
      vertexShader: T.ShaderLib.backgroundCube.vertexShader,
      fragmentShader: `
      #include <common>
      #include <dithering_pars_fragment>
      varying vec3 vWorldDirection;
      uniform sampler2D dayMap,nightMap;
      uniform mat3 rotationY;
      ${twilight}
      void main(){
        vec3 ray=normalize(vWorldDirection);
        vec2 uv=equirectUv(rotationY*ray);
        vec3 day=texture2D(dayMap,uv).rgb*1.71;
        vec3 night=texture2D(nightMap,uv).rgb;
        gl_FragColor=vec4(skyLight(ray,day,night),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <dithering_fragment>
      }`,
      dithering: true,
    }),
  )
  mesh.name = 'Небо'
  mesh.frustumCulled = false
  mesh.renderOrder = 100
  mesh.onBeforeRender = (_, __, camera) => mesh.matrixWorld.copyPosition(camera.matrixWorld)
  mesh.raycast = () => {}
  return mesh
}

// В Three r187 PMREM — куб с уровнями шероховатости. Интерполируем
// уже отфильтрованные выборки, не вызывая повторную фильтрацию при каждом шаге.
const environmentShader = T.ShaderChunk.envmap_physical_pars_fragment.replaceAll(
  'textureLod( envMap,',
  'sampleSky(',
)
export function lighting(gl, scene, models, sky, fill, key, road) {
  const stars = nightSky()
  const box = skyBox(sky, stars)
  scene.add(box)
  const uniforms = box.material.uniforms
  const hooks = materialHooks()
  const mix = { value: 0 },
    filtered = { value: null },
    sharp = { value: null }
  const blend = {
    skyMix: mix,
    nightProbe: filtered,
    nightReflection: sharp,
    amber: uniforms.gold,
    overcast: uniforms.clouds,
  }
  let beadMap
  const { paintLight } = road
  const drops = {
    get value() {
      return paintLight.wet.value > 0 ? (beadMap ??= beads()) : null
    },
  }
  function decorate(root, idVehicle) {
    return hooks.apply((capture) =>
      root.traverse(({ material: mat }) => {
        if (!mat?.isMeshStandardMaterial || !capture(mat)) return
        const before = mat.onBeforeCompile,
          id = mat.customProgramCacheKey()
        const profile = paintProfile(mat.name)
        const coat = roadCoating(mat.name, idVehicle)
        const side = coat === 'glass' && mat.name !== 'MAN • Панорамное стекло'
        mat.customProgramCacheKey = () =>
          id +
          (profile ? '-sky-' + profile : '-sky') +
          (coat ? '-road-' + coat + (side ? '-side' : '') : '') +
          (idVehicle && paintLight.snow?.receives(idVehicle, mat.name) ? '-snow-' + idVehicle : '')
        mat.onBeforeCompile = function (shader, renderer) {
          before.call(this, shader, renderer)
          if (coat) roadReflection(shader, paintLight.mirrors, coat, side)
          if (profile) paintRain(shader, paintLight, drops, profile)
          if (idVehicle && paintLight.snow?.receives(idVehicle, mat.name))
            paintLight.snow(shader, idVehicle, mat.name)
          Object.assign(shader.uniforms, blend)
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <envmap_physical_pars_fragment>',
            `
          uniform float skyMix, amber, overcast;
          uniform samplerCube nightProbe,nightReflection;
          #ifdef USE_ENVMAP
          vec4 sampleSky(vec3 ray,float lod) {
            vec4 value=textureLod(envMap,ray,lod);
            if(skyMix>0.) value=mix(value,textureLod(nightProbe,ray,lod),skyMix);
            value.rgb*=mix(vec3(1.),vec3(.88,.73,.60),amber);
            value.rgb=mix(value.rgb,min(value.rgb,vec3(.94,.99,1.1))*vec3(.65,.75,.86),overcast);
            return value;
          }
          #endif
          ${environmentShader}
        `,
          )
        }
        mat.needsUpdate = true
      }),
    )
  }
  decorate(road.world)
  scene.fog = new T.FogExp2(haze, 0.00835)
  const tint = new T.Color()
  function paint(sample) {
    const { phase, gold, dusk, shadowFade, sun, cover = 0 } = sample
    road.illuminate(sample)
    uniforms.phase.value = phase
    uniforms.clouds.value = sample.clouds ?? 0
    uniforms.gold.value = gold
    uniforms.solar.value.fromArray(sun).normalize()
    const blue = T.MathUtils.smoothstep(phase, 0.5, 0.88)
    scene.fog.color
      .set(haze)
      .lerp(tint.set('#f5a074'), T.MathUtils.smoothstep(phase, 0.08, 0.51))
      .lerp(tint.set('#23334c'), Math.sqrt(blue))
    scene.fog.density = 0.00835 + 0.00115 * dusk - 0.0015 * gold
    fill.color.set('#e1efff').lerp(tint.set('#9ebfff'), dusk)
    fill.groundColor.set('#b1a99a').lerp(tint.set('#89776e'), dusk)
    fill.intensity = 0.52 - 0.2 * dusk
    // Ниже горизонта прямой свет гаснет. Холодный ночной источник
    // поднимается только после затухания, в исходном азимуте.
    const moon = T.MathUtils.smoothstep(phase, 0.61, 0.8)
    // В пасмурную погоду и под ночными фонарями тень ближе к днищу.
    const overhead = cover + moon * (1 - cover)
    const side = 1 - 0.84 * overhead
    key.position
      .set(sun[0] * side, Math.max(0.5, sun[1]) * (1 - overhead) + 7.44 * overhead, sun[2] * side)
      .setLength(key.shadow.camera.top + 2)
      .add(key.target.position)
    key.color.set('#fff1d9').lerp(tint.set('#ff9a4d'), gold).lerp(tint.set('#cedeff'), moon)
    key.intensity = 2.68 * (1 - T.MathUtils.smoothstep(phase, 0.32, 0.61)) + 0.54 * moon
    key.shadow.intensity = (1 - 0.65 * shadowFade) * (1 - 0.55 * cover)
    if (cover) {
      scene.fog.color.lerp(tint.set('#a2b3c4').multiplyScalar(1 - 0.9 * blue), cover)
      scene.fog.density += 0.004 * cover
      fill.groundColor.lerp(tint.set('#8493a3'), cover)
      fill.intensity += (0.53 - 0.29 * dusk) * cover
      key.color.lerp(tint.set('#c7ddff'), cover)
      key.intensity *= 1 - (0.81 - 0.3 * dusk) * cover
    }
  }
  let dayCube, nightCube, pmrem
  function capture(night, cube = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType })) {
    paint(daylight(Number(night)))
    scene.environment = night ? stars : sky
    scene.environmentRotation.y = 1.19
    scene.environmentIntensity = night ? 0.41 : 0.78
    mix.value = 0
    const probe = new T.CubeCamera(0.11, 295, cube)
    const visible = models.visible
    models.visible = false
    try {
      probe.position.set(0, 1.36, 0)
      probe.update(gl, scene)
    } finally {
      models.visible = visible
      scene.environmentRotation.y = 0
    }
    return cube
  }
  function apply(sample, rebuild = false) {
    // У каждой новой текстуры окружения свой кэш PMREM в WebGLEnvironments.
    // При смене сезона обновляем прежние цели и их уровни шероховатости.
    if (!dayCube || rebuild) dayCube = capture(false, dayCube)
    if ((sample.phase > 0 && !nightCube) || (rebuild && nightCube)) {
      nightCube = capture(true, nightCube)
      sharp.value = nightCube.texture
      const generator = new T.PMREMGenerator(gl)
      pmrem = generator.fromCubemap(sharp.value, pmrem)
      generator.dispose()
      filtered.value = pmrem.texture
    }
    paint(sample)
    mix.value = sample.dusk
    scene.environment = dayCube.texture
    scene.environmentIntensity = 1.15 - 0.3 * sample.dusk
  }
  return {
    apply,
    prepare(camera) {
      // Куб отражений использует линейный вывод, обычный экран — sRGB.
      const target = gl.getRenderTarget()
      const probe = new T.WebGLCubeRenderTarget(1, { type: T.HalfFloatType })
      scene.environment = sky
      try {
        gl.setRenderTarget(probe)
        return compileVisible(gl, camera, scene, road.world)
      } finally {
        gl.setRenderTarget(target)
        probe.dispose()
      }
    },
    decorate,
    rebuild(sample) {
      apply(sample, true)
    },
    restore(sample) {
      // Цели прежнего контекста уже освобождены драйвером.
      dayCube = nightCube = pmrem = undefined
      sharp.value = filtered.value = null
      apply(sample)
    },
    dispose() {
      hooks.restore()
      scene.environment = scene.fog = null
      box.removeFromParent()
      box.geometry.dispose()
      box.material.dispose()
      dayCube?.dispose()
      nightCube?.dispose()
      pmrem?.dispose()
      beadMap?.dispose()
      stars.dispose()
    },
  }
}
