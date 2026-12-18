import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import validator from 'gltf-validator'
import { build } from './build.mjs'

const source = fileURLToPath(new URL('../../assets/vehicles/', import.meta.url))
const output = fileURLToPath(new URL('../../public/fleet/', import.meta.url))
const { vehicles } = JSON.parse(readFileSync(join(source, 'fleet.json')))
const { models } = JSON.parse(readFileSync(join(output, 'provenance.json')))
const sha = (b) => createHash('sha256').update(b).digest('hex')

// Every retained primitive points only at the compacted BIN. Permit at
// most three zero bytes between views and no unreferenced bytes at the end.
function checkViews(g, bin) {
  const used = new Set(),
    views = new Set()
  for (const p of g.meshes.flatMap((m) => m.primitives)) {
    for (const a of [...Object.values(p.attributes), p.indices]) used.add(a)
    const compressed = p.extensions?.KHR_draco_mesh_compression
    if (compressed) views.add(compressed.bufferView)
  }
  assert.equal(used.size, g.accessors.length)
  for (const a of g.accessors) if (a.bufferView !== undefined) views.add(a.bufferView)
  assert.equal(views.size, g.bufferViews.length)
  let end = 0
  for (const [index, v] of g.bufferViews.entries()) {
    assert(views.has(index))
    assert.equal(v.byteOffset, (end + 3) & ~3)
    assert(bin.subarray(end, v.byteOffset).every((x) => x === 0))
    end = v.byteOffset + v.byteLength
  }
  assert.equal(end, bin.length)
  assert.equal(g.buffers[0].byteLength, end)
  assert(!/Koleca_|Tyre|Rims/i.test(JSON.stringify(g)))
}

for (const [id, m] of Object.entries(vehicles)) {
  for (const variant of ['source', 'source-site']) {
    if (!m[variant]) continue
    const dir = join(source, id, variant)
    const files = new Map()
    for (const { file, bytes, sha256 } of m[variant]) {
      const content = readFileSync(join(dir, file))
      assert.equal(content.length, bytes, file)
      assert.equal(sha(content), sha256, file)
      files.set(file, content)
    }
    const paths = readdirSync(dir)
      .filter((p) => !p.startsWith('.'))
      .sort()
    assert.deepEqual(paths, [...files.keys()].sort())
    const g = JSON.parse(files.get(m.entry))
    const refs = [m.entry, ...[...g.buffers, ...g.images].map((f) => decodeURIComponent(f.uri))]
    assert.deepEqual(paths, [...new Set(refs)].sort())
    if (id === 'ford' || id === 'moskvich') checkViews(g, files.get(g.buffers[0].uri))
    const report = await validator.validateString(JSON.stringify(g), {
      uri: m.entry,
      maxIssues: 5000,
      writeTimestamp: false,
      externalResourceFunction: async (uri) => files.get(decodeURIComponent(uri)),
    })
    const { numErrors, numWarnings, messages } = report.issues
    if (numErrors) console.error(messages.filter((m) => m.severity === 0))
    assert.equal(numErrors, 0, id)
    console.log(id, variant, files.size, 'files,', numWarnings, 'validator warnings')
  }
}

// Rebuild in memory without touching the distribution.
for (const [id, meta] of Object.entries(models)) {
  const file = meta.output.file
  const glb = readFileSync(join(output, file))
  assert.equal(glb.length, meta.output.bytes, file)
  assert.equal(sha(glb), meta.output.sha256, file)
  const report = await validator.validateBytes(glb, { uri: file, writeTimestamp: false })
  assert.equal(report.issues.numErrors + report.issues.numWarnings, 0, file)
  assert(glb.equals(await build(id)), file + ' differs from the in-memory rebuild')
  console.log(file, 'verified', sha(glb))
}
