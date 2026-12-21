// Внутри rAF время документа совпадает с меткой кадра. Часы R3F
// дополнительно учитывают меняющуюся задержку до вызова обработчика.
export function frameClock() {
  // null — первое изображение после паузы, undefined — часы недоступны.
  let previous: number | null | undefined = null

  function step(stamp: number | null | undefined, delta: number, intro = false) {
    const last = previous
    const valid = typeof stamp === 'number' && Number.isFinite(stamp)
    // При повторной метке интервал уже учтён через delta. Не прибавляем
    // его ещё раз, когда время документа снова начнёт расти.
    previous = valid && (last == null || stamp > last) ? stamp : undefined
    if (last === null) return 0
    const seconds = previous !== undefined && last !== undefined ? (previous - last) / 1000 : delta
    return Math.min(intro ? 0.05 : 0.09, seconds)
  }
  function pause() {
    previous = null
  }
  return { step, pause }
}
