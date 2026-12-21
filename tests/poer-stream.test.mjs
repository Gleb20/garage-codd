import { Group, Mesh, MeshStandardMaterial, Texture } from 'three'
import { createPerf } from '../src/app/perf.ts'
import { inspectionMaps } from '../src/rendering/inspectionMaps.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { driveFiles } from '../tools/drive-poer.mjs'
import { details, drivePoer } from '../src/vehicles/poer/maps.ts'

function read(glb) {
  const end = 20 + glb.readUInt32LE(12)
  const json = JSON.parse(glb.toString('utf8', 20, end))
  assert.equal(glb.readUInt32LE(8), glb.length)
  assert.equal(glb.readUInt32LE(end), json.buffers[0].byteLength)
  const views = json.bufferViews.map(({ byteOffset, byteLength }) => {
    assert.equal(byteOffset % 4, 0)
    return glb.subarray(end + 8 + byteOffset, end + 8 + byteOffset + byteLength)
  })
  delete json.bufferViews
  delete json.buffers
  return { json, views }
}

test('В дорожной копии Poer изменены только три карты, для осмотра отданы исходные PNG', async () => {
  const source = readFileSync('public/Poer.glb')
  const files = await driveFiles()
  const original = read(source)
  const drive = read(files[drivePoer])
  assert.deepEqual(drive.json, original.json)
  assert.equal(drive.views.length, original.views.length)
  const changed = []
  for (const [i, bytes] of original.views.entries()) {
    if (drive.views[i].equals(bytes)) continue
    const name = drive.json.images.find((v) => v.bufferView === i)?.name
    const spec = details[name]
    assert.ok(spec, name || 'Изменена геометрия')
    changed.push(spec.path)
    assert.ok(files[spec.path].equals(bytes))
    for (const [image, size] of [
      [bytes, spec.size],
      [drive.views[i], spec.preview],
    ]) {
      const { width, height, format } = await sharp(image).metadata()
      assert.deepEqual([width, height, format], [size, size, 'png'])
    }
  }
  assert.equal(changed.length, 3)
  assert.deepEqual([...changed, drivePoer].sort(), Object.keys(files).sort())
  assert.ok(files[drivePoer].length < source.length - 2000000)
})

function session(t, perf) {
  function replace(key, value) {
    const before = globalThis[key]
    globalThis[key] = value
    t.after(() => {
      if (before === undefined) delete globalThis[key]
      else globalThis[key] = before
    })
  }
  const specs = Object.entries(details)
  const images = [],
    uploads = [],
    requests = []
  const image = (size) => ({
    width: size,
    height: size,
    count: 0,
    close() {
      this.count++
    },
  })
  const group = new Group()
  const maps = specs.map(([name, { preview }], i) => {
    const map = new Texture(image(preview))
    map.name = name
    const mat = new MeshStandardMaterial(i === 2 ? { emissiveMap: map } : { map })
    const part = new Mesh(undefined, mat)
    if (i === 2) part.visible = false
    group.add(part, part.clone())
    return map
  })
  const small = maps.map((m) => m.image)
  let frames = 0,
    draws = 0
  const gl = {
    initTexture(map) {
      uploads.push([frames, map.image.width])
    },
  }
  const request = inspectionMaps(group, details, gl, () => draws++, perf?.inspectionMap)
  replace('createImageBitmap', async (size) => {
    const bitmap = image(size)
    images.push(bitmap)
    return bitmap
  })
  replace('requestAnimationFrame', (fn) => queueMicrotask(() => fn(++frames)))
  const fail = new Set()
  replace('fetch', async (url, { signal }) => {
    const spec = specs.find(([, d]) => url.endsWith(d.path))[1]
    requests.push(signal)
    return { ok: !fail.has(spec.path), status: 503, blob: async () => spec.size }
  })
  return {
    request,
    gl,
    small,
    maps,
    images,
    uploads,
    requests,
    fail,
    get draws() {
      return draws
    },
  }
}

test('Сетевой сбой сохраняет все уменьшенные карты. Следующий осмотр загружает оригиналы по кадрам', async (t) => {
  const x = session(t)
  x.fail.add('drive/display.png')
  t.mock.method(console, 'warn', () => {})
  await x.request(true)
  // Декодирование двух уже полученных ответов завершается после HTTP 503.
  await new Promise(setImmediate)
  assert.deepEqual(
    x.maps.map((m) => m.image),
    x.small,
  )
  assert.ok(x.images.every((i) => i.count === 1))
  assert.equal(x.draws, 0)
  await x.request(true)
  assert.equal(x.requests.length, 3, 'на каждом кадре запрос не повторяется')
  x.request(false)
  x.fail.clear()
  await x.request(true)
  assert.deepEqual(
    x.maps.map((m) => m.image.width),
    [1024, 512, 2048],
  )
  assert.deepEqual(
    x.uploads.map(([frame]) => frame),
    [1, 2, 3],
  )
  assert.equal(x.draws, 3)
  assert.ok(x.small.every((i) => i.count === 1))
  x.request(false)
  await x.request(true)
  assert.equal(x.requests.length, 6, 'при повторном осмотре машина уже готова')
})

test('Уход во время декодирования и поздний ответ не обновляют старую машину', async (t) => {
  const x = session(t)
  const gate = Promise.withResolvers()
  const entered = Promise.withResolvers()
  const decode = globalThis.createImageBitmap
  globalThis.createImageBitmap = async (size) => {
    const image = await decode(size)
    if (size === 2048) {
      entered.resolve()
      await gate.promise
    }
    return image
  }
  const loading = x.request(true)
  await entered.promise
  x.request(false)
  assert.ok(x.requests.every((s) => s.aborted))
  gate.resolve()
  await loading
  assert.deepEqual(
    x.maps.map((m) => m.image),
    x.small,
  )
  assert.equal(x.draws, 0)
  assert.ok(x.small.every((i) => i.count === 0))
  assert.equal(x.images.length, 3)
  assert.ok(x.images.every((i) => i.count === 1))
})

test('Отказ второй передачи возвращает её превью, сохраняет первую и освобождает остальные', async (t) => {
  const perf = createPerf()
  const x = session(t, perf)
  const init = x.gl.initTexture
  x.gl.initTexture = (map) => {
    init(map)
    if (x.uploads.length === 2) throw Error('initTexture')
  }
  const warn = t.mock.method(console, 'warn', () => {})
  await x.request(true)
  assert.equal(warn.mock.callCount(), 1)
  assert.deepEqual(
    perf.summary().inspectionMaps.map((m) => m.status),
    ['done', 'failed', 'cancelled'],
  )
  assert.ok(perf.summary().inspectionMaps[1].initTextureMs >= 0)
  assert.equal(x.draws, 1)
  assert.deepEqual(
    x.maps.map((m) => m.image),
    [x.images[0], x.small[1], x.small[2]],
  )
  assert.deepEqual(
    x.small.map((i) => i.count),
    [1, 0, 0],
  )
  assert.deepEqual(
    x.images.map((i) => i.count),
    [0, 1, 1],
  )
  await x.request(true)
  assert.equal(x.requests.length, 3)
  x.request(false)
  await x.request(true)
  assert.equal(x.requests.length, 5)
  assert.deepEqual(
    x.uploads.map(([, width]) => width),
    [1024, 512, 512, 2048],
  )
  assert.deepEqual(
    x.small.map((i) => i.count),
    [1, 1, 1],
  )
  assert.deepEqual(
    x.images.map((i) => i.count),
    [0, 1, 1, 0, 0],
  )
  assert.equal(x.draws, 3)
})
