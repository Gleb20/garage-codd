// Метки rAF и вызовов WebGL в одном времени окна. Синхронно GPU не ждём.
export function trace() {
  const gl = WebGL2RenderingContext.prototype
  const p = (window.probe = { shader: [], raf: 0 })
  requestAnimationFrame(function tick(t) {
    p.raf = t
    requestAnimationFrame(tick)
  })
  for (const key of [
    'compileShader',
    'linkProgram',
    'getProgramInfoLog',
    'getShaderInfoLog',
    'getProgramParameter',
  ]) {
    const fn = gl[key]
    gl[key] = function (...args) {
      const t = performance.now(),
        value = fn.apply(this, args)
      p.shader.push({ key, t, ms: performance.now() - t, stage: !!this.canvas.closest('.stage') })
      return value
    }
  }
}

export function observe() {
  const { gl, scene, camera, roadScene, environment, sim, GLTFLoader } = inspectPoer
  const c = gl.getContext()
  const debug = c.getExtension('WEBGL_debug_renderer_info')
  const timer = c.getExtension('EXT_disjoint_timer_query_webgl2')
  const bits = timer && c.getQuery(timer.TIME_ELAPSED_EXT, timer.QUERY_COUNTER_BITS_EXT)
  const pending = [],
    phases = {},
    loads = []
  let name,
    previous,
    raf,
    query,
    frame,
    discarded = 0
  const now = () => performance.now()
  const blank = () => ({ cpu: 0, calls: 0, tris: 0, passes: 0, gpu: null, parts: {} })
  const info = gl.info.render
  function poll() {
    if (!pending.length) return
    const invalid = c.getParameter(timer.GPU_DISJOINT_EXT)
    while (pending.length) {
      const { query, row } = pending[0]
      if (!invalid && !c.getQueryParameter(query, c.QUERY_RESULT_AVAILABLE)) break
      pending.shift()
      const ns = invalid ? 0 : c.getQueryParameter(query, c.QUERY_RESULT)
      if (!ns || ns > 1e9) {
        row.gpu = null
        discarded++
      } else {
        row.gpu = ns / 1e6
      }
      c.deleteQuery(query)
    }
  }
  const parse = GLTFLoader.prototype.parse
  GLTFLoader.prototype.parse = function (bytes, path, done, fail) {
    const step = { name, start: now() }
    loads.push(step)
    return parse.call(
      this,
      bytes,
      path,
      (model) => {
        step.decoded = now()
        done(model)
      },
      fail,
    )
  }
  const update = roadScene.update
  roadScene.update = function (...args) {
    const last = loads.at(-1)
    if (last?.decoded && !last.seen) last.seen = now()
    if (frame && !frame.update) frame.update = now()
    return update.apply(this, args)
  }
  const illuminate = roadScene.illuminate
  roadScene.illuminate = function (...args) {
    const start = now()
    const result = illuminate.apply(this, args)
    if (frame) frame.lightMs = (frame.lightMs || 0) + now() - start
    return result
  }
  const { mirror } = inspectPoer
  let reflecting = false
  const reflect = mirror.update
  mirror.update = function (...args) {
    reflecting = true
    try {
      return reflect.apply(this, args)
    } finally {
      reflecting = false
    }
  }
  const render = gl.render
  gl.render = function (world, view, ...rest) {
    const target = gl.getRenderTarget()
    const screen = world === scene && camera === view && !target
    if (!name) {
      const v = render.call(this, world, view, ...rest)
      if (screen) {
        previous = now()
        raf = probe.raf
        poll()
      }
      return v
    }
    const key = screen
      ? 'screen'
      : world !== scene
        ? 'filter'
        : reflecting
          ? 'mirror'
          : target?.isWebGLCubeRenderTarget
            ? 'probe'
            : 'extra'
    const part = (frame.parts[key] ??= {
      cpu: 0,
      calls: 0,
      tris: 0,
      passes: 0,
    })
    part.passes++
    frame.passes++
    if (bits && !query) {
      query = c.createQuery()
      if (query) c.beginQuery(timer.TIME_ELAPSED_EXT, query)
    }
    const calls = info.calls,
      tris = info.triangles
    const nested = [frame.cpu, frame.calls, frame.tris]
    const start = now()
    if (frame.update && frame.passes === 1) frame.beforeRender = start - frame.update
    const value = render.call(this, world, view, ...rest)
    const end = now()
    if (screen && query) {
      c.endQuery(timer.TIME_ELAPSED_EXT)
      pending.push({ query, row: frame })
      query = null
    }
    for (const [i, k, v] of [
      [0, 'cpu', end - start],
      [1, 'calls', info.calls - calls],
      [2, 'tris', info.triangles - tris],
    ]) {
      const own = v - (frame[k] - nested[i])
      frame[k] += own
      part[k] += own
    }
    if (screen) {
      Object.assign(frame, {
        t: end,
        raf: probe.raf - raf,
        submit: end - previous,
        updateToSubmit: frame.update ? end - frame.update : null,
        s: sim.road.s,
        x: sim.road.x,
        clock: sim.boat?.clock,
        distance: sim.road.distance,
        phase: environment.light.phase,
        rain: environment.weather.rain,
        wet: environment.weather.wet,
        model: sim.current,
        mode: sim.mode,
        programs: gl.info.programs.length,
        textures: gl.info.memory.textures,
        mib: bench.memory().estimatedMiB,
        legacyMib: bench.memory().legacyMiB,
        wake: sim.boat
          ? (inspectPoer.rig.wake.sternIndices ??
            inspectPoer.rig.wake.mesh.geometry.drawRange.count)
          : undefined,
      })
      phases[name].push(frame)
      previous = end
      raf = probe.raf
      frame = blank()
      gl.info.reset()
      if (phases[name].length % 6 === 0) poll()
    }
    return value
  }
  window.markPhase = (next) => {
    if (query) throw Error('Незакрытая выборка GPU')
    name = next
    frame = next ? blank() : null
    if (next) {
      phases[next] = []
      gl.info.reset()
    }
  }
  window.endTrace = async () => {
    for (let i = 0; i < 60 && pending.length; i++) await new Promise(requestAnimationFrame)
    for (const { row, query } of pending) {
      row.gpu = null
      c.deleteQuery(query)
    }
    if (c.isContextLost()) throw Error('Контекст потерян')
    return {
      phases,
      loads,
      shader: probe.shader,
      marks: Object.fromEntries(
        performance
          .getEntriesByType('mark')
          .filter((e) => e.name.startsWith('garage:'))
          .map((e) => [e.name.slice(7), e.startTime]),
      ),
      discarded,
      pending: pending.length,
      bits,
      modelRequests: performance
        .getEntriesByType('resource')
        .filter((e) => new URL(e.name).pathname.endsWith('.glb'))
        .map((e) => [new URL(e.name).pathname, e.startTime, e.responseEnd, e.transferSize]),
      gpu: debug && c.getParameter(debug.UNMASKED_RENDERER_WEBGL),
      buffer: [c.drawingBufferWidth, c.drawingBufferHeight],
      deviceDpr: devicePixelRatio,
      renderDpr: gl.getPixelRatio(),
      memory: bench.memory(),
    }
  }
}
