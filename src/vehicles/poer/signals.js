import * as T from 'three'

// Soft falloff on illuminated lenses. Depth testing prevents flares through the body.
export function signals(scene) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [t, a] of [
    [0, 1],
    [0.1, 0.81],
    [0.22, 0.42],
    [0.46, 0.13],
    [0.71, 0.045],
    [1, 0],
  ])
    grad.addColorStop(t, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const map = new T.CanvasTexture(c)
  // В исходном клипе единая белая накладка одновременно зажигает
  // дальний, ближний и ПТФ. Сохраняем клип для штатных задних огней.
  const combined = scene.getObjectByName('HeadlightsOn_1')
  const visible = combined.visible
  combined.visible = false
  const groups = []
  const material = (color, opacity) =>
    new T.SpriteMaterial({
      map,
      color,
      blending: T.AdditiveBlending,
      opacity,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
  const yellow = material('#ff9a19', 0.95),
    red = material('#ff1810', 0.38)
  function add(name, pos, mat, sx, sy = sx) {
    const light = new T.Sprite(mat)
    light.raycast = () => {}
    light.scale.set(sx, sy, 1)
    light.position.fromArray(pos)
    scene.getObjectByName(name).add(light)
    groups.push(light)
  }
  for (const side of [-1, 1]) {
    add('HeadlightsOn', [0.04 + side * 0.742, 1.059, 2.489], red, 0.41, 0.59)
  }
  for (let i = 0; i < 3; i++) {
    const name = 'BeaconFlash_' + i,
      node = scene.getObjectByName(name)
    // Cluster individual LEDs by location to follow the donor's A/B timing.
    const centroids = []
    node.traverse((obj) => {
      if (!obj.isMesh) return
      const { position, normal } = obj.geometry.attributes
      for (let j = 0; j < position.count; j++) {
        const p = new T.Vector3().fromBufferAttribute(position, j)
        const n = new T.Vector3().fromBufferAttribute(normal, j)
        const item = centroids.find((v) => v.p.distanceTo(p) < 0.18)
        if (item) {
          item.p.lerp(p, 1 / ++item.count)
          item.n.add(n)
        } else centroids.push({ p, n, count: 1 })
      }
    })
    for (const { p, n } of centroids)
      add(name, p.addScaledVector(n.normalize(), 0.026).toArray(), yellow, 0.51, 0.38)
  }
  return () => {
    groups.forEach((o) => o.removeFromParent())
    combined.visible = visible
    yellow.dispose()
    red.dispose()
    map.dispose()
  }
}
