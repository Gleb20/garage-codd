import { CatmullRomCurve3, MathUtils, Vector3 } from 'three'
import { bridge } from '../world/river.ts'

// Секундные ключи. X, высота, Z от середины пролёта, азимут и угол
// возвышения. Разворачиваем азимут непрерывно через 360° у западного берега.
const { maxX: e, minX: w, waterY } = bridge
const low = waterY + 1.85
const keys = [
  [-7, 11, 22, -14, -24],
  [-5, 11, 18, -16, -27],
  [1, 9, 13, -22, -32],
  [e, 6.5, 8, -27, -34],
  [e + 7, 4, 4, 5, -31],
  [e + 14, 0.4, 1, 50, -15],
  [e + 18, low + 1.6, -2, 86, 3],
  [e + 17, low, -3, 99, 10],
  [e + 10, low, -2, 98, 9],
  [e + 1, low, -0.7, 93, 6],
  [e - 10, low + 0.25, 0.6, 84, 7],
  [e - 23, low + 0.48, 1.35, 88, 9],
  [w + 12, low + 0.22, 1, 95, 5],
  [w + 1, low, 0.3, 92, 3],
  [w - 10, low, -1, 96, 3],
  [w - 17, low + 0.5, -2, 132, 4],
  [w - 20, low + 1.1, 0.2, 185, 3],
  [w - 20, low + 1.45, 3, 238, 3],
  [w - 17, low + 0.9, 3.8, 263, 7],
  [w - 10, low, 2, 262, 9],
  [w, low, 0.3, 269, 6],
  [w + 12, low + 0.28, -1, 274, 8],
  [w + 25, low + 0.5, -1.4, 270, 9],
  [e - 10, low + 0.25, -0.6, 265, 6],
  [e + 2, low, 0.4, 269, 3],
  [e + 12, low, 1.4, 278, 2],
  [e + 19, low + 0.7, 2, 312, 2],
  [e + 21, 0.3, 2, 367, -12],
  [e + 17, 5.9, 4, 415, -20],
  [e + 10, 10, 8, 425, -26],
  [e + 2, 14, 13, 408, -32],
  [0, 15, 18, 376, -31],
  [-5, 12, 21, 351, -26],
  [-7, 11, 22, 346, -24],
]
export const riverDuration = keys.length - 1
export const riverStill = 7
const path = new CatmullRomCurve3(
  keys.map(([x, y, z]) => new Vector3(x, y, z)),
  false,
  'catmullrom',
)
const angles = new CatmullRomCurve3(
  keys.map(([, , , yaw, pitch]) => new Vector3(yaw, pitch, 0)),
  false,
  'catmullrom',
)
export function riverPose() {
  return { road: { x: 0, s: 0 }, eye: new Vector3(), aim: new Vector3(), fov: 0 }
}

export function riverView(time: number, aspect: number, pose = riverPose()) {
  const t = MathUtils.clamp(time, 0, riverDuration)
  const end = Math.min(t, riverDuration - t)
  const phase = (t + (t < 1 ? -1 : 1) * end * (1 - Math.min(end, 1)) ** 2) / riverDuration
  const { road, eye, aim } = pose
  path.getPoint(phase, eye)
  road.x = eye.x
  road.s = bridge.s - eye.z
  eye.set(0, eye.y, 0)
  angles.getPoint(phase, aim).multiplyScalar(Math.PI / 180)
  const { x, y } = aim
  aim.set(-Math.sin(x) * Math.cos(y), Math.sin(y), -Math.cos(x) * Math.cos(y)).add(eye)
  pose.fov = 56 + MathUtils.smoothstep(1.45 - aspect, 0, 1.08) * 30
  return pose
}
