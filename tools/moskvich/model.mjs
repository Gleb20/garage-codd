import { lighting, struts } from './finish.mjs'
import { workshop, V, rotation } from './parts.mjs'
import { shell } from './shell.mjs'
import { wheels } from './wheels.mjs'
import { equipment } from './equipment.mjs'
import { interior } from './interior.mjs'

export async function assemble(doc, scene, buffer, emit, items) {
  const w = workshop(doc, scene, buffer, emit)
  w.Body = scene.listChildren().find((n) => n.getName() === 'Body')
  if (items.length !== 28 || items[9][1].getName() !== 'Zelenka.001')
    throw Error('Проверьте раскладку примитивов Москвича')
  w.center = new V(-0.3286, 1.0257, -0.417)
  w.axis = new V(0, 0.505, 1).normalize()
  w.rim = w
    .node('SteeringWheel', w.center.toArray())
    .setExtras({ axis: w.axis.toArray(), ratio: 15 })
  w.skin = []
  for (const [name, pos] of Object.entries({
    Charge: [-0.851, 0.849, -1.214],
    Lift: [0, 1.499, 1.595],
    Beam: undefined,
    Windows: undefined,
  })) {
    w[name] = w.node(name, pos).setMesh(doc.createMesh(name + 'Parts'))
  }
  for (const item of items) shell(w, ...item)
  for (const [name, n, axis, angle, time] of [
    ['ChargeDoor', w.Charge, [0.415, 1, 0], -1.78, 0.78],
    ['Liftgate', w.Lift, [1, 0, 0], -1.56, 1.6],
  ]) {
    const track = w.animation(name)
    track(
      n,
      'rotation',
      Array.from({ length: 17 }, (_, i) => [
        (time * i) / 16,
        rotation(axis, angle * (0.5 - 0.5 * Math.cos((i * Math.PI) / 16))),
      ]),
    )
    if (n === w.Lift) struts(w, track, time, angle)
  }
  await wheels(w)
  lighting(w)
  equipment(w)
  await interior(w)
  w.flush()
}
