// Встраивается Vite внутрь блока запуска HTML. Все размеры профиля в метрах.
// Нулевая поза WheelSpin_FR, вид с +X. Направление движения −Z справа на экране.
function mountWheel(host, id) {
  const { kind, radius, rimRadius, count, tread } = {
    poer: { kind: 0, radius: 0.386, rimRadius: 0.243, count: 6, tread: 72 },
    moskvich: { kind: 1, radius: 0.32985, rimRadius: 0.229, count: 5, tread: 72 },
    kamaz: { kind: 2, radius: 0.612, rimRadius: 0.321, count: 10, tread: 32 },
    bus: { kind: 3, radius: 0.51, rimRadius: 0.299, count: 8, tread: 72 },
  }[id]
  const rim = rimRadius / radius
  const extent = 1.055
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const canvas = document.createElement('canvas')
  const speed = 1.6 / radius
  let phase = 0,
    omega = 0,
    assembly = 0,
    fast = false
  let frame, last, painter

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
      rimDiameter: diameter * rim,
      x: left + width / 2,
      y: top + width / 2,
      assembly,
      phase,
      omega,
      fast,
    }
  }

  function shader(gl, fragment) {
    const program = gl.createProgram()
    function attach(type, code) {
      const part = gl.createShader(type)
      gl.shaderSource(part, code)
      gl.compileShader(part)
      gl.attachShader(program, part)
      gl.deleteShader(part)
    }
    attach(
      gl.VERTEX_SHADER,
      `#version 300 es
      out vec2 uv;
      void main(){
        uv=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
        gl_Position=vec4(uv,0.,1.);
      }`,
    )
    attach(gl.FRAGMENT_SHADER, fragment)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program)
      return
    }
    gl.useProgram(program)
    const location = (name) => gl.getUniformLocation(program, name)
    const state = location('state')
    gl.uniform4f(location('profile'), kind, rim, count, tread)
    host.append(canvas)
    canvas.addEventListener('webglcontextlost', fallback)
    return {
      resize() {
        const size = Math.min(960, Math.ceil(host.clientWidth * Math.max(1.5, devicePixelRatio)))
        canvas.width = canvas.height = size
        gl.viewport(0, 0, size, size)
      },
      draw() {
        gl.uniform3f(state, assembly, phase, extent)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      },
      dispose() {
        canvas.removeEventListener('webglcontextlost', fallback)
        canvas.remove()
        if (!gl.isContextLost()) {
          gl.useProgram(null)
          gl.deleteProgram(program)
          gl.getExtension('WEBGL_lose_context')?.loseContext()
        }
      },
    }
  }

  function fallback() {
    painter?.dispose()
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
    painter = {
      draw() {
        group.setAttribute('transform', 'rotate(' + (phase * 180) / Math.PI + ')')
        const show = (part, t) => part.setAttribute('opacity', Math.min(1, Math.max(0, t)))
        show(tyre, (assembly - 0.62) * 3)
        show(face, (assembly - 0.27) * 3)
        show(hub, 0.35 + assembly * 5)
      },
      dispose: () => svg.remove(),
    }
    painter.draw()
  }

  // Доля сборки управляет только рисунком. Счётчик 22A от неё не зависит.
  // После сборки интегрируем плавный разгон за 320 мс до скорости качения.
  let rolling = 0
  function tick(now) {
    const dt = last == null ? 0 : Math.max(0, now - last) / 1000
    last = now
    const duration = fast ? 0.23 : 0.96
    const remaining = (1 - assembly) * duration
    assembly = Math.min(1, assembly + dt / duration)
    rolling += Math.max(0, dt - remaining)
    const t = Math.min(rolling / 0.32, 1)
    omega = speed * t * t * (3 - 2 * t)
    phase = speed * (0.32 * t ** 3 * (1 - t / 2) + Math.max(0, rolling - 0.32))
    painter.draw()
    frame = requestAnimationFrame(tick)
  }

  function sync() {
    cancelAnimationFrame(frame)
    last = undefined
    if (document.hidden) return
    painter.resize?.()
    if (motion.matches) {
      assembly = 1
      phase = omega = rolling = 0
      painter.draw()
    } else tick(performance.now())
  }

  let gl
  try {
    gl = canvas.getContext('webgl2', { alpha: false, depth: false, antialias: false })
    if (gl) painter = shader(gl, 'wheel.frag')
  } catch {
    // Отказ контекста заставки не должен блокировать загрузчик приложения.
  }
  if (!painter) {
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    fallback()
  }
  document.addEventListener('visibilitychange', sync)
  motion.addEventListener('change', sync)
  window.addEventListener('resize', sync)
  sync()

  return {
    sample,
    progress(percent) {
      if (assembly === 1) return
      if (percent >= 60) fast = true
      if (percent === 100) {
        assembly = 1
        painter.draw()
      }
    },
    dispose() {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', sync)
      motion.removeEventListener('change', sync)
      window.removeEventListener('resize', sync)
      painter.dispose()
    },
  }
}
