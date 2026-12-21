import type { useGarage } from './useGarage.ts'
import type { conditions } from '../simulation/conditions.ts'
import type { traffic } from '../simulation/traffic.ts'
import type { WebGLRenderer } from 'three'
import type { addAfterEffect, addTail } from '@react-three/fiber'

const round = (n: number) => Math.round(n * 10) / 10

// Частоты по микросекундам. Сортируем только по запросу отчёта.
export function intervals() {
  const bins = new Map<number, number>()
  let count = 0,
    total = 0,
    max = 0,
    over50 = 0,
    over100 = 0
  return {
    add(ms: number) {
      const us = Math.round(ms * 1000)
      if (us <= 0) return
      bins.set(us, (bins.get(us) ?? 0) + 1)
      count++
      total += us
      max = Math.max(max, us)
      if (us > 50000) over50++
      if (us > 100000) over100++
    },
    report() {
      const sorted = [...bins.keys()].sort((a, b) => a - b)
      function percentile(p: number) {
        let rank = Math.ceil(count * p)
        for (const us of sorted) if ((rank -= bins.get(us)!) <= 0) return round(us / 1000)
        return null
      }
      return {
        count,
        fps: total ? round((1e6 * count) / total) : null,
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
        maxMs: count ? round(max / 1000) : null,
        over50,
        over100,
      }
    },
  }
}

type Controls = ReturnType<typeof useGarage>
type Kind = 'swap' | 'trip' | 'display' | 'night' | 'rain'
type Clips = { Display?: { active: boolean; t: number; d: number }; Warning?: { active: boolean } }
type Action = {
  kind: Kind
  from: string
  mode: string
  to: string | boolean
  clickMs: number
  commitMs: number
  responseMs: number | null
  warningMs?: number
  programsAtClick?: number
  programsBefore?: number
  programsAtWarning?: number
  programsAfter?: number
  sceneMs: number | null
  doneMs: number | null
  status: 'pending' | 'done' | 'failed' | 'cancelled' | 'hidden'
  raf: ReturnType<typeof intervals>
}

type MapSample = {
  path: string
  startMs: number
  fetchMs?: number
  decodeMs?: number
  initStartMs?: number
  initTextureMs?: number
  nextRafMs?: number
  initToNextRafMs?: number
  status: 'pending' | 'done' | 'failed' | 'cancelled' | 'hidden'
}

const browser = {
  now: () => performance.now(),
  request: (fn: FrameRequestCallback) => requestAnimationFrame(fn),
  cancel: (id: number) => cancelAnimationFrame(id),
}

