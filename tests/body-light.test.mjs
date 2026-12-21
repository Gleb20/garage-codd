import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { kamaz } from '../src/vehicles/kamaz/index.ts'
import { Mesh, MeshPhysicalMaterial, ShaderLib } from 'three'
import { streetLights, pavementLights } from '../src/world/night.js'
import { underpass } from '../src/world/shadow.js'
import { panels, paintProfile, paintRain } from '../src/rendering/paintRain.js'

function fixture() {
  const lamps = streetLights()
  const light = {
    ...pavementLights().uniforms,
    dusk: { value: 0 },
    cloudCover: { value: 0 },
    nearest: lamps.nearest,
    shore: { value: [] },
    shoreAtlas: { value: null },
    shoreShift: { value: null },
  }
  const shade = underpass(light, lamps.irradiance)
  function compile(name, node = '') {
    const mesh = new Mesh(undefined, new MeshPhysicalMaterial({ name }))
    mesh.name = node
    const restore = shade.apply(mesh)
    const shader = { ...ShaderLib.physical, uniforms: {} }
    mesh.material.onBeforeCompile(shader)
    const profile = paintProfile(name)
    if (profile) paintRain(shader, light, { value: null }, profile)
    const key = mesh.material.customProgramCacheKey()
    restore()
    mesh.geometry.dispose()
    mesh.material.dispose()
    return { ...shader, key }
  }
  return { light, compile, dispose: lamps.dispose }
}

test('Эмаль и винил используют шесть позиций лака, исходную тень пролёта и облачность', () => {
  const { light, compile, dispose } = fixture()
  for (const name of panels) {
    const { uniforms, fragmentShader: code } = compile(name)
    assert.equal(uniforms.bodyLamps, light.nearest, name)
    assert.equal(uniforms.bodyLamps, uniforms.paintLamps)
    assert.equal(uniforms.cloudCover, light.cloudCover)
    assert.equal(uniforms.street, undefined)
    assert.match(code, /uniform vec4 bodyLamps\[6\]/)
    assert.match(code, /max\(dot\(n,l\),0\.\)/)
    assert.match(code, /lamp\.w\*facing/)
    assert.match(code, /pool\*mix\([^)]*openSky\)/)
    assert.match(code, /if\(lampsPower>0\.\)/)
    assert.match(code, /lamp\.xyz-worldPos/)
    assert.doesNotMatch(code, /iblIrradiance\s*\*=\s*1\.\s*\+/)
    assert.match(code, /#include <lights_fragment_end>/)
  }
  dispose()
})

test('У оптики, салона, шин, приборов Gelbert и настила катера нет лака', () => {
  const { compile, dispose } = fixture()
  const painted = compile('Enamel')
  for (const name of [
    'Lens',
    'Instruments',
    'Cabin light',
    'Gelbert',
    'Tread',
    'Links',
    'Настил',
    'Green',
    'Glass',
    'Seal',
    'Starboard',
    'Port',
    'Fabric',
    'Graphite',
  ]) {
    const { key, uniforms, fragmentShader } = compile(name)
    assert.notEqual(key, painted.key)
    assert.ok(uniforms.street)
    assert.equal(uniforms.bodyLamps, undefined)
    assert.doesNotMatch(fragmentShader, /bodyLamps|paintBeads|paintWet/)
  }
  dispose()
})

