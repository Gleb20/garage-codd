import sharp from 'sharp'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import assert from 'node:assert/strict'
import { driveFiles } from '../tools/drive-poer.mjs'
import { drivePoer } from '../src/vehicles/poer/maps.ts'
import { fleet } from '../src/vehicles/registry.ts'
const files = readdirSync('dist', { recursive: true }).filter((path) =>
  statSync('dist/' + path).isFile(),
)
const page = readFileSync('dist/index.html', 'utf8')
assert.ok(
  readFileSync('dist/glossary.html').equals(
    readFileSync('.agents/skills/visual-brief/references/glossary.html'),
  ),
)
for (const match of page.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (match[1].startsWith('data:')) continue
  assert.ok(match[1].startsWith('./'), match[1])
  assert.ok(files.includes(match[1].slice(2)), match[1])
}
assert.deepEqual(
  files.filter((file) => file.endsWith('.glb')).sort(),
  [...fleet.map((v) => v.model), drivePoer].sort(),
)
const drive = await driveFiles()
assert.deepEqual(
  files.filter((file) => file.startsWith('drive/')).sort(),
  Object.keys(drive).sort(),
)
for (const [name, data] of Object.entries(drive))
  assert.ok(readFileSync('dist/' + name).equals(data), name)
const thumbnails = fleet.map(({ id }) => 'thumbnails/' + id + '.webp').sort()
assert.deepEqual(files.filter((file) => file.startsWith('thumbnails/')).sort(), thumbnails)
for (const path of thumbnails) {
  const { width, height, format } = await sharp('dist/' + path).metadata()
  assert.deepEqual([width, height, format], [640, 384, 'webp'], path)
}
for (const path of [...thumbnails, ...fleet.map((v) => v.model), 'fleet/provenance.json'])
  assert.ok(readFileSync('dist/' + path).equals(readFileSync('public/' + path)), path)
for (const name of ['sky.hdr', 'asphalt_arm.jpg', 'asphalt_diff.jpg', 'asphalt_nor_gl.jpg'])
  assert.ok(files.includes('route/' + name))
assert.ok(files.some((path) => /^assets\/road-shadows-[\w-]+\.bin$/.test(path)))
for (const name of ['ripples', 'reflection', 'wake']) {
  const file = files.find(
    (path) => path.startsWith('assets/' + name + '-') && path.endsWith('.webp'),
  )
  assert.ok(
    file &&
      readFileSync('dist/' + file).equals(readFileSync('assets/environment/' + name + '.webp')),
  )
}
for (const file of files.filter((path) => !path.startsWith('drive/')))
  assert.match(
    file,
    /^(index\.html|glossary\.html|THIRD-PARTY\.txt|Poer\.glb|studio\.hdr|thumbnails\/[\w-]+\.webp|route\/[\w.-]+\.(jpg|hdr)|fleet\/(provenance\.json|[\w.-]+\.glb)|assets\/([\w.-]+\.(js|css|bin)|(ripples|reflection|wake)-[\w-]+\.webp))$/,
  )
console.log('Pages artifact:', files.length, 'files checked')
