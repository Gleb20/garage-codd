import { MathUtils, PropertyBinding } from 'three'
const loop = ['Warning', 'Beacons']
// The GLB is the only source of articulation. Sample its authored tracks in either direction.
export function pickupRig({ scene, animations }, radius = 0.386) {
  const clips = {}
  for (const clip of animations) {
    const tracks = clip.tracks.map((track) => {
      const bind = PropertyBinding.parseTrackName(track.name)
      const node = scene.getObjectByName(bind.nodeName)
      const prop = node[bind.propertyName],
        sample = track.createInterpolant()
      return (time) => {
        prop.fromArray(sample.evaluate(time))
        if (bind.propertyName === 'scale') node.visible = prop.x > 0.001
      }
    })
    clips[clip.name] = { t: 0, d: clip.duration, tracks }
  }
  // Через заднюю дверь видны и лоток, и боковые полки.
  // Обе группы остаются в сцене до фактического закрытия последнего проёма.
  const inside = ['TrayEquipment', 'EquipmentShelves'].map((name) => scene.getObjectByName(name))
  let moving = false
  const motion = (name, dt, on) => {
    const clip = clips[name]
    if (!clip) return
    if (clip.active === false && !on && clip.t === 0) return
    clip.active = !!on
    const prev = clip.t
    if (loop.includes(name)) {
      if (on) clip.t = (clip.t + dt) % clip.d
      else {
        for (const track of clip.tracks) track(clip.d)
        clip.t = 0
        return
      }
    } else clip.t = MathUtils.clamp(clip.t + (on ? dt : -dt), 0, clip.d)
    if (clip.t !== prev || (on && loop.includes(name))) moving = true
    for (const track of clip.tracks) track(clip.t)
  }
  const open = (name) => clips[name].t >= clips[name].d - 0.0001
  const shut = (name) => clips[name].t <= 0.0001
  const step = (dt, on) => {
    moving = false
    const load = on.cargo || on.tools
    motion('Hatch', dt, load || !shut('Tailgate'))
    motion('Tailgate', dt, (load && open('Hatch')) || !shut('Tray'))
    motion('Tray', dt, load && open('Tailgate'))
    motion('SideLeft', dt, on.left)
    motion('SideRight', dt, on.right)
    const exposed = !shut('Hatch') || !shut('SideLeft') || !shut('SideRight')
    for (const node of inside) node.visible = exposed
    motion('Display', dt, on.display)
    motion('Warning', dt, on.display && clips.Display.t > 0.46)
    motion('Beacons', dt, on.beacon)
    return moving
  }
  step(0, {})
  function roll(meters) {
    const wheels = clips.Wheels
    wheels.t = (wheels.t + (meters * wheels.d) / (Math.PI * 2 * radius)) % wheels.d
    for (const track of wheels.tracks) track(wheels.t)
  }
  function setNight(on) {
    const clip = clips.Headlights
    clip.t = on ? clip.d : 0
    for (const track of clip.tracks) track(clip.t)
  }
  setNight(false)
  const closed = () => ['Hatch', 'Tailgate', 'Tray', 'SideRight', 'SideLeft', 'Display'].every(shut)
  return {
    setNight,
    step,
    clips,
    roll,
    closed,
    interimView(name) {
      if (name === 'cones' && !open('Tray')) return 'cargo'
      if (name === 'meter' && !open('SideRight')) return 'right'
    },
    resetSpin() {
      if (!clips.Wheels) return
      clips.Wheels.t = 0
      for (const track of clips.Wheels.tracks) track(0)
    },
  }
}
export function actionFor(obj) {
  for (let o = obj; o; o = o.parent) {
    const n = o.name
    if (/^(Fairlead)/.test(n)) return 'winch'
    if (/^(Winch|Valance)/.test(o.material?.name)) return 'winch'
    if (/^(Cabin|Glass)/.test(n)) return 'cabin'
    if (/^(Display|LED_)/.test(n)) return 'display'
    if (/^(SideLeft|SideRight)/.test(n)) return n.startsWith('SideLeft') ? 'left' : 'right'
    if (/^(Hatch|Tailgate|Tray|BedLiner)/.test(n)) return 'cargo'
    if (/^(Beacon)/.test(n)) return 'beacon'
  }
}
