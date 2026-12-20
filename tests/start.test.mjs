import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { vehicleById } from '../src/vehicles/registry.ts'

// Проверяем именно встроенный в HTML выбор, в том числе число обращений к генератору.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
function start(search, sample) {
  const script = html.match(/<script id="choose-start">([\s\S]*?)<\/script>/)
  assert.ok(script)
  let calls = 0
  const dataset = {}
  runInNewContext(script[1], {
    document: { documentElement: { dataset } },
    URLSearchParams,
    location: { search },
    history: {},
    Math: {
      floor: Math.floor,
      random: () => {
        calls++
        return sample
      },
    },
  })
  assert.equal(calls, Number(sample !== undefined))
  return dataset.start
}

test('Старт до React — четыре равных интервала и ровно одна выборка', () => {
  for (const [index, id] of ['poer', 'moskvich', 'kamaz', 'bus'].entries()) {
    assert.equal(vehicleById[id].route, 'road')
    assert.equal(start('', index / 4), id)
    assert.equal(start('', (index + 1) / 4 - Number.EPSILON), id)
    assert.equal(start('?start=' + id), id)
    assert.equal(start('?qa&movie&start=' + id), id)
  }
  for (const key of ['moto', 'velo', 'kater', 'constructor', '']) {
    assert.equal(start('?start=' + key, 0.51), 'kamaz')
    assert.equal(start('?qa&start=' + key), 'poer')
  }
  for (const query of ['?qa', '?qa&prism', '?qa&river&pier', '?qa&cycle&night'])
    assert.equal(start(query), 'poer')
})