test('Рама ловит узкий блик, обшивка получает блики набережной без огней трассы', (t) => {
  const { light, compile, dispose } = fixture()
  t.after(dispose)
  const frame = compile('Satin powder')
  assert.match(frame.fragmentShader, /#define SATIN_POWDER/)
  assert.doesNotMatch(compile('Enamel').fragmentShader, /#define SATIN_POWDER/)
  const hull = compile('Водный патруль')
  assert.notEqual(hull.key, compile('Настил').key)
  assert.equal(hull.uniforms.cloudCover, light.cloudCover)
  assert.equal(hull.uniforms.paintWet, light.wet)
  assert.equal(hull.uniforms.bodyLamps, undefined)
  assert.equal(hull.uniforms.shoreLamps, light.shore)
  assert.equal(hull.uniforms.shorePower, light.lampsPower)
  assert.equal(hull.uniforms.shoreAtlas, light.shoreAtlas)
  assert.equal(hull.uniforms.shoreShift, light.shoreShift)
  assert.equal(hull.fragmentShader.match(/textureLod\(shoreAtlas/g)?.length, 1)
  assert.doesNotMatch(frame.fragmentShader, /shoreAtlas|shoreShift/)
  assert.equal(frame.uniforms.shoreLamps, undefined)
  assert.doesNotMatch(hull.fragmentShader, /bodyLamps|paintLamps|paintPower/)
  // Одна область для капель, прямого и рассеянного света. Отсечена изнанка крыши.
  const mask =
    /gl_FrontFacing && vMapUv.y<\.36 && dot\(nonPerturbedNormal,viewMatrix\[1\].xyz\)>-\.42/g
  assert.equal(hull.fragmentShader.match(mask)?.length, 2)
  assert.equal(hull.fragmentShader.match(/if\(paintedHull\)/g)?.length, 2)
  for (const shader of [frame, hull]) {
    assert.equal(shader.vertexShader, ShaderLib.physical.vertexShader)
    assert.doesNotMatch(shader.fragmentShader, /varying vec3 [^;]*vPanel/)
  }
})

test('КамАЗ · маска лестницы не захватывает кабину, кожух отделён от обивки', async () => {
  const { compile, dispose } = fixture()
  const trim = compile('Graphite', 'Ladders')
  const roof = compile('Insulated walls')
  assert.notEqual(trim.key, compile('Graphite').key)
  assert.match(trim.vertexShader, /color\.g>2\.\*max\(color\.r,color\.b\)/)
  assert.match(roof.vertexShader, /position\.y>3\.42/)
  assert.match(roof.fragmentShader, /if\(vExterior>\.5\)\s*\{\s*totalEmissiveRadiance\*=/)
  assert.doesNotMatch(trim.fragmentShader, /totalEmissiveRadiance\*=/)
  dispose()

  // Проверяем границы этих двух масок на поставочной модели.
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read('public/' + kamaz.model)
  const green = new Set()
  const exterior = new Set()
  for (const node of doc.getRoot().listNodes()) {
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      const material = p.getMaterial().getName()
      if (material !== 'Graphite' && material !== 'Insulated walls') continue
      const position = p.getAttribute('POSITION')
      const colors = p.getAttribute('COLOR_0')
      for (let i = 0; i < position.getCount(); i++) {
        if (material === 'Graphite') {
          const [r, g, b] = colors.getElement(i, [])
          if (g > 2 * Math.max(r, b)) green.add(node.getName())
        } else {
          const y = position.getElement(i, [])[1]
          assert.ok(Math.abs(y - 3.42) > 0.01)
          if (y > 3.42) exterior.add(node.getName())
        }
      }
    }
  }
  assert.deepEqual(green, new Set(['Ladders', 'Mast', 'Spiral']))
  assert.deepEqual(exterior, new Set(['Interior']))
})

test('Poer · винил в отделке использует свет дверей, хром и зеркало исключены из маски', (t) => {
  const { light, compile, dispose } = fixture()
  t.after(dispose)
  const trim = compile('Trim • graphite & chrome')
  assert.equal(trim.uniforms.bodyLamps, light.nearest)
  assert.equal(trim.uniforms.paintLamps, light.nearest)
  assert.match(trim.fragmentShader, /bool coatedTrim=diffuseColor.g>/)
  assert.match(trim.fragmentShader, /if\(paintWet>0\. && coatedTrim\)/)
  assert.match(trim.fragmentShader, /if\(coatedTrim\) skyVisibility/)
  assert.match(trim.fragmentShader, /paintPower>0\. && coatedTrim/)
  assert.ok(trim.uniforms.street)
  for (const name of ['Mirror silver', 'Grille • bright chrome', 'Solar glass']) {
    const other = compile(name)
    assert.notEqual(other.key, trim.key)
    assert.equal(other.uniforms.paintLamps, undefined)
    assert.equal(other.uniforms.bodyLamps, undefined)
  }
})

test('Ночное освещение доходит до кромок Poer и зелёной графики MAN и CFMOTO', (t) => {
  const { light, compile, dispose } = fixture()
  t.after(dispose)
  const fold = compile('Canopy / folded returns')
  assert.equal(fold.uniforms.bodyLamps, light.nearest)
  const man = compile('MAN • Серая плёнка')
  assert.match(man.vertexShader, /color\.g>2\.\*max\(color\.r,color\.b\)/)
  assert.match(man.fragmentShader, /if\(vExterior>\.5\) skyVisibility/)
  for (const name of ['Logos_1', 'Logo_Glass_Front']) {
    const { uniforms, fragmentShader } = compile(name)
    assert.equal(uniforms.bodyLamps, light.nearest)
    assert.match(fragmentShader, /if\(coatedTrim\) skyVisibility/)
    assert.equal(uniforms.paintWet, undefined)
  }
})
