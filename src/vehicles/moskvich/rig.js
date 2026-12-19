import { rollingRig } from '../wheels.ts'
import { steeringWheel } from '../poer/steering.ts'
import { PropertyBinding, Sprite, SpriteMaterial, AdditiveBlending, CanvasTexture } from 'three'

export function moskvichRig(model, chassis) {
  const { scene, animations } = model
  const road = rollingRig(model, chassis)
  const turn = steeringWheel(scene)
  const hubs = ['FL', 'FR'].map((id) => scene.getObjectByName('Steering_' + id))
  const clips = {}
  for (const clip of animations) {
    if (['Wheels', 'Steering'].includes(clip.name)) continue
    const tracks = clip.tracks.map((track) => {
      const { nodeName, propertyName } = PropertyBinding.parseTrackName(track.name)
      const part = scene.getObjectByName(nodeName)
      const keys = track.createInterpolant()
      return (t) => {
        part[propertyName].fromArray(keys.evaluate(t))
        if (propertyName === 'scale') part.visible = part.scale.x > 0.001
      }
    })
    clips[clip.name] = { t: 0, d: clip.duration, tracks }
  }
  function step(dt, active) {
    let moving = false
    for (const [name, on] of [
      ['ChargeDoor', active.charge],
      ['Liftgate', active.cargo],
      ['Beacons', active.lightbar],
    ]) {
      const clip = clips[name]
      const prev = clip.t
      if (name === 'Beacons') {
        clip.t = on ? (clip.t + dt) % clip.d : 0
        if (on) moving = true
      } else clip.t = Math.min(clip.d, Math.max(0, clip.t + (on ? dt : -dt)))
      if (prev !== clip.t) moving = true
      if (prev !== clip.t || dt === 0) for (const track of clip.tracks) track(clip.t)
    }
    return moving
  }
  step(0, {})
  return {
    ...road,
    clips,
    step,
    mount: () => flashLights(scene),
    closed: () => clips.Liftgate.t === 0 && clips.ChargeDoor.t === 0,
    steer(angle) {
      turn(angle)
      for (const hub of hubs) hub.rotation.y = angle
    },
    resetSpin() {
      for (const name of chassis.pivots) scene.getObjectByName(name).rotation.x = 0
    },
    interimView(name) {
      if (name === 'socket' && clips.ChargeDoor.t < clips.ChargeDoor.d) return 'charge'
      if (name === 'kit' && clips.Liftgate.t < clips.Liftgate.d) return 'cargo'
    },
  }
}

const roles = {
  Charge: 'charge',
  Socket: 'socket',
  Lift: 'cargo',
  RescueKit: 'kit',
  Cameras: 'cameras',
  Beam: 'lightbar',
  Windows: 'cabin',
  Cabin: 'cabin',
  Displays: 'cabin',
}
export function actionFor(obj) {
  if (obj.isSprite) return
  for (let o = obj; o; o = o.parent) if (Object.hasOwn(roles, o.name)) return roles[o.name]
}

// Ореол закреплён на том же мигающем узле. Глубина скрывает дальнюю секцию.
function flashLights(scene) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  for (const [p, a] of [
    [0, 1],
    [0.24, 0.55],
    [0.54, 0.15],
    [1, 0],
  ])
    gradient.addColorStop(p, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  const map = new CanvasTexture(canvas)
  const material = new SpriteMaterial({
    map,
    blending: AdditiveBlending,
    transparent: true,
    opacity: 0.93,
    color: 0xff9a0a,
    depthWrite: false,
    toneMapped: false,
  })
  const lights = []
  for (const side of [-1, 1])
    for (const direction of [-1, 1])
      for (const x of [0.18, 0.363]) {
        const sprite = new Sprite(material)
        sprite.raycast = () => {}
        sprite.scale.set(0.31, 0.18, 1)
        sprite.position.set(side * x, 1.77, 0.592 + direction * 0.125)
        scene.getObjectByName(side < 0 ? 'BeaconLeft' : 'BeaconRight').add(sprite)
        lights.push(sprite)
      }
  return () => {
    for (const light of lights) light.removeFromParent()
    material.dispose()
    map.dispose()
  }
}
