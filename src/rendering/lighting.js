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

// Отфильтрованное окружение запоминаем отдельно для каждого режима.
// Чёткие локальные отражения обновляются в reflections.js.
export function lighting(gl, scene, models, sky, fill, key) {
  const cubes = new Map()
  let stars
  scene.backgroundRotation.y = 1.19
  scene.fog = new T.FogExp2(haze, 0.00835)
  function apply(night) {
    if (night) stars ??= nightSky()
    scene.background = night ? stars : sky
    scene.backgroundIntensity = night ? 1 : 1.71
    scene.fog.color.set(night ? '#23334c' : haze)
    scene.fog.density = night ? 0.0095 : 0.00835
    fill.color.set(night ? '#9ebfff' : '#e1efff')
    fill.groundColor.set(night ? '#89776e' : '#b1a99a')
    fill.intensity = night ? 0.32 : 0.52
    key.color.set(night ? '#cedeff' : '#fff1d9')
    key.intensity = night ? 0.54 : 2.68
    key.shadow.intensity = night ? 0.35 : 1
    if (!cubes.has(night)) {
      const cube = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType })
      cubes.set(night, cube)
      scene.environment = scene.background
      scene.environmentRotation.y = 1.19
      scene.environmentIntensity = night ? 0.41 : 0.78
      const probe = new T.CubeCamera(0.11, 295, cube)
      const visible = models.visible
      models.visible = false
      try {
        probe.position.set(0, 1.36, 0)
        probe.update(gl, scene)
      } finally {
        models.visible = visible
      }
    }
    scene.environment = cubes.get(night).texture
    scene.environmentRotation.set(0, 0, 0)
    scene.environmentIntensity = night ? 0.85 : 1.15
  }
  return {
    apply,
    restore(night) {
      // Драйвер уже освободил цели при потере контекста. Удалять их
      // старые дескрипторы из нового контекста нельзя.
      cubes.clear()
      apply(night)
    },
    dispose() {
      scene.background = scene.environment = scene.fog = null
      for (const cube of cubes.values()) cube.dispose()
      stars?.dispose()
    },
  }
}
