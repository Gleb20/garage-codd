import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import sharp from 'sharp'
import { Group, Matrix4, ShaderChunk, ShaderLib } from 'three'
import { paintProfile, paintRain } from '../src/rendering/paintRain.js'
import { fleet } from '../src/vehicles/registry.ts'
import { pavementLights, streetLights } from '../src/world/night.js'

test('Лак только на окрашенных деталях семи моделей', async () => {
  const io = new NodeIO()
  const expected = {
    poer: [
      'Patrol • gloss vinyl',
      'Canopy / green alloy',
      'Bumper • patrol wrap',
      'Trim • graphite & chrome',
    ],
    moskvich: ['Zelenka.001'],
    kamaz: ['Zelenka_CODD', 'Enamel'],
    bus: ['MAN • #51BC33'],
    moto: ['Patrol • #51BC33', 'CFMOTO • Tank vinyl'],
    velo: ['Satin powder'],
    kater: ['Водный патруль'],
  }
  for (const { id, model } of fleet) {
    const { json } = await io.readAsJSON('public/' + model)
    const painted = (mesh) =>
      mesh.primitives.map((p) => json.materials[p.material]?.name).filter(paintProfile)
    assert.deepEqual(new Set(json.meshes.flatMap(painted)), new Set(expected[id]), id)
    if (id === 'kamaz') {
      const box = json.meshes.find((mesh) => mesh.name === 'BoxBodyParts')
      assert.deepEqual(new Set(painted(box)), new Set(expected.kamaz))
    }
  }
})

test('Сухая ночь и высыхание используют те же движущиеся фонари, что и мокрая дорога', () => {
  const { nearest, add, update, dispose } = streetLights()
  const part = new Group()
  const sections = [{ part, straight: new Group() }]
  add(part, null, 0, new Matrix4().makeTranslation(3, 10.065, 2), null, [1, 1, 1], true)
  update(sections, -4)
  const [lamp] = nearest.value
  assert.deepEqual(lamp.toArray().slice(0, 3), [7, 10, 2])
  assert.ok(lamp.w > 0)
  const weight = lamp.w
  part.position.z = -2
  update(sections, 2)
  assert.deepEqual(lamp.toArray().slice(0, 3), [1, 10, 0])
  assert.ok(lamp.w > weight)
  part.visible = false
  update(sections, 2)
  assert.ok(nearest.value.every((p) => p.w === 0))
  dispose()
})

