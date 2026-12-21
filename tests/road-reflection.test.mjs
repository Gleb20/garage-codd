import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ShaderLib } from 'three'
import {
  roadCoating,
  roadReflection,
  roadMirrors,
  reflectionFrame,
} from '../src/rendering/roadReflection.js'
import { sectors, loop } from '../src/world/ring.ts'

test('Один кадр отражения для обеих машин, без набега фазы на стыке кольца', () => {
  const sections = sectors.map((sector) => ({ sector, enabled: !!sector.station }))
  const frame = reflectionFrame()
  frame.update(47, -3.75, sections)
  const origin = frame.value
  assert.deepEqual(origin.toArray(), [-3.75, 47, 4])
  frame.update(47 + 1500 * loop, -3.75, sections)
  assert.equal(frame.value, origin)
  assert.deepEqual(origin.toArray(), [-3.75, 47, 4])
  sections[5].enabled = true
  frame.update(-2, 46, sections)
  assert.deepEqual(origin.toArray(), [46, loop - 2, 36])
})

test('Прямая не загружает на GPU маску далёкой станции до подъезда', () => {
  const bed = { plain: {}, junction: {} }
  const { lanePaint, travelOrigin } = roadMirrors(bed, [])
  const sections = sectors.map((sector) => ({ sector, enabled: !!sector.station }))
  for (const [s, expected] of [
    [47, bed.plain],
    [430, bed.junction],
    [540, bed.junction],
    [900, bed.plain],
  ]) {
    travelOrigin.update(s, -3.75, sections)
    assert.equal(lanePaint.value, expected)
  }
})

test('Свой слой отражений получают только наружные материалы без живого куба', () => {
  assert.equal(roadCoating('Solar glass', 'poer'), undefined)
  assert.equal(roadCoating('Solar glass', 'moskvich'), 'window')
  assert.equal(roadCoating('Brushed aluminium', 'moto'), 'alloy')
  assert.equal(roadCoating('KUNG glass', 'kamaz'), 'boxWindow')
  for (const name of [
    'Patrol • gloss vinyl',
    'Trim • graphite & chrome',
    'Bumper • patrol wrap',
    'Canopy / green alloy',
    'Satin powder',
    'Водный патруль',
    'Graphite',
    'Tread',
    'Cabin light',
  ])
    assert.equal(roadCoating(name), undefined, name)
  const frame = reflectionFrame()
  const uniforms = { travelOrigin: frame, lanePaint: { value: {} }, roadsideStrip: { value: {} } }
  for (const [material, profile] of [
    ['Zelenka.001', 'wrap'],
    ['Zelenka_CODD', 'wrap'],
    ['Enamel', 'enamel'],
    ['KUNG glass', 'boxWindow'],
    ['MAN • #51BC33', 'satin'],
    ['Privacy glass', 'glass'],
    ['MAN • Стекло кабины', 'glass'],
    ['CFMOTO • Tank vinyl', 'tank'],
    ['Patrol • #51BC33', 'tank'],
  ]) {
    assert.equal(roadCoating(material), profile)
    const shader = { ...ShaderLib.physical, uniforms: {} }
    roadReflection(shader, uniforms, profile)
    assert.equal(shader.uniforms.travelOrigin, frame)
    if (profile === 'boxWindow' || profile === 'enamel') {
      assert.match(shader.vertexShader, /vBoxOutside=/)
      assert.match(shader.fragmentShader, /vBoxOutside>.5/)
    }
    assert.equal(shader.uniforms.lanePaint, uniforms.lanePaint)
    assert.match(shader.fragmentShader, /reflect\(-viewRay/)
    assert.equal(shader.fragmentShader.split('#include <opaque_fragment>').length, 2)
    assert.doesNotMatch(shader.fragmentShader, /uniform float time\b/)
  }
})
