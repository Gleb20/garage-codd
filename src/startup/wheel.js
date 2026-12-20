// Встраивается Vite внутрь блока запуска HTML. Все размеры профиля в метрах.
// Нулевая поза WheelSpin_FR, вид с +X. Направление движения −Z справа на экране.
function mountWheel(host, id) {
  const { kind, radius, rimRadius, count, tread, shoulder, lip, depth } = {
    poer: {
      kind: 0,
      shoulder: 0.092,
      lip: 0.242,
      depth: 0.114,
      radius: 0.386,
      rimRadius: 0.243,
      count: 6,
      tread: 72,
    },
    moskvich: {
      kind: 1,
      shoulder: 0.081,
      lip: 0.232,
      depth: 0.107,
      radius: 0.32985,
      rimRadius: 0.229,
      count: 5,
      tread: 72,
    },
    kamaz: {
      kind: 2,
      shoulder: 0.074,
      lip: 0.321,
      depth: 0.144,
      radius: 0.612,
      rimRadius: 0.321,
      count: 10,
      tread: 32,
    },
    bus: {
      kind: 3,
      shoulder: 0.092,
      lip: 0.305,
      depth: 0.149,
      radius: 0.51,
      rimRadius: 0.299,
      count: 8,
      tread: 72,
    },
  }[id]
  // Номинальный радиус из профиля и внешний кант различаются. Для рисунка
  // берём вершины канта и вынос от центра по +X в поставочном GLB.
  const distance = 4.2
  const rim = ((lip / radius) * distance) / (distance + shoulder - depth)
  const extent = 1.055
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const canvas = document.createElement('canvas')
  const speed = 1.6 / radius
  const now = () => performance.timeOrigin + performance.now()
  const clock = {
    start: now(),
    finish: 960,
    speed,
    fast: false,
    paused: null,
    reduced: motion.matches,
  }
  let painter

  // Координаты в CSS-пикселях области просмотра. Фаза и скорость по часовой
  // стрелке в радианах и рад/с. Читаем раскладку только по запросу и при resize.
  function sample() {
    const { left, top, width } = host.getBoundingClientRect()
    const diameter = width / extent
    return {
      id,
      radius,
      rimRadius,
      diameter,
      rimDiameter: (diameter * rimRadius) / radius,
      lipDiameter: diameter * rim,
      shoulder,
      distance,
      x: left + width / 2,
      y: top + width / 2,
      ...(clock.pose ?? wheelPose(clock, now())),
      fast: clock.fast,
      shortFlight: clock.shortFlight,
    }
  }

  function svgWheel() {
    const repeat = (n, part, shift = 0) =>
      Array.from(
        { length: n },
        (_, i) => `<g transform="rotate(${((i + shift) * 360) / n})">${part}</g>`,
      ).join('')
    const edge = rim * 100
    const metal = 'url(#wheel-steel)'
    const graphite = '#444b56'
    const black = '#10141b'
    const ring = (r, fill, y = 0) => `<circle r="${r}" cy="${-y}" fill="${fill}"/>`
    const blade = [
      '<path d="M-5-20L-16-58H16L5-20Z" fill="#707c8b"/><path d="M-5-58L0-46L5-58" fill="#252932"/>',
      `<path d="M-3-15L-32-58L-17-65L-2-17M3-15L8-67L23-63L7-15" fill="${metal}"/>`,
      ring(7.7, '#89919a', 31.5) + ring(7, black, 31.5),
      `<path d="M-10-45V-52H10V-45" fill="${black}"/><path d="M6-30L13-47L26-41L19-24" fill="#ccd2d9"/>`,
    ][kind]
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const box = extent * 100
    svg.setAttribute('viewBox', [-box, -box, 2 * box, 2 * box].join(' '))
    svg.innerHTML = `<defs>
      <linearGradient id="wheel-steel" x2="30%" y2="100%">
        <stop stop-color="#fff"/><stop offset=".45" stop-color="#909aa7"/>
        <stop offset=".75" stop-color="#576070"/><stop offset="1" stop-color="#c1ccda"/>
      </linearGradient>
      <radialGradient id="wheel-tyre"><stop offset=".5" stop-color="#10121a"/>
        <stop offset=".83" stop-color="#303643"/><stop offset="1" stop-color="#151922"/>
      </radialGradient></defs>
      <g>
        <g>${ring(100, 'url(#wheel-tyre)')}
          ${repeat(tread, kind === 2 ? '<path d="M-9-98L3-100L9-92L-3-90Z" fill="#393f49"/>' : '<path d="M-1-100L2-94" stroke="#0a0e11"/>')}
        </g>
        <g>${ring(edge, metal)}${ring(edge - 3, kind === 3 ? metal : kind === 2 ? graphite : black)}
          ${repeat(count, blade)}
        </g>
        <g>${ring(kind === 3 ? 22 : 24, kind === 3 ? black : graphite)}
        ${
          kind === 3
            ? '<path fill="#ddd" d="M-16 3V-3H-14L-11 0L-8-3H-6V3H-9V0L-11 2L-13 0V3ZM-5 3L-1-3H1L5 3H2L0 0L-2 3ZM6 3V-3H8L13 0V-3H16V3H14L9 0V3Z"/>'
            : ring(kind === 2 ? 15 : 9, metal) +
              ring(kind === 2 ? 13 : 6, black) +
              repeat(count, ring(3, metal, [16, 13, 20.6][kind]), kind === 2 ? 0.5 : 0)
        }
        </g>
      </g>`
    host.replaceChildren(svg)
    const group = svg.lastElementChild
    const [tyre, face, hub] = group.children
    return {
      draw({ assembly, phase }) {
        group.setAttribute('transform', 'rotate(' + (phase * 180) / Math.PI + ')')
        const show = (part, t) => part.setAttribute('opacity', Math.min(1, Math.max(0, t)))
        show(tyre, (assembly - 0.62) * 3)
        show(face, (assembly - 0.27) * 3)
        show(hub, 0.35 + assembly * 5)
      },
      dispose: () => svg.remove(),
    }
  }

  function fallback() {
    painter?.dispose()
    painter = animateWheel(svgWheel())
    painter.update(clock)
  }

  // Построение основной сцены занимает несколько кадров подряд. На поддерживаемых
  // устройствах шейдер рисует в тот же canvas независимо от занятости окна.
  function render() {
    const options = { kind, rim, count, tread, extent, fragment: 'wheel.frag' }
    // Статичному рисунку не нужен собственный цикл или рабочий поток.
    if (!clock.reduced && canvas.transferControlToOffscreen && window.Worker) {
      const code =
        [wheelPose, animateWheel, wheelShader, wheelWorker].join('\n') + '\nwheelWorker()'
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
      let worker
      try {
        worker = new Worker(url)
        worker.onmessage = fallback
        worker.onerror = (event) => {
          event.preventDefault()
          fallback()
        }
        const surface = canvas.transferControlToOffscreen()
        worker.postMessage({ canvas: surface, options }, [surface])
        return {
          update: () => worker.postMessage({ clock }),
          // Переданный OffscreenCanvas нельзя вернуть в окно. Для последних
          // кадров нужен синхронный draw в том же такте, что и у сцены.
          takeOver() {
            const local = document.createElement('canvas')
            const shader = wheelShader(local, options, fallback)
            this.dispose()
            if (!shader) return fallback()
            host.replaceChildren(local)
            painter = animateWheel(shader)
          },
          dispose() {
            worker.onmessage = worker.onerror = null
            worker.terminate()
            canvas.remove()
          },
        }
      } catch {
        worker?.terminate()
        // Запрет blob: или отказ передачи. Если canvas ещё доступен, используем его здесь.
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    const gpu = wheelShader(canvas, options, fallback)
    if (gpu) return animateWheel(gpu)
  }

  function sync() {
    const time = now()
    if (document.hidden) clock.paused ??= time
    else if (clock.paused !== null) {
      clock.start += time - clock.paused
      clock.paused = null
    }
    if (clock.reduced !== motion.matches) {
      clock.reduced = motion.matches
      clock.start = (clock.paused ?? time) - clock.finish
    }
    clock.size = Math.min(960, Math.ceil(host.clientWidth * Math.max(1.5, devicePixelRatio)))
    painter?.update(clock)
  }
  host.append(canvas)
  sync()
  try {
    painter = render()
  } catch {
    // Отказ контекста заставки не блокирует загрузчик приложения.
  }
  if (!painter) fallback()
  else painter.update(clock)
  document.addEventListener('visibilitychange', sync)
  motion.addEventListener('change', sync)
  window.addEventListener('resize', sync)

  return {
    sample,
    lock() {
      try {
        painter.takeOver?.()
      } catch {
        fallback()
      }
      const pose = sample()
      clock.pose = { assembly: 1, phase: pose.phase, omega: pose.omega }
      painter.update(clock)
      return pose
    },
    roll(phase) {
      if (clock.pose.phase === phase) return
      clock.pose.phase = phase
      painter.update(clock)
    },
    progress(percent, phase) {
      // Долгая загрузка последнего ресурса возможна и при ускоренной сборке.
      if (phase === 'scene')
        clock.shortFlight = clock.fast && (clock.paused ?? now()) - clock.start < 1100
      // Сокращаем только оставшуюся часть сборки, не меняя уже показанную фазу.
      if (percent < 60 || clock.reduced || (clock.fast && percent < 100)) return
      const time = clock.paused ?? now()
      const { assembly } = wheelPose(clock, time)
      if (assembly === 1) return
      clock.fast = true
      clock.finish = 520
      clock.start = time - clock.finish * (percent === 100 ? 1 : assembly)
      painter.update(clock)
    },
    dispose() {
      document.removeEventListener('visibilitychange', sync)
      motion.removeEventListener('change', sync)
      window.removeEventListener('resize', sync)
      painter.dispose()
      host.replaceChildren()
    },
  }
}