export function createPerf(clock = browser) {
  const raf = intervals()
  const actions: Action[] = []
  const inspectionMaps: MapSample[] = []
  const programs = () => renderer?.info.programs?.length
  const pending = new Map<Kind, Action>()
  const submitted = new Map<Action, number>()
  const pauses: { start: number; end?: number }[] = []
  let renderer: WebGLRenderer | undefined
  let previous: Controls | undefined
  let clicked: number | undefined
  let hidden = false
  let last: number | undefined
  let firstWarningMs: number | null = null
  let timer: number | undefined, tick: number | undefined

  // Даже на спящей стоянке при выборе машины возможен синхронный разбор GLB.
  // Берём ближайший такт после команды и продолжаем без сцены только до загрузки.
  function measure(time: number) {
    for (const action of pending.values()) {
      action.responseMs ??= round(clock.now() - action.clickMs)
      if (tick !== undefined) action.raf.add(time - tick)
    }
    tick = time
  }
  function schedule() {
    timer ??= clock.request(sample)
  }
  function sample(time: number) {
    timer = undefined
    measure(time)
    // Цена финального render может проявиться лишь на следующем такте.
    // Завершение действия остаётся привязано к отправке кадра.
    for (const [action, end] of submitted) {
      if (time <= end) continue
      action.raf.add(time - end)
      submitted.delete(action)
    }
    if (submitted.size || (previous?.pending && pending.has('swap'))) schedule()
  }

  function stop(kind: Kind, status: Action['status'] = 'cancelled') {
    const item = pending.get(kind)
    if (!item) return
    item.status = status
    pending.delete(kind)
  }

  function commit(c: Controls) {
    const old = previous
    previous = c
    const click = clicked
    clicked = undefined
    if (hidden || !old?.ok || !c.ok) return
    function start(kind: Kind, to: Action['to']) {
      stop(kind)
      if (click === undefined || !old) return
      const item: Action = {
        kind,
        from: old.current,
        mode: old.mode,
        to,
        clickMs: click,
        commitMs: round(clock.now() - click),
        responseMs: null,
        sceneMs: null,
        doneMs: null,
        status: 'pending',
        raf: intervals(),
      }
      if (kind === 'display') item.programsAtClick = item.programsBefore = programs()
      actions.push(item)
      if (actions.length > 100) actions.shift()
      pending.set(kind, item)
      if (pending.size === 1) tick = last
      schedule()
    }
    if (c.pending && c.pending !== old.pending) start('swap', c.pending)
    else if (old.pending && !c.pending && c.request.id !== old.pending)
      stop('swap', c.failure === old.pending ? 'failed' : 'cancelled')
    if (old.park !== c.park) start('trip', c.park ? 'park' : 'drive')
    if (old.current === 'poer' && !!old.active.display !== !!c.active.display) {
      if (c.request.point === 'display') start('display', !!c.active.display)
      else stop('display')
    }
    if (old.night !== c.night) start('night', c.night)
    if (old.rain !== c.rain) start('rain', c.rain)
  }

  function frame(
    time: number,
    sim: ReturnType<typeof traffic>,
    env: ReturnType<typeof conditions>,
    clips?: Clips,
  ) {
    if (hidden || !previous?.ok) return
    if (last !== undefined) raf.add(time - last)
    last = time
    // Порядок вызовов R3F и sample зависит от того, спала ли сцена.
    // Дубликат с тем же timestamp не образует ещё один интервал.
    if (pending.size) measure(time)
    if (sim.current === 'poer' && clips?.Warning?.active && firstWarningMs === null)
      firstWarningMs = round(clock.now())
    for (const item of pending.values()) {
      const { kind, to } = item
      let done = false
      if (kind === 'swap') {
        done = sim.current === to
        if (!done && sim.mode !== 'swap') continue
      } else if (kind === 'trip') {
        done = sim.road.mode === to
        if (!done && sim.mode !== (to === 'park' ? 'enter' : 'leave')) continue
      } else if (kind === 'display') {
        const clip = clips?.Display
        if (!clip || sim.current !== 'poer') continue
        if (clip.active !== to) {
          // Пока едем к стоянке, программы окружения тоже могут измениться.
          item.programsBefore = programs()
          continue
        }
        if (to && clips?.Warning?.active && item.warningMs === undefined) {
          item.warningMs = round(clock.now() - item.clickMs)
          item.programsAtWarning = programs()
        }
        done = clip.t === (to ? clip.d : 0)
        if (done) item.programsAfter = programs()
      } else {
        if (env.target[kind] !== to) continue
        const { clouds, rain, wet } = env.weather
        done =
          kind === 'night'
            ? env.light.phase === Number(to)
            : clouds === Number(to) && rain === clouds && wet === clouds
      }
      const elapsed = round(clock.now() - item.clickMs)
      item.sceneMs ??= elapsed
      if (done) {
        item.doneMs = elapsed
        stop(kind, 'done')
        submitted.set(item, time)
        schedule()
      }
    }
  }

  function sleep() {
    last = undefined
    if (!previous?.pending) tick = undefined
  }
  function visibility(value: boolean) {
    if (hidden === value) return
    hidden = value
    sleep()
    clicked = undefined
    if (hidden) {
      pauses.push({ start: clock.now() })
      for (const kind of pending.keys()) stop(kind, 'hidden')
      submitted.clear()
      if (timer !== undefined) clock.cancel(timer)
      timer = undefined
    } else pauses.at(-1)!.end = clock.now()
  }
  function inspectionMap(path: string, signal: AbortSignal) {
    let start = clock.now()
    const sample: MapSample = { path, startMs: round(start), status: 'pending' }
    inspectionMaps.push(sample)
    if (inspectionMaps.length > 300) inspectionMaps.shift()
    const epoch = hidden ? -1 : pauses.length
    const interrupted = () => hidden || pauses.length !== epoch
    const cancel = () => finish('cancelled')
    function finish(status: MapSample['status']) {
      signal.removeEventListener('abort', cancel)
      if (sample.status === 'pending') sample.status = interrupted() ? 'hidden' : status
    }
    signal.addEventListener('abort', cancel, { once: true })
    return {
      fetched() {
        const now = clock.now()
        sample.fetchMs = round(now - start)
        start = now
      },
      decoded() {
        sample.decodeMs = round(clock.now() - start)
      },
      uploading() {
        start = clock.now()
        sample.initStartMs = round(start)
      },
      uploaded(frame: number) {
        sample.initTextureMs = round(clock.now() - start)
        finish('done')
        // Интервал между тактами браузера, включая работу остальной сцены.
        if (sample.status === 'done')
          clock.request((next) => {
            if (interrupted()) return
            sample.nextRafMs = round(next - frame)
            sample.initToNextRafMs = round(clock.now() - start)
          })
      },
      failed() {
        if (sample.status !== 'pending') return
        const elapsed = round(clock.now() - start)
        if (sample.initStartMs !== undefined) sample.initTextureMs = elapsed
        else if (sample.fetchMs === undefined) sample.fetchMs = elapsed
        else sample.decodeMs ??= elapsed
        finish('failed')
      },
    }
  }

  function summary() {
    return {
      raf: raf.report(),
      firstWarningMs,
      inspectionMaps: inspectionMaps.map((sample) => ({ ...sample })),
      actions: actions.map((item) => ({
        ...item,
        clickMs: round(item.clickMs),
        raf: item.raf.report(),
      })),
    }
  }

  return {
    click(event: { timeStamp: number }) {
      const now = clock.now()
      clicked = event.timeStamp > 0 && event.timeStamp <= now ? event.timeStamp : now
    },
    commit,
    inspectionMap,
    frame,
    sleep,
    visibility,
    summary,
    listen() {
      const change = () => visibility(document.hidden)
      change()
      document.addEventListener('visibilitychange', change)
      return () => {
        document.removeEventListener('visibilitychange', change)
        visibility(true)
      }
    },
    watch(
      onFrame: typeof addAfterEffect,
      onSleep: typeof addTail,
      gl: WebGLRenderer,
      sim: ReturnType<typeof traffic>,
      environment: ReturnType<typeof conditions>,
      clips: () => Clips | undefined,
      waitingForRain: () => boolean,
    ) {
      renderer = gl
      const after = onFrame((time) => frame(time, sim, environment, clips()))
      const tail = onSleep(() => {
        // На стоянке дождь сам заказывает следующий кадр через таймер.
        if (!waitingForRain()) sleep()
      })
      return () => {
        after()
        tail()
        sleep()
        renderer = undefined
      }
    },
    report() {
      const gl = renderer!
      const canvas = gl.domElement
      const marks = performance
        .getEntriesByType('mark')
        .filter(
          (m) =>
            m.name.startsWith('garage:') &&
            !pauses.some((p) => p.start <= m.startTime && m.startTime < (p.end ?? Infinity)),
        )
        .map((m) => ({ name: m.name, startTime: round(m.startTime) }))
      return JSON.stringify({
        vehicle: previous?.current,
        mode: previous?.mode,
        start: document.documentElement.dataset.start,
        viewport: [innerWidth, innerHeight],
        deviceDpr: devicePixelRatio,
        canvas: [canvas.clientWidth, canvas.clientHeight],
        buffer: [canvas.width, canvas.height],
        renderDpr: gl.getPixelRatio(),
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        pauses,
        marks,
        ...summary(),
      })
    },
  }
}
