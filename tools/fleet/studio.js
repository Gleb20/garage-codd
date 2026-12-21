import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { vehicleById } from '../../src/vehicles/registry.ts'
import { loadFleet } from '../../src/vehicles/loadFleet.ts'
import { patrol } from '../../src/winter/patrol.js'
import { garlands } from '../../src/winter/garlands.js'
import { curtains } from '../../src/winter/curtains.js'

export async function render(id) {
  const car = await loadFleet(vehicleById[id])
  const { group, length, height, width, mount } = car
  mount?.(group)
  const scene = new T.Scene()
  scene.environment = await new HDRLoader().loadAsync('/studio.hdr')
  scene.environment.mapping = T.EquirectangularReflectionMapping
  scene.environmentIntensity = 0.64
  scene.environmentRotation.y = 1.25
  scene.background = new T.Color('#303a44')
  const light = new T.DirectionalLight(0xfffaf4, 1.8)
  light.position.set(-4, 6, -3)
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  light.shadow.normalBias = 0.008
  const rim = new T.DirectionalLight(0xd3eaff, 2)
  rim.position.set(1, 3, 5)
  const root = new T.Group()
  const floor = new T.Mesh(
    new T.PlaneGeometry((4 * width) / 2.05, (8 * length) / 5.31),
    new T.MeshBasicMaterial({
      transparent: true,
      map: shadeFloor(id === 'moto', id === 'velo'),
      depthWrite: false,
      toneMapped: false,
    }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.001
  scene.add(light, rim, root.add(group, floor))

  const gl = new T.WebGLRenderer({ antialias: true })
  gl.toneMapping = T.NeutralToneMapping
  gl.shadowMap.enabled = true
  gl.shadowMap.type = T.PCFShadowMap
  gl.setSize(1920, 1152)
  const camera = new T.PerspectiveCamera(18, 5 / 3, 0.1, 60)
  camera.position.set(-1.75, 0.67, -1.41).multiplyScalar(length)
  if (id === 'moto' || id === 'velo') camera.position.multiplyScalar(1.19)
  camera.lookAt(0, height * (id === 'moto' ? 0.482 : 0.43), 0)
  function capture() {
    gl.render(scene, camera)
    return gl.domElement.toDataURL()
  }

  // Два сезона снимаем одной камерой. Приглушаем заполняющий свет,
  // сохраняя контровой блик и тёплые огни штатного декора.
  const standard = capture()
  scene.environmentIntensity = 0.34
  light.intensity = 0.68
  rim.intensity = id === 'velo' || id === 'moto' ? 5 : 2.8
  scene.background.set('#26394e')
  const ctx = {
    gl,
    vehicles: { [id]: { ...car, root } },
    environment: { sample: { dusk: 1 } },
    ctrl: { reducedMotion: true },
  }
  const decorations = [patrol(ctx), garlands(ctx), curtains(ctx)]
  for (const layer of decorations) layer.frame(0)
  if (!root.getObjectByName('WinterTinsel') && !root.getObjectByName('WinterBulbs'))
    throw new Error('В зимней миниатюре нет гирлянд на модели ' + id)
  const winter = capture()
  for (const layer of decorations) layer.dispose()
  return { standard, winter }
}

// У статичных миниатюр нет асфальта, принимающего динамическую тень.
// Мягкая подложка для однотонного фона остаётся только в этой студии.
function shadeFloor(twoWheels = false, bicycle = false) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 1024
  const ctx = c.getContext('2d')
  function oval(x, y, w, h, opacity) {
    ctx.save()
    ctx.translate((x / 4) * 512 + 256, (y / 8) * 1024 + 512)
    ctx.scale(w * 128, h * 128)
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    gr.addColorStop(0, 'rgba(0,0,0,' + opacity + ')')
    gr.addColorStop(0.52, 'rgba(0,0,0,' + opacity * 0.69 + ')')
    gr.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gr
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  if (bicycle) {
    oval(0, 0.1, 0.64, 3.65, 0.38)
    for (const z of [-1.65, 1.65]) {
      oval(0, z, 0.36, 0.69, 0.45)
      oval(0, z, 0.122, 0.29, 1)
    }
    return new T.CanvasTexture(c)
  }
  if (twoWheels) {
    oval(0, 0.16, 1.18, 3.72, 0.74)
    for (const z of [-1.746, 1.746]) {
      oval(0, z, 0.65, 0.93, 0.57)
      oval(0, z, 0.204, 0.366, 1)
    }
    return new T.CanvasTexture(c)
  }
  oval(0, 0.15, 1.67, 3.85, 0.78)
  for (const z of [-1.57, 1.57]) {
    oval(0, z, 1.27, 1.54, 0.46)
    for (const x of [-0.8, 0.8]) {
      oval(x, z, 0.45, 0.68, 0.72)
      oval(x, z, 0.232, 0.235, 1)
    }
  }
  return new T.CanvasTexture(c)
}
