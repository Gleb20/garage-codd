import {
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  MathUtils,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  type Euler,
  type Texture,
} from 'three'
import { bowVertices, bowWave, type WavePose } from './bow.ts'
import { bridge } from './river.ts'

export type Wake = ReturnType<typeof createWake>
// Полный габарит диагностического пролёта. В рейсе передаём ширину по ватерлинии.
export const patrolEnvelope = { length: 11.34, beam: 2.95, height: 4.98 }
export const wakeLifetime = 5
const capacity = 66 // до 12 отсчётов/с, текущая корма и запас

export function createWake(
  map: Texture,
  ripples: Texture,
  dusk: { value: number },
  beam = patrolEnvelope.beam,
  gold = { value: 0 },
) {
  map.wrapT = RepeatWrapping
  map.flipY = false
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: DoubleSide,
    forceSinglePass: true,
    fog: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      map: { value: map },
      ripples: { value: ripples },
      seconds: { value: 0 },
      origin: { value: 0 },
      dusk,
      gold,
    },
    vertexShader: `
      #include <fog_pars_vertex>
      attribute float strength;
      varying vec2 st, p;
      varying float gain;
      void main(){
        st=uv;
        p=position.xz;
        gain=strength;
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform sampler2D map, ripples;
      uniform float dusk, gold, seconds, origin;
      varying vec2 st, p;
      varying float gain;
      void main(){
        vec3 noise=texture2D(ripples,p*.41-vec2(.039,.015)*seconds).rgb;
        vec3 wake=texture2D(map,st+.079*(noise.rg-.5)).rgb;
        float foam=(wake.r+wake.g)*(.61+.66*noise.b);
        float glint=wake.b;
        float shade=smoothstep(-1.,1.,max(${bridge.minX.toFixed(1)}-5.22-p.x,p.x-${bridge.maxX.toFixed(1)}+5.22));
        vec3 tint=mix(vec3(.12,.22,.24),vec3(.83,.95,.94),shade);
        tint=mix(tint,vec3(.048,.108,.16)*(.59+.41*shade),dusk);
        tint*=mix(vec3(1.),vec3(1.2,.83,.56),gold);
        float head=smoothstep(.0,.11,origin-st.y+.04*(noise.b-.6));
        float alpha=clamp(gain*head*(foam+.36*glint),0.,.94);
        gl_FragColor=vec4(tint*(.64+.65*noise.b+.46*glint),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  const geometry = new BufferGeometry()
  function buffer(name: string, size: number) {
    const attribute = new Float32BufferAttribute(
      (capacity * 2 + bowVertices) * size,
      size,
    ).setUsage(DynamicDrawUsage)
    geometry.setAttribute(name, attribute)
    return attribute
  }
  const position = buffer('position', 3),
    uv = buffer('uv', 2),
    strength = buffer('strength', 1)
  const indices: number[] = []
  const writeBow = bowWave(capacity * 2, indices, position, uv, strength)
  const bowIndices = indices.length
  for (let i = 0; i < capacity * 2 - 2; i += 2) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
  geometry.setIndex(indices)
  const mesh = new Mesh(geometry, material)
  mesh.name = 'Кильватер'
  mesh.frustumCulled = false

  // Последняя точка подвижна между записями в кольцевой буфер.
  const path = Array.from({ length: capacity }, () => ({
    x: 0,
    z: 0,
    heading: 0,
    speed: 0,
    time: 0,
    distance: 0,
  }))
  let head = 0,
    count = 0
  function reset() {
    count = head = 0
    geometry.setDrawRange(0, 0)
    mesh.visible = false
  }
  reset()

  function sample(
    x: number,
    z: number,
    heading: number,
    speed: number,
    time: number,
    startDistance = 0,
  ) {
    const last = path[head]
    const dt = time - last.time
    if (
      count &&
      (dt < 0 ||
        dt > wakeLifetime ||
        Math.hypot(last.x - x, last.z - z) > beam + dt * Math.max(speed, last.speed) * 1.5)
    )
      reset()
    if (count && dt === 0) return false
    const fixed = path[(head + capacity - 1) % capacity]
    if (count && (count === 1 || last.time - fixed.time >= 1 / 12 - 1e-6)) {
      head = (head + 1) % capacity
      count = Math.min(capacity, count + 1)
    } else if (!count) count = 1
    const point = path[head]
    point.distance = count > 1 ? last.distance + Math.hypot(last.x - x, last.z - z) : startDistance
    point.x = x
    point.z = z
    point.heading = heading
    point.speed = speed
    point.time = time
    return true
  }

  // Два соседних поперечника сходятся с внутренней стороны поворота.
  // Их пересечение ограничивает полуширину, иначе один треугольник
  // ленты разворачивается. У стоящего судна оставляем только один ряд.
  const rowsInUse = new Uint8Array(capacity)
  function draw(bow = false) {
    const now = path[head]
    let rows = 0,
      peak = 0
    for (let i = 0; i < count; i++) {
      const index = (head + capacity - i) % capacity
      if (now.time - path[index].time > wakeLifetime) break
      if (rows && path[rowsInUse[rows - 1]].distance - path[index].distance < 0.0002) continue
      rowsInUse[rows++] = index
    }
    for (let i = 0; i < rows; i++) {
      const point = path[rowsInUse[i]]
      const age = now.time - point.time
      const speed = MathUtils.smoothstep(point.speed, 0.1, 7)
      const width = beam * 0.57 + age * (0.32 + 0.76 * speed)
      const dx = -Math.sin(point.heading),
        dz = Math.cos(point.heading)
      let left = width,
        right = width
      for (let k = i - 1; k <= i + 1; k += 2) {
        if (k < 0 || k >= rows) continue
        const adjacent = path[rowsInUse[k]]
        const turn = Math.sin(adjacent.heading - point.heading)
        if (Math.abs(turn) < 1e-6) continue
        const along =
          (adjacent.x - point.x) * Math.cos(adjacent.heading) +
          (adjacent.z - point.z) * Math.sin(adjacent.heading)
        const limit = (0.9 * along) / turn
        if (limit > 0) right = Math.min(right, limit)
        else left = Math.min(left, -limit)
      }
      const j = i * 2
      position.setXYZ(j, point.x - dx * left, bridge.waterY, point.z - dz * left)
      position.setXYZ(j + 1, point.x + dx * right, bridge.waterY, point.z + dz * right)
      // Привязка по пройденному пути сохраняет пятна пены на воде при торможении.
      const v = point.distance / 8 - age * 0.075
      uv.setXY(j, 0, v).setXY(j + 1, 1, v)
      const tail = i === rows - 1 ? 0 : 1 - MathUtils.smoothstep(age, 0, wakeLifetime)
      const gain = tail * speed
      strength.setX(j, gain).setX(j + 1, gain)
      peak = Math.max(peak, gain)
    }
    const stern = rows > 1 && peak > 0.001 ? (rows - 1) * 6 : 0
    mesh.visible = bow || stern > 0
    geometry.setDrawRange(bow ? 0 : bowIndices, stern + (bow ? bowIndices : 0))
    if (!mesh.visible) return
    material.uniforms.seconds.value = now.time
    material.uniforms.origin.value = now.distance / 8
    position.needsUpdate = uv.needsUpdate = strength.needsUpdate = true
  }
  function update(x: number, z: number, heading: number, speed: number, time: number) {
    if (sample(x, z, heading, speed, time)) draw()
  }
  function underway(boat: WavePose, height: number, rotation: Euler) {
    const { stern } = boat
    // Вершины обеих лент живут в непрерывных координатах пути.
    // Видимую систему отсчёта меняем сразу у всей сетки.
    const offset = boat.offset ?? 0
    mesh.position.x = -offset
    sample(stern.x + offset, stern.z, stern.heading, stern.speed, boat.clock)
    // В нулевом кадре загрузчик ещё запекает отражения без катера.
    // С тем же первым шагом движения, что и кормовая лента, минуем эту пробу.
    draw(boat.clock > 0 && writeBow(boat, height, rotation))
  }
  return {
    mesh,
    update,
    reset,
    sample,
    draw,
    underway,
    // Глубина истории при замерах не включает пену у носа.
    get sternIndices() {
      const { start, count } = geometry.drawRange
      return Math.max(0, start + count - bowIndices)
    },
  }
}
