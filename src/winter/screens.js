import * as T from 'three'

export function greeting(w) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 74
  const g = c.getContext('2d')
  g.fillStyle = '#153654'
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = '#fff3cb'
  g.font = 'bold 44px Arial'
  g.textAlign = 'center'
  g.fillText('С НОВЫМ ГОДОМ!', 256, 54)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  const strip = new T.Mesh(
    new T.PlaneGeometry(w, (w * 74) / 512),
    new T.MeshBasicMaterial({ map, toneMapped: false }),
  )
  strip.name = 'WinterScreen'
  strip.userData.trim = true
  strip.raycast = () => {}
  return strip
}

// Узкая строка на дополнительном дисплее. Приборы и навигация открыты.
// Координаты плоскостей совпадают с генераторами в tools/moskvich и tools/kater.
export function screens({ vehicles, road }) {
  const panels = road.billboard.boards.map(({ root }) => {
    const banner = greeting(1.92)
    banner.position.set(0, -1.685, 0.103)
    root.add(banner)
    return banner
  })
  const slots = ['moskvich', 'kater'].map((id) => ({ id }))
  function free(panel) {
    panel.removeFromParent()
    panel.material.map.dispose()
    panel.material.dispose()
    panel.geometry.dispose()
  }
  function bind(car, id) {
    const boat = id === 'kater'
    const panel = greeting(boat ? 0.205 : 0.253)
    if (boat) {
      panel.rotation.set(0.13, 0.62, 0)
      panel.position.set(-0.964, 2.4, -2.788)
      panel.translateY(0.044).translateZ(0.017)
    } else {
      panel.rotation.x = -0.101
      panel.position.set(0.004, 1.063, -0.581)
      panel.translateY(0.037).translateZ(0.0106)
    }
    const detach = () => panel.removeFromParent()
    car.group.add(panel)
    car.group.addEventListener('removed', detach)
    return () => {
      car.group.removeEventListener('removed', detach)
      free(panel)
    }
  }
  return {
    frame() {
      for (const binding of slots) {
        const car = vehicles[binding.id]
        if (binding.car === car) continue
        binding.release?.()
        binding.car = car
        binding.release = car && bind(car, binding.id)
      }
    },
    dispose() {
      for (const binding of slots) binding.release?.()
      panels.forEach(free)
      slots.length = panels.length = 0
    },
  }
}
