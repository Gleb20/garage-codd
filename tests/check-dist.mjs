import { readFileSync, readdirSync, statSync } from 'node:fs'
import assert from 'node:assert/strict'
import { fleet } from '../src/vehicles/registry.ts'
const files = readdirSync('dist', { recursive: true }).filter((path) =>
  statSync('dist/' + path).isFile(),
)
const page = readFileSync('dist/index.html', 'utf8')
for (const match of page.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (match[1].startsWith('data:')) continue
  assert.ok(match[1].startsWith('./'), match[1])
  assert.ok(files.includes(match[1].slice(2)), match[1])
}
for (const v of fleet) assert.ok(files.includes(v.model), v.model)
for (const name of ['sky.hdr', 'asphalt_arm.jpg', 'asphalt_diff.jpg', 'asphalt_nor_gl.jpg'])
  assert.ok(files.includes('route/' + name))
assert.ok(files.some((path) => /^assets\/road-shadows-[\w-]+\.bin$/.test(path)))
for (const file of files)
  assert.match(
    file,
    /^(index\.html|THIRD-PARTY\.txt|Poer\.glb|studio\.hdr|route\/[\w.-]+\.(jpg|hdr)|fleet\/[\w.-]+\.(json|glb)|assets\/[\w.-]+\.(js|css|bin))$/,
  )
console.log('Pages artifact:', files.length, 'files checked')
