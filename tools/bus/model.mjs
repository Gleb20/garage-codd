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
    .setBaseColorFactor([0.006, 0.021, 0.024, 0.69])
  w.cab = w
    .surface('MAN • Стекло кабины', 0.089, 0.15)
    .setAlphaMode('BLEND')
    .setBaseColorFactor([0.008, 0.028, 0.031, 0.42])
  w.tint = w
    .surface('Privacy glass', 0.075, 0.16)
    .setAlphaMode('BLEND')
    .setBaseColorFactor([0.006, 0.012, 0.015, 0.85])
  w.gloss = w.surface('MAN • Чёрный глянец', 0.125, 0.12)
  w.satin = w.surface('MAN • Серая плёнка', 0.66, 0.035)
  w.screen = w
    .surface('MAN • Панорамное стекло', 0.048, 0.21)
    .setAlphaMode('BLEND')
    .setBaseColorFactor([0.008, 0.027, 0.032, 0.58])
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
