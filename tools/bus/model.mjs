import { workshop } from '../moskvich/parts.mjs'
import { finishBus } from './finish.mjs'
import { wheels } from './wheels.mjs'
import { coach } from './body.mjs'
import { interior } from './interior.mjs'
import { equipment } from './equipment.mjs'

export async function busModel(doc, scene, buffer, emit, source, body) {
  const w = workshop(doc, scene, buffer, emit)
  w.axles = [-4.45, 2.15, 3.62]
  w.body = body
  w.axis = [0, 1, 0.48]
  w.rim = w.node('SteeringWheel', [-0.635, 1.708, -6.29]).setExtras({ axis: w.axis, ratio: 15 })
  w.pane = w
    .surface('Solar glass', 0.089, 0.15)
    .setAlphaMode('BLEND')
    .setBaseColorFactor([0.069, 0.136, 0.179, 0.31])
  w.tint = w
    .surface('Privacy glass', 0.105, 0.26)
    .setAlphaMode('BLEND')
    .setBaseColorFactor([0.015, 0.034, 0.05, 0.85])
  w.frame = w.surface('Anthracite', 0.26, 0.28)
  w.shell = w.surface('Titanium', 0.3, 0.46)
  w.strip = w.surface('Cabin light', 0.32, 0, 0xdbefff)
  await finishBus(w, source)
  await wheels(w)
  coach(w)
  equipment(w)
  await interior(w)
  w.finish()
  w.flush()
}
