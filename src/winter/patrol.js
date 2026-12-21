import * as T from 'three'
import { parcels, tinsel } from './parcels.js'

// Отдельный кадр в паузе между полными циклами штатного предупреждения.
// Светодиодный шрифт 5 × 7 сохраняет читаемость с общего плана.
function greeting(panel) {
  const font = {
    С: [14, 17, 16, 16, 16, 17, 14],
    Н: [17, 17, 17, 31, 17, 17, 17],
    О: [14, 17, 17, 17, 17, 17, 14],
    В: [30, 17, 17, 30, 17, 17, 30],
    Ы: [17, 17, 17, 29, 19, 19, 29],
    М: [17, 27, 21, 21, 17, 17, 17],
    Г: [31, 16, 16, 16, 16, 16, 16],
    Д: [6, 10, 10, 10, 10, 31, 17],
    '!': [4, 4, 4, 4, 4, 0, 4],
  }
  const bytes = new Uint8Array(64 * 64 * 4)
  function pixel(x, y, white) {
    bytes.set(white ? [216, 247, 255, 255] : [255, 160, 20, 255], ((63 - y) * 64 + x) * 4)
  }
  for (const [text, top] of [
    ['С НОВЫМ', 30],
    ['ГОДОМ!', 42],
  ]) {
    let x = 32 - 3 * text.length
    for (const letter of text) {
      font[letter]?.forEach((bits, y) => {
        for (let i = 0; i < 5; i++) if (bits & (16 >> i)) pixel(x + i, top + y, false)
      })
      x += 6
    }
  }
  for (let i = -9; i <= 9; i++) {
    pixel(32, 16 + i, true)
    for (const s of [-1, 1]) {
      pixel(32 + i, 16 + s * Math.round(i * 0.55), true)
      for (const d of [-1, 1]) {
        if (i >= 0 && i < 4) pixel(32 + d * i, 16 + s * (4 + i), true)
        if (i >= 4 && i < 8) pixel(32 + d * i, 16 + s * 2, true)
        if (i >= 0 && i < 4) pixel(32 + d * 4, 16 + s * (2 + i), true)
      }
    }
  }
  const map = new T.DataTexture(bytes, 64, 64)
  map.colorSpace = T.SRGBColorSpace
  map.needsUpdate = true
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1.02, 1.02),
    new T.MeshBasicMaterial({ map, toneMapped: false }),
  )
  const tile = panel.getObjectByName('LED_00')
  const box = new T.Box3().setFromBufferAttribute(tile.geometry.attributes.position)
  box.getCenter(mesh.position).add(tile.position)
  mesh.position.y -= 0.003
  mesh.rotation.x = Math.PI / 2
  mesh.name = 'WinterGreeting'
  mesh.userData.trim = true
  mesh.raycast = () => {}
  mesh.visible = false
  panel.add(mesh)
  return mesh
}

function mount(car) {
  const id = car.definition.id
  const { luggage, lamps } = parcels(id)
  const message = id === 'poer' && greeting(car.group.getObjectByName('DisplayHinge'))
  car.root.add(luggage, lamps)
  const trim = tinsel(car, lamps.material.uniforms)
  // Сессия сначала снимает модель и освобождает все ресурсы GLB. Сразу
  // отсоединяем экран, чтобы сессия не забрала и временную карту надписи.
  const detach = () => {
    trim.detach()
    if (message) message.removeFromParent()
  }
  car.group.addEventListener('removed', detach)
  let previous = car.clips.Warning?.t
  return {
    frame(dt, { environment, gl, ctrl }) {
      const uniforms = lamps.material.uniforms
      uniforms.height.value = gl.domElement.height
      uniforms.night.value = environment.sample.dusk
      luggage.material.color.setScalar(1 - uniforms.night.value * 0.41)
      uniforms.time.value = ctrl.reducedMotion ? 0 : uniforms.time.value + dt
      if (!message) return
      const { Display, Warning } = car.clips
      if (Display.t !== Display.d) message.visible = false
      else if (Warning.t < previous) message.visible = !message.visible
      previous = Warning.t
    },
    dispose() {
      car.group.removeEventListener('removed', detach)
      detach()
      trim.dispose()
      for (const item of [message, lamps, luggage]) {
        if (!item) continue
        item.removeFromParent()
        item.geometry.dispose()
        item.material.map?.dispose()
        item.material.dispose()
      }
    },
  }
}

export function patrol(ctx) {
  const racks = ['poer', 'moskvich'].map((id) => ({ id }))
  return {
    frame(dt) {
      for (const binding of racks) {
        const car = ctx.vehicles[binding.id]
        if (car !== binding.car) {
          binding.decoration?.dispose()
          binding.car = car
          binding.decoration = car && mount(car)
        }
        binding.decoration?.frame(dt, ctx)
      }
    },
    dispose() {
      for (const binding of racks) binding.decoration?.dispose()
      racks.length = 0
    },
  }
}
