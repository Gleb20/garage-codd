import { test } from 'node:test'
import assert from 'node:assert/strict'
import { driveResolution } from '../src/rendering/resolution.ts'

function run(phone = false) {
  const limits = []
  const controller = driveResolution(phone, (value) => limits.push(value))
  function frames(hz, seconds, mode = 'drive', dpr = 2) {
    for (let n = 0; n < hz * seconds; n++) controller.frame(1000 / hz, mode, dpr)
  }
  return { limits, frames, controller }
}

test('Стабильные 120, 60 и 30 Гц сохраняют исходную чёткость. На телефоне достаточно 30 FPS', () => {
  for (const [phone, hz] of [
    [false, 120],
    [false, 60],
    [false, 30],
    [true, 30],
    [true, 40],
  ]) {
    const { limits, frames } = run(phone)
    frames(hz, 28)
    assert.deepEqual(limits, [])
  }
})

test('Одиночные задержки, паузы и короткие пролёты не накапливают решение о снижении', () => {
  const { limits, frames, controller } = run()
  for (let n = 0; n < 6; n++) {
    frames(60, 2)
    controller.frame(170, 'drive', 2)
    frames(24, 1)
    frames(15, 5, 'hold')
    frames(24, 2)
    controller.frame(4500, 'drive', 2)
  }
  assert.deepEqual(limits, [])
})

test('Понижение только после двух окон езды, при осмотре всегда полный DPR', () => {
  for (const [phone, hz] of [
    [false, 44],
    [true, 23],
  ]) {
    const { limits, frames } = run(phone)
    frames(hz, 3)
    assert.deepEqual(limits, [])
    frames(hz, 0.6)
    assert.deepEqual(limits, [1.25])
    frames(15, 5, 'hold')
    frames(60, 7)
    assert.deepEqual(limits, [1.25])
    frames(15, 4, 'park')
    assert.deepEqual(limits, [1.25, 1.6])
  }
})

test('Бесполезное уменьшение отменяется один раз, даже при долгой нагрузке на CPU', () => {
  const { limits, frames } = run()
  frames(24, 90)
  assert.deepEqual(limits, [1.1, 1.6])
})

test('Одна попытка возврата на полном качестве исключает качание разрешения', () => {
  const { limits, frames } = run()
  frames(42, 3.6)
  frames(60, 16)
  assert.deepEqual(limits, [1.25, 1.6])
  frames(42, 3.6)
  frames(60, 38)
  assert.deepEqual(limits, [1.25, 1.6, 1.25])
})

test('Не размываем дисплей 1× и сбрасываем ограничение при изменении масштаба', () => {
  const { limits, frames } = run()
  frames(22, 10, 'drive', 1)
  assert.deepEqual(limits, [])
  frames(40, 3.6, 'drive', 1.25)
  assert.deepEqual(limits, [1])
  frames(60, 1, 'drive', 2)
  assert.deepEqual(limits, [1, 1.6])
})

test('При сильном перегрузе телефона выбираем одну меньшую ступень без промежуточного буфера', () => {
  const { limits, frames } = run(true)
  frames(19, 3.6)
  frames(30, 7)
  assert.deepEqual(limits, [1.1])
})

test('Телефон на 25 FPS получает помощь, колебания около 27–30 FPS не трогают буфер', () => {
  const { limits, frames } = run(true)
  frames(27, 8)
  frames(30, 2)
  assert.deepEqual(limits, [])
  frames(25, 4)
  assert.deepEqual(limits, [1.25])
})

test('Первые 600 мс после снижения не влияют на решение об откате при нагрузке на CPU', () => {
  const { limits, controller } = run(true)
  const frame = (ms) => controller.frame(ms, 'drive', 2)
  // Установка исходного DPR, один пропуск после старта и два окна по 1,6 с.
  for (let n = 0; n < 82; n++) frame(40)
  assert.deepEqual(limits, [1.25])
  for (let n = 0; n < 6; n++) frame(100)
  for (let n = 0; n < 39; n++) frame(40)
  assert.deepEqual(limits, [1.25])
  frame(40)
  assert.deepEqual(limits, [1.25, 1.6])
})
