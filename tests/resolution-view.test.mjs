import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene, PerspectiveCamera, Vector4 } from 'three'
import { driveViewport } from '../src/rendering/driveViewport.ts'

function setup() {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const view = new Vector4(0, 0, 390, 844)
  const copied = []
  let passes = 0
  let warmups = 0
  let dpr = 1.6
  const gl = {
    domElement: new EventTarget(),
    getPixelRatio: () => dpr,
    getViewport: (out) => out.copy(view),
    setViewport(x, y, w, h) {
      if (x.isVector4) view.copy(x)
      else view.set(x, y, w, h)
    },
    getRenderTarget: () => null,
    setRenderTarget: (target) => assert.equal(target, null),
    autoClear: true,
    info: { autoReset: true },
    copyFramebufferToTexture(texture) {
      copied.push(texture)
      assert.equal(Math.round(view.z * dpr), texture.image.width)
      assert.equal(Math.round(view.w * dpr), texture.image.height)
    },
    render() {
      assert.equal(gl.autoClear, false)
      assert.equal(gl.info.autoReset, false)
      if (view.z === 0 && view.w === 0) warmups++
      else passes++
    },
  }
  const before = scene.onBeforeRender
  const after = scene.onAfterRender
  const viewport = driveViewport(gl, scene, camera)
  assert.equal(warmups, 1)
  assert.deepEqual(view.toArray(), [0, 0, 390, 844])
  function frame(cam = camera, target = null) {
    const saved = view.clone()
    scene.onBeforeRender(gl, scene, cam, target)
    const raster = view.clone().multiplyScalar(dpr).round().toArray().slice(2)
    scene.onAfterRender(gl, scene, cam)
    assert.deepEqual(view, saved)
    assert.equal(gl.autoClear, true)
    assert.equal(gl.info.autoReset, true)
    assert.equal(passes, copied.length)
    return raster
  }
  return {
    gl,
    scene,
    before,
    after,
    view,
    viewport,
    copied,
    frame,
    warmups: () => warmups,
    scale: (v) => (dpr = v),
  }
}

test('Адаптация меняет только область главного прохода и возвращает viewport после кадра', () => {
  const { viewport, frame, copied, scene, before, after } = setup()
  assert.deepEqual(frame(), [624, 1350])
  viewport.limit(1.25)
  assert.deepEqual(frame(new PerspectiveCamera(), {}), [624, 1350])
  assert.equal(copied.length, 0)
  assert.deepEqual(frame(), [487, 1055])
  assert.deepEqual(frame(), [487, 1055])
  assert.equal(copied[0], copied[1])
  viewport.limit(1.6)
  assert.deepEqual(frame(), [624, 1350])
  assert.equal(copied.length, 2)
  viewport.dispose()
  assert.equal(scene.onBeforeRender, before)
  assert.equal(scene.onAfterRender, after)
})

test('Поворот, смена DPR и стоянка освобождают прежнюю текстуру, при DPR 1 копии нет', () => {
  const { viewport, frame, copied, view, scale } = setup()
  viewport.limit(1.1)
  assert.deepEqual(frame(), [429, 928])
  let disposed = 0
  copied[0].addEventListener('dispose', () => disposed++)
  view.set(0, 0, 844, 390)
  assert.deepEqual(frame(), [928, 429])
  assert.equal(disposed, 1)
  copied[1].addEventListener('dispose', () => disposed++)
  viewport.limit(1.6)
  frame()
  assert.equal(disposed, 2)
  scale(1)
  viewport.limit(1.1)
  assert.deepEqual(frame(), [844, 390])
  assert.equal(copied.length, 2)
  viewport.dispose()
})

test('Отражение пропускает масштабирование, сбой копирования или вывода не оставляет малый viewport', () => {
  const { gl, viewport, copied, view, frame } = setup()
  viewport.limit(1.25)
  frame()
  const original = view.clone()
  const target = {}
  gl.getRenderTarget = () => target
  frame(new PerspectiveCamera(), target)
  assert.equal(copied.length, 1)
  gl.getRenderTarget = () => null
  for (const method of ['copyFramebufferToTexture', 'render']) {
    const saved = gl[method]
    gl[method] = () => {
      throw new Error('test')
    }
    assert.throws(() => frame(), /test/)
    assert.deepEqual(view, original)
    assert.equal(gl.autoClear, true)
    assert.equal(gl.info.autoReset, true)
    gl[method] = saved
  }
  let released = 0
  copied[0].addEventListener('dispose', () => released++)
  viewport.dispose()
  assert.equal(released, 1)
})

test('Восстановление контекста повторяет подготовку до смены качества, демонтаж снимает подписку', () => {
  const { gl, viewport, warmups, frame, copied } = setup()
  const restored = () => gl.domElement.dispatchEvent(new Event('webglcontextrestored'))
  viewport.limit(1.25)
  frame()
  let disposed = 0
  copied[0].addEventListener('dispose', () => disposed++)
  gl.domElement.dispatchEvent(new Event('webglcontextlost'))
  assert.equal(disposed, 1)
  restored()
  assert.equal(warmups(), 2)
  assert.deepEqual(frame(), [487, 1055])
  assert.notEqual(copied[0], copied[1])
  viewport.dispose()
  restored()
  assert.equal(warmups(), 2)
})
