import {
  Group,
  type Camera,
  type Material,
  type Mesh,
  type Object3D,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three'

// Оставляем старую машину в движении. Между тяжёлыми шагами даём браузеру
// вывести очередной кадр. Программы готовятся с освещением целевой сцены.
const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))

// compileAsync обходит даже скрытые механизмы и сектора через traverse.
// Ограничиваем обход текущим кадром, не меняя родителей объектов и набор света.
export function compileVisible(gl: WebGLRenderer, camera: Camera, scene: Scene, root: Object3D) {
  const pass = new Group()
  pass.traverse = root.traverseVisible.bind(root)
  return gl.compileAsync(pass, camera, scene)
}

export function vehicleMaps(root: Object3D) {
  const maps = new Set<Texture>()
  const materials = new Set<Material>()
  for (const child of root.children)
    child.traverseVisible((node) => {
      const material = (node as Mesh).material
      if (!material) return
      for (const mat of Array.isArray(material) ? material : [material]) {
        if (materials.has(mat) || !mat.visible) continue
        materials.add(mat)
        for (const value of Object.values(mat)) {
          const map = value as Texture | null
          if (map?.isTexture && !map.isRenderTargetTexture && map.image) maps.add(map)
        }
      }
    })
  return maps
}

export async function prepareVehicle(
  gl: WebGLRenderer,
  camera: Camera,
  scene: Scene,
  root: Object3D,
  current: () => boolean,
  mark: (phase: string) => void,
) {
  await frame()
  if (!current()) return
  mark('compile-start')
  // Корень пока невидим. Собираем только видимые поддеревья, без скрытых
  // состояний механизмов и без повторной инициализации общих карт среды.
  const maps = vehicleMaps(root)
  await gl.compileAsync(root, camera, scene)
  if (!current()) return
  mark('compile-end')
  mark('upload-start')
  let start = performance.now()
  for (const map of maps) {
    if (performance.now() - start > 2) {
      await frame()
      if (!current()) return
      start = performance.now()
    }
    gl.initTexture(map)
  }
  mark('upload-end')
}
