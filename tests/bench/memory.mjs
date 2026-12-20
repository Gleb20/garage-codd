// Installed before application scripts, including before THREE uploads textures.
// Storage is a logical estimate, excluding driver alignment, renderbuffers and CPU copies.
export function instrumentation(detail = false) {
  const gl2 = WebGL2RenderingContext.prototype
  const bpp = new Map([
    [gl2.R8, 1],
    [gl2.RG8, 2],
    [gl2.RGB8, 3],
    [gl2.SRGB8, 3],
    [gl2.RGBA, 4],
    [gl2.RGBA8, 4],
    [gl2.SRGB8_ALPHA8, 4],
    [gl2.RGBA16F, 8],
    [gl2.RGBA32F, 16],
    [gl2.RG16F, 4],
    [gl2.DEPTH_COMPONENT16, 2],
    [gl2.DEPTH_COMPONENT24, 4],
    [gl2.DEPTH_COMPONENT32F, 4],
    [gl2.DEPTH24_STENCIL8, 4],
  ])
  const allocated = new WeakMap(),
    untracked = new Set()
  const allocations = new Map()
  let bytes = 0,
    peakBytes = 0,
    legacy = 0,
    peakLegacy = 0
  // В живом прогоне не вызываем синхронный getParameter на каждом mipmap.
  const bindings = new WeakMap()
  if (detail) {
    const { activeTexture, bindTexture } = gl2
    gl2.activeTexture = function (unit) {
      const ctx = bindings.get(this) ?? { slots: [] }
      ctx.slot = (unit - this.TEXTURE0) * 2
      bindings.set(this, ctx)
      activeTexture.call(this, unit)
    }
    gl2.bindTexture = function (target, texture) {
      const ctx = bindings.get(this) ?? { slots: [], slot: 0 }
      if (target === this.TEXTURE_2D || target === this.TEXTURE_CUBE_MAP)
        ctx.slots[ctx.slot + Number(target === this.TEXTURE_CUBE_MAP)] = texture
      bindings.set(this, ctx)
      bindTexture.call(this, target, texture)
    }
  }
  function bound(gl, target) {
    if (!detail)
      return gl.getParameter(
        target === gl.TEXTURE_2D ? gl.TEXTURE_BINDING_2D : gl.TEXTURE_BINDING_CUBE_MAP,
      )
    const ctx = bindings.get(gl)
    return ctx?.slots[ctx.slot + Number(target !== gl.TEXTURE_2D)]
  }
  function account(gl, target, level, format, width, height, storage = 0) {
    if (!bpp.has(format)) {
      untracked.add(format)
      return
    }
    const cube = target !== gl.TEXTURE_2D
    const handle = bound(gl, target)
    if (!handle) return
    const item = allocated.get(handle) ?? { cube, bytes: 0, legacy: 0, parts: new Map() }
    const old = item.bytes
    const count = storage || 1
    let size = 0
    for (let i = 0; i < count; i++) {
      const n = Math.max(1, width >> i) * Math.max(1, height >> i) * bpp.get(format)
      size += n
      const first = cube && !storage ? target - gl.TEXTURE_CUBE_MAP_POSITIVE_X : 0
      for (let face = first; face < first + (storage && cube ? 6 : 1); face++) {
        const key = 6 * (level + i) + face
        item.bytes += n - (item.parts.get(key) || 0)
        item.parts.set(key, n)
      }
    }
    if (!level) {
      Object.assign(item, { width, height, format, storage, generated: false })
      legacy -= item.legacy
      item.legacy = size * (cube ? 6 : 1)
      legacy += item.legacy
      peakLegacy = Math.max(peakLegacy, legacy)
    }
    allocated.set(handle, item)
    if (detail === true) allocations.set(handle, item)
    bytes += item.bytes - old
    peakBytes = Math.max(peakBytes, bytes)
  }
  const { texStorage2D, texImage2D, generateMipmap, deleteTexture } = gl2
  gl2.texStorage2D = function (...args) {
    texStorage2D.apply(this, args)
    const [target, count, format, w, h] = args
    account(this, target, 0, format, w, h, count)
  }
  gl2.texImage2D = function (...args) {
    texImage2D.apply(this, args)
    const [target, level, format, w, h, image] = args
    if (detail || !level)
      account(
        this,
        target,
        level,
        format,
        args.length === 6 ? image.width : w,
        args.length === 6 ? image.height : h,
      )
  }
  if (detail)
    gl2.generateMipmap = function (target) {
      generateMipmap.call(this, target)
      const item = allocated.get(bound(this, target))
      // Неизменяемое хранилище уже включает все выделенные уровни.
      if (!item || item.storage || item.generated) return
      const { width, height, cube, format } = item
      const count = 1 + Math.floor(Math.log2(Math.max(width, height)))
      for (let i = 1; i < count; i++) {
        const n = Math.max(1, width >> i) * Math.max(1, height >> i) * bpp.get(format)
        for (let face = 0; face < (cube ? 6 : 1); face++) {
          const key = 6 * i + face
          const delta = n - (item.parts.get(key) || 0)
          item.bytes += delta
          bytes += delta
          item.parts.set(key, n)
        }
      }
      item.generated = true
      peakBytes = Math.max(peakBytes, bytes)
    }
  gl2.deleteTexture = function (handle) {
    const item = allocated.get(handle)
    bytes -= item?.bytes || 0
    legacy -= item?.legacy || 0
    allocated.delete(handle)
    allocations.delete(handle)
    deleteTexture.call(this, handle)
  }
  const state = (window.bench = {
    allocations: () =>
      [...allocations.values()].map(({ parts, ...item }) => ({
        ...item,
        levels: new Set(Array.from(parts.keys(), (k) => Math.floor(k / 6))).size,
      })),
    memory: () => ({
      estimatedMiB: (detail ? bytes : legacy) / 2 ** 20,
      peakEstimatedMiB: (detail ? peakBytes : peakLegacy) / 2 ** 20,
      ...(detail && { legacyMiB: legacy / 2 ** 20, peakLegacyMiB: peakLegacy / 2 ** 20 }),
      untrackedFormats: [...untracked],
    }),
  })
  let api
  Object.defineProperty(window, 'inspectPoer', {
    configurable: true,
    get: () => api,
    set(value) {
      api = value
      if (!api) return
      const { gl, scene, camera } = api
      const render = gl.render
      gl.info.autoReset = false
      gl.render = function (world, view, ...rest) {
        const result = render.call(this, world, view, ...rest)
        if (world === scene && view === camera && !gl.getRenderTarget()) {
          state.modelSubmitMs = performance.now()
          gl.render = render
          // The next animation frame is a proxy for first display, not a GPU fence.
          const visible = () => {
            if (document.querySelector('main.ready')) state.modelFrameMs = performance.now()
            else requestAnimationFrame(visible)
          }
          requestAnimationFrame(visible)
        }
        return result
      }
    },
  })
}
