import type { Camera, Scene, WebGLRenderer } from 'three'

type Phase = 'resources' | 'baking' | 'scene' | 'road' | 'mounted' | 'prepared' | 'frame'
export type Report = (percent: number, phase: Phase) => void

// Знаменатель фиксируется до первого ответа. Запоздалые заголовки не меняют вес
// уже полученных байтов. Декодирование — отдельная операция для каждого файла.
export function progress(sizes: Record<string, number>, report: Report) {
  const keys = Object.keys(sizes)
  const total = keys.reduce((sum, key) => sum + sizes[key], 0)
  const loaded = new Map<string, number>()
  const decoded = new Set<string>()
  let phase: Phase = 'resources'
  let percent = 4
  report(percent, phase)
  function show(value: number, next: Phase) {
    if (value === percent && phase === next) return
    phase = next
    percent = value
    report(value, next)
  }
  function update() {
    if (phase !== 'resources' && phase !== 'baking') return
    const bytes = keys.reduce((sum, key) => sum + sizes[key] * (loaded.get(key) ?? 0), 0)
    if (decoded.size === keys.length) show(84, 'scene')
    else show(Math.floor(4 + (66 * bytes) / total + (14 * decoded.size) / keys.length), phase)
  }
  return {
    transfer(key: string, fraction: number) {
      loaded.set(key, Math.max(loaded.get(key) ?? 0, fraction))
      update()
    },
    decoded(key: string) {
      decoded.add(key)
      update()
    },
    fallback() {
      show(percent, 'baking')
    },
    section(complete: number, total: number) {
      if (phase === 'scene' && total > 0 && complete > 0 && complete < total)
        show(Math.max(percent, 84 + Math.floor((6 * complete) / total)), phase)
    },
    road() {
      // Без атласа последние маски создаёт route().
      if (phase === 'scene' || (phase === 'baking' && decoded.size === keys.length - 1))
        show(90, 'road')
    },
    mounted() {
      if (phase === 'road') show(94, 'mounted')
    },
    uploaded() {
      if (phase === 'mounted' && percent === 94) show(95, phase)
    },
    lit() {
      if (phase === 'mounted' && percent === 95) show(96, phase)
    },
    prepared() {
      if (phase === 'mounted' && percent === 96) show(97, 'prepared')
    },
    frame() {
      if (phase !== 'prepared') return false
      show(100, 'frame')
      return true
    },
  }
}

export async function readBytes(response: Response, transfer: (fraction: number) => void) {
  if (!response.ok) throw Error('HTTP ' + response.status)
  // Fetch уже распаковал Content-Encoding, его байты нельзя делить на сжатую длину.
  const length = Number(response.headers.get('Content-Length'))
  const encoding = response.headers.get('Content-Encoding')
  let loaded = 0
  if (
    response.body &&
    typeof TransformStream !== 'undefined' &&
    length > 0 &&
    (!encoding || encoding === 'identity')
  ) {
    const stream = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          loaded += chunk.byteLength
          if (loaded < length) transfer(loaded / length)
          controller.enqueue(chunk)
        },
      }),
    )
    response = new Response(stream)
  }
  const bytes = await response.arrayBuffer()
  transfer(1)
  return bytes
}

// Проходы CubeCamera и рендер в текстуру не открывают заставку.
export function firstFrame(
  scene: Scene,
  camera: Camera,
  gl: WebGLRenderer,
  visible: () => boolean,
  done: () => void,
) {
  const previous = scene.onAfterRender
  const stop = () => {
    if (scene.onAfterRender === observe) scene.onAfterRender = previous
  }
  const observe: Scene['onAfterRender'] = function (this: Scene, ...args) {
    previous.apply(this, args)
    const [renderer, world, view] = args
    if (renderer !== gl || world !== scene || view !== camera || gl.getRenderTarget()) return
    if (!visible() || gl.getContext().isContextLost()) return
    stop()
    done()
  }
  scene.onAfterRender = observe
  return stop
}
