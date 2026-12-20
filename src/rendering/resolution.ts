export const fullDpr = 1.6

// Один пробный шаг по плотности пикселей. За время проезда возвращаемся
// наверх не более одного раза, а при осмотре всегда снимаем ограничение.
export function driveResolution(phone: boolean, limit: (cap: number) => void) {
  const budget = 1000 / (phone ? 30 : 60)
  // Запас на колебания подачи кадров. На телефоне при 25 FPS интервал
  // уже около 40 мс, при 27–30 FPS сохраняем полное разрешение.
  const deadline = budget + 4
  let dpr = 0,
    reduced = false,
    retried = false,
    blocked = false
  let before = 0,
    skip = 0,
    poor = 0,
    good = 0
  let count = 0,
    elapsed = 0,
    late = 0,
    at30 = 0

  function clearWindow() {
    count = elapsed = late = at30 = 0
  }
  function pause() {
    clearWindow()
    poor = good = 0
    // Первый интервал после пробуждения не принадлежит целиком езде.
    skip = Math.max(skip, 1)
  }
  function change(lower: boolean) {
    reduced = lower
    // При тяжёлом перегрузе сразу выбираем меньший буфер, без второго
    // перераспределения. При DPR 1,6 это 1,1 против обычных 1,25.
    const scale = before > budget * 1.45 ? 0.68 : 0.78
    limit(lower ? Math.max(1, Math.round(dpr * scale * 20) / 20) : fullDpr)
    // Изменение буфера и первые кадры на новом размере не входят в сравнение.
    skip = 600
    pause()
  }

  function frame(ms: number, mode: 'hold' | 'drive' | 'park', deviceDpr: number) {
    if (mode === 'hold') return pause()
    const base = Math.min(fullDpr, Math.max(1, deviceDpr))
    if (mode === 'park' || base !== dpr) {
      if (reduced) change(false)
      dpr = base
      blocked = retried = false
      before = 0
      return pause()
    }
    if (blocked || dpr < 1.15) return
    if (!(ms > 0 && ms < 200)) return pause()
    if (skip > 0) {
      skip -= ms
      return
    }
    count++
    elapsed += ms
    if (ms > deadline) late++
    if (Math.abs(ms - 1000 / 30) < 2.5) at30++
    if (elapsed < 1600 || count < 20) return
    const mean = elapsed / count
    // Равномерные 30 Гц рабочего стола неотличимы от лимита дисплея.
    const slow = late > count * 0.32 && mean > deadline && at30 < count * 0.85
    clearWindow()
    if (!reduced) {
      poor = slow ? poor + 1 : 0
      if (poor >= 2) {
        before = mean
        change(true)
      }
      return
    }
    if (before && mean > before * 0.9) {
      // При ограничении процессором потеря чёткости бессмысленна.
      blocked = true
      change(false)
      return
    }
    before = 0
    good = mean < budget * 1.05 ? good + 1 : 0
    if (!retried && good >= 8) {
      retried = true
      change(false)
    }
  }
  return { frame, pause }
}
