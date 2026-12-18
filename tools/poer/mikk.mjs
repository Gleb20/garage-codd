import { generateTangents } from 'mikktspace'
import { readFileSync, writeFileSync } from 'node:fs'
// Work on the triangle corners before welding to retain mirrored handiness.
const bytes = readFileSync(0),
  raw = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
const stride = Number(process.argv[2]),
  n = raw.length / stride
const p = new Float32Array(n * 3),
  normal = new Float32Array(n * 3),
  uv = new Float32Array(n * 2)
for (let i = 0; i < n; i++) {
  const j = i * stride
  p.set(raw.subarray(j, j + 3), i * 3)
  normal.set(raw.subarray(j + 3, j + 6), i * 3)
  uv.set(raw.subarray(j + 6, j + 8), i * 2)
}
const result = generateTangents(p, normal, uv)
for (let i = 3; i < result.length; i += 4) result[i] *= -1
writeFileSync(1, new Uint8Array(result.buffer, result.byteOffset, result.byteLength))
