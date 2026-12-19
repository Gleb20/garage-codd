import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { vehicleById } from '../../src/vehicles/registry.ts'
import { loadFleet } from '../../src/vehicles/loadFleet.ts'
import { prepare, shadeFloor } from '../../src/rendering/vehicleEffects.js'

export async function render(id) {
  const { group, length, height, width, mount } = await loadFleet(vehicleById[id])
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
  scene.add(
    light,
    rim,
    prepare(group, length, height, width, shadeFloor(id === 'moto', id === 'velo')).root,
  )

  const gl = new T.WebGLRenderer({ antialias: true })
  gl.toneMapping = T.NeutralToneMapping
  gl.shadowMap.enabled = true
  gl.shadowMap.type = T.PCFShadowMap
  gl.setSize(1920, 1152)
  const camera = new T.PerspectiveCamera(18, 5 / 3, 0.1, 60)
  camera.position.set(-1.75, 0.67, -1.41).multiplyScalar(length)
  if (id === 'moto' || id === 'velo') camera.position.multiplyScalar(1.19)
  camera.lookAt(0, height * (id === 'moto' ? 0.482 : 0.43), 0)
  gl.render(scene, camera)
  return gl.domElement.toDataURL()
}
