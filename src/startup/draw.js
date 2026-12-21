// Одинаковая шкала времени для основного потока и OffscreenCanvas.
// performance.timeOrigin у страницы и рабочего потока различается.
function wheelPose({ start, finish, speed, paused, reduced, overlap = 240 }, now) {
  if (reduced) return { assembly: 1, phase: 0, omega: 0 }
  const elapsed = Math.max(0, (paused ?? now) - start)
  // Спицы уже видны, пока ещё проступает протектор. Перекрываем эти
  // фазы, чтобы готовый рисунок не замирал перед первым поворотом.
  const rolling = Math.max(0, elapsed - finish + overlap) / 1000
  // Интеграл плавного разгона до линейных 1,6 м/с за 320 мс.
  const t = Math.min(rolling / 0.32, 1)
  return {
    assembly: Math.min(1, elapsed / finish),
    omega: speed * t * t * (3 - 2 * t),
    phase: speed * (0.32 * t ** 3 * (1 - t / 2) + Math.max(0, rolling - 0.32)),
  }
}

function animateWheel(painter, surface) {
  let frame, clock, spin
  function stop() {
    cancelAnimationFrame(frame)
    spin?.cancel()
    spin = undefined
  }
  function draw() {
    const time = performance.now()
    const pose = clock.pose ?? wheelPose(clock, performance.timeOrigin + time)
    painter.draw(pose)
    if (clock.reduced || clock.pose) return
    // Только запасной путь в окне. После разгона композитор может вращать
    // последний рисунок даже при занятом JS. При lock снова рисуем точный угол.
    if (clock.preparing && pose.omega === clock.speed && surface?.animate) {
      spin = surface.animate(
        { transform: ['rotate(0turn)', 'rotate(1turn)'] },
        { duration: (2000 * Math.PI) / clock.speed, iterations: Infinity },
      )
      spin.startTime = time
      return
    }
    frame = requestAnimationFrame(draw)
  }
  return {
    update(next) {
      stop()
      clock = next
      if (clock.paused !== null) return
      painter.resize?.(clock.size)
      draw()
    },
    dispose() {
      stop()
      painter.dispose()
    },
  }
}

function wheelShader(canvas, { kind, rim, count, tread, extent, fragment }, lost) {
  const gl = canvas.getContext('webgl2', { alpha: false, depth: false, antialias: false })
  if (!gl) return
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
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return
  }
  gl.useProgram(program)
  const location = (name) => gl.getUniformLocation(program, name)
  const state = location('state')
  gl.uniform4f(location('profile'), kind, rim, count, tread)
  canvas.addEventListener('webglcontextlost', lost)
  return {
    resize(size) {
      if (canvas.width === size && canvas.height === size) return
      canvas.width = canvas.height = size
      gl.viewport(0, 0, size, size)
    },
    draw({ assembly, phase }) {
      gl.uniform3f(state, assembly, phase, extent)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost)
      if (!gl.isContextLost()) {
        gl.useProgram(null)
        gl.deleteProgram(program)
        gl.getExtension('WEBGL_lose_context')?.loseContext()
      }
    },
  }
}

function wheelWorker() {
  let loop
  const lost = () => self.postMessage('lost')
  self.onmessage = ({ data }) => {
    if (data.canvas) {
      const gpu = wheelShader(data.canvas, data.options, lost)
      if (!gpu) return lost()
      loop = animateWheel(gpu)
    }
    if (data.clock) loop?.update(data.clock)
  }
}

// Единственный источник цели — отчёт загрузчика. После долгой задачи или сна
// не переносим всё пропущенное время в один видимый кадр.
function mountMeter(element) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const number = element.firstElementChild
  // При повторе запроса сохраняем и дробную часть уже нарисованной полосы.
  const fraction = Number(element.style.getPropertyValue('--loaded'))
  let value = Math.max(Number(number.textContent), fraction * 100)
  let target = value
  let frame, last
  function paint(next) {
    value = next
    element.style.setProperty('--loaded', value / 100)
    const text = String(Math.floor(value))
    if (number.textContent !== text) number.textContent = text
  }
  function draw(time) {
    const dt = Math.max(0, Math.min(32, time - last))
    last = time
    // Раскладываем малые шаги подготовки сцены на несколько кадров.
    // После первого кадра сцены сразу догоняем последние проценты.
    const rate = (target === 100 ? 0.1 : 0.01) + (target - value) / 168
    paint(Math.min(target, value + dt * rate))
    frame = value < target ? requestAnimationFrame(draw) : undefined
  }
  function schedule() {
    if (document.hidden || value === target || frame !== undefined) return
    if (motion.matches) return paint(target)
    last = performance.now()
    frame = requestAnimationFrame(draw)
  }
  function sync() {
    cancelAnimationFrame(frame)
    frame = undefined
    schedule()
  }
  document.addEventListener('visibilitychange', sync)
  motion.addEventListener('change', sync)
  return {
    update(percent) {
      target = percent
      schedule()
    },
    get complete() {
      return value === 100
    },
    dispose() {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', sync)
      motion.removeEventListener('change', sync)
    },
  }
}
