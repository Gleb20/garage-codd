import {
  type Camera,
  FramebufferTexture,
  LinearFilter,
  type Scene,
  ShaderMaterial,
  UniformsUtils,
  Vector4,
  type WebGLRenderer,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { CopyShader } from 'three/addons/shaders/CopyShader.js'
import { fullDpr } from './resolution.ts'

// Плотность Canvas остаётся под управлением R3F. Пока дорог основной
// проход, рисуем его в части экрана и растягиваем готовые цвета на весь кадр.
export function driveViewport(gl: WebGLRenderer, scene: Scene, camera: Camera) {
  const before = scene.onBeforeRender
  const after = scene.onAfterRender
  const saved = new Vector4()
  const material = new ShaderMaterial({
    ...CopyShader,
    uniforms: UniformsUtils.clone(CopyShader.uniforms),
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  })
  const quad = new FullScreenQuad(material)
  let texture: FramebufferTexture | undefined
  let cap = fullDpr

  function present() {
    const { autoClear, info } = gl
    const { autoReset } = info
    try {
      // Второй проход прибавляется к работе сцены в этом же кадре.
      gl.autoClear = false
      info.autoReset = false
      quad.render(gl)
    } finally {
      gl.autoClear = autoClear
      info.autoReset = autoReset
    }
  }
  // Инициализируем программу и привязки геометрии до старта движения.
  // В нулевом viewport кадр на экране не меняется.
  function warm() {
    gl.getViewport(saved)
    try {
      gl.setViewport(0, 0, 0, 0)
      present()
    } finally {
      gl.setViewport(saved)
    }
  }
  warm()
  // Освобождаем ресурс пока он принадлежит старому контексту.
  // После восстановления его нельзя удалять при повороте или стоянке.
  gl.domElement.addEventListener('webglcontextlost', release)
  gl.domElement.addEventListener('webglcontextrestored', warm)

  function release() {
    texture?.dispose()
    texture = undefined
    material.uniforms.tDiffuse.value = null
  }

  const begin: Scene['onBeforeRender'] = function (this: Scene, ...args) {
    before.apply(this, args)
    if (args[0] !== gl || args[2] !== camera || gl.getRenderTarget()) return
    const ratio = gl.getPixelRatio()
    if (cap >= ratio) {
      if (texture) release()
      return
    }
    gl.getViewport(saved)
    const w = Math.max(1, Math.floor(saved.z * cap))
    const h = Math.max(1, Math.floor(saved.w * cap))
    if (texture?.image.width !== w || texture.image.height !== h) {
      release()
      texture = new FramebufferTexture(w, h)
      texture.minFilter = texture.magFilter = LinearFilter
      material.uniforms.tDiffuse.value = texture
    }
    // Three округляет при setViewport и отбрасывает дробь после прохода теней.
    // Держим обе операции в одном пикселе независимо от погрешности деления.
    gl.setViewport(0, 0, (w + 0.25) / ratio, (h + 0.25) / ratio)
  }
  const end: Scene['onAfterRender'] = function (this: Scene, ...args) {
    if (texture && args[0] === gl && args[2] === camera && !gl.getRenderTarget()) {
      try {
        gl.copyFramebufferToTexture(texture)
      } finally {
        gl.setViewport(saved)
        // После теней физический размер экрана равен floor(CSS × DPR).
        gl.setRenderTarget(null)
      }
      present()
    }
    after.apply(this, args)
  }
  scene.onBeforeRender = begin
  scene.onAfterRender = end
  return {
    limit(value: number) {
      cap = value
    },
    dispose() {
      gl.domElement.removeEventListener('webglcontextlost', release)
      gl.domElement.removeEventListener('webglcontextrestored', warm)
      if (scene.onBeforeRender === begin) scene.onBeforeRender = before
      if (scene.onAfterRender === end) scene.onAfterRender = after
      release()
      material.dispose()
      quad.dispose()
    },
  }
}