test('Шейдер кузова сохраняет привязку к влажности покрытия и свету без смены программы', () => {
  const { wet, lampsPower } = pavementLights().uniforms
  const { nearest, dispose } = streetLights()
  const shader = { ...ShaderLib.physical, uniforms: {} }
  const map = { value: null }
  paintRain(shader, { wet, lampsPower, nearest }, map)
  assert.equal(shader.uniforms.paintWet, wet)
  assert.equal(shader.uniforms.paintPower, lampsPower)
  assert.equal(shader.uniforms.paintLamps, nearest)
  assert.equal(shader.uniforms.paintBeads, map)
  assert.match(shader.fragmentShader, /uniform vec4 paintLamps\[6\]/)
  assert.match(shader.fragmentShader, /#include <opaque_fragment>/)
  assert.match(shader.fragmentShader, /#include <normal_fragment_maps>/)
  dispose()
})

test('Капли и блики на эмали и плёнке используют одну выборку без дополнительного света', (t) => {
  const { nearest, dispose } = streetLights()
  t.after(dispose)
  const { wet, lampsPower } = pavementLights().uniforms
  for (const material of [ShaderLib.standard, ShaderLib.physical]) {
    const shader = { ...material, uniforms: {} }
    paintRain(shader, { wet, lampsPower, nearest }, { value: null })
    const fragment = shader.fragmentShader
    const film = fragment.slice(
      fragment.indexOf('#include <normal_fragment_maps>'),
      fragment.indexOf('#include <lights_physical_fragment>'),
    )
    const gloss = fragment.slice(
      fragment.indexOf('vec3 outgoingLight'),
      fragment.indexOf('#include <opaque_fragment>'),
    )
    assert.match(film, /if\s*\(paintWet\s*>\s*0/)
    assert.equal(film.match(/texture2D\(paintBeads/g)?.length, 1)
    assert.equal(fragment.match(/\btexture\w*\s*\(/g)?.length, 1)
    assert.match(gloss, /if\s*\(film\s*>\s*0\.\s*\|\|\s*paintPower\s*>\s*0\./)
    assert.match(gloss, /mix\([^()]+,\s*skyMix\)/, 'Ночью дневное небо должно гаснуть')
    assert.ok(gloss.includes('roughnessFactor'), 'Ширина блика зависит от шероховатости панели')
    assert.match(gloss, /dot\(panel,\s*eye\)/)
    assert.match(gloss, /dot\(panel,\s*l\)/)
    assert.doesNotMatch(gloss, /irradiance|directDiffuse|indirectDiffuse/)
  }
})

test('Парк · фирменный зелёный до освещения и без цветного множителя', async () => {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const patches = {
    poer: ['Patrol • gloss vinyl', 1152, 765],
    moskvich: ['Zelenka.001', 16, 16],
    kamaz: ['Zelenka_CODD', 512, 896],
    bus: ['MAN • #51BC33', 16, 184],
    moto: ['Logos_1', 144, 16],
    velo: ['Gelbert', 427, 950],
    kater: ['Водный патруль', 16, 16],
  }
  for (const { id, model } of fleet) {
    const [name, left, top] = patches[id]
    const root = (await io.read('public/' + model)).getRoot()
    const m = root.listMaterials().find((m) => m.getName() === name)
    const rgb = await sharp(m.getBaseColorTexture().getImage())
      .extract({ left, top, width: 1, height: 1 })
      .ensureAlpha()
      .raw()
      .toBuffer()
    assert.deepEqual([...rgb], [81, 188, 51, 255], id)
    assert.deepEqual(m.getBaseColorFactor(), [1, 1, 1, 1], id)
    assert.deepEqual(m.getEmissiveFactor(), [0, 0, 0], id)
  }
})

test('У велосипеда окрашены рама и корпус батареи, у катера маска проходит между островами UV', async () => {
  const io = new NodeIO()
  for (const [id, name, expected] of [
    ['velo', 'Satin powder', ['Body', 'Battery']],
    ['kater', 'Водный патруль', ['Body', 'Cover', 'Radar']],
  ]) {
    const root = (await io.read('public/fleet/' + id + '.glb')).getRoot()
    const parts = new Set()
    for (const node of root.listNodes()) {
      for (const p of node.getMesh()?.listPrimitives() ?? []) {
        if (id === 'kater' && p.getMaterial().getName() === 'Green') {
          assert.equal(node.getName(), 'Console', 'Поперечины крыши должны использовать обшивку')
        }
        if (p.getMaterial().getName() !== name) continue
        parts.add(node.getName())
        assert.deepEqual(node.getWorldScale(), [1, 1, 1], node.getName())
        if (id !== 'kater') continue
        const m = p.getMaterial()
        assert.equal(m.getOcclusionTexture(), m.getMetallicRoughnessTexture())
        assert.equal(m.getOcclusionTextureInfo().getTexCoord(), 0)
        assert.equal(m.getMetallicRoughnessTextureInfo().getTexCoord(), 0)
        const uv = p.getAttribute('TEXCOORD_0')
        const indices = p.getIndices().getArray()
        for (let i = 0; i < uv.getCount(); i++) {
          const [u, v] = uv.getElement(i, [])
          assert.ok(Math.abs(u) > 0.001 || Math.abs(v - 1) > 0.001, 'Транец попал в шов атласа')
        }
        let green = 0
        for (let i = 0; i < indices.length; i += 3) {
          const v = Array.from(indices.subarray(i, i + 3), (j) => uv.getElement(j, [])[1])
          if (Math.max(...v) < 0.35) green++
          else assert.ok(Math.min(...v) > 0.45, node.getName())
        }
        if (node.getName() === 'Cover') assert.equal(green, indices.length / 3)
        else assert.ok(green > 0 && green < indices.length / 3, node.getName())
      }
    }
    assert.deepEqual(parts, new Set(expected))
  }
})

test('Катер · только снаружи на зелёной обшивке, с небом, без бликов МКАД', () => {
  const shader = { ...ShaderLib.standard, uniforms: {} }
  const wet = { value: 1 }
  paintRain(
    shader,
    { wet, lampsPower: { value: 1 }, nearest: { value: [] } },
    { value: null },
    paintProfile('Водный патруль'),
  )
  assert.match(ShaderChunk.roughnessmap_fragment, /vec4 texelRoughness = texture2D/)
  assert.match(shader.fragmentShader, /metalness\s*\*\s*texelRoughness.b/)
  assert.match(shader.fragmentShader, /texelRoughness.r/)
  assert.doesNotMatch(shader.fragmentShader, /texture2D\( (aoMap|metalnessMap),/)
  assert.equal(shader.uniforms.paintWet, wet)
  assert.ok(!('paintPower' in shader.uniforms) && !('paintLamps' in shader.uniforms))
  assert.doesNotMatch(shader.fragmentShader, /paintPower|paintLamps/)
  assert.match(shader.fragmentShader, /paintWet>0\. && gl_FrontFacing && vMapUv.y<\.36/)
  assert.match(shader.fragmentShader, /mix\(daylight,night,skyMix\)/)
  assert.equal(shader.fragmentShader.match(/texture2D\(paintBeads/g)?.length, 1)
})

test('Сигнальная лента сохраняет шаг рисунка с переходом примерно в один тексель', async () => {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  for (const [id, name, rows] of [
    ['kater', 'Водный патруль', [950, 980, 1000]],
    ['moskvich', 'Zelenka.001', [913, 929, 944]],
  ]) {
    const root = (await io.read('public/fleet/' + id + '.glb')).getRoot()
    const m = root.listMaterials().find((m) => m.getName() === name)
    const red = await sharp(m.getBaseColorTexture().getImage())
      .extractChannel('red')
      .raw()
      .toBuffer()
    for (const row of rows) {
      const strip = red.subarray(row * 1024, (row + 1) * 1024)
      const stripes = strip.filter((v, i) => v >= 128 && (i === 0 || strip[i - 1] < 128)).length
      assert.ok(stripes >= 37 && stripes <= 39, id)
      const transition = strip.filter((v) => v > 40 && v < 236).length
      assert.ok(transition > stripes && transition <= stripes * 3, id)
    }
  }
})
