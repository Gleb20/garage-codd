import * as T from 'three'
import { intensity } from './shadow.js'
import { halfBlock, block } from './ring.ts'

// Полуоси пятна панели в метрах. Одна проекция служит и для карты
// покрытия, и для плавного включения света на подъезжающей машине.
const beamWidth = 6.8,
  beamLength = 10.5

// Вся подсветка опор одной группы — один проход по точкам. На дороге
// остаются прежние экземпляры светильников с прежними габаритами.
export function streetLights() {
  const fixtures = new Map()
  const tints = []
  const halos = []
  const power = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { power },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      varying float visibility;
      void main() {
        vec4 p = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * p;
        gl_PointSize = clamp(1150. * projectionMatrix[1].y / -p.z, 3., 180.);
        visibility = (1. - smoothstep(82.,220.,-p.z)) * smoothstep(2.,6.,-p.z);
      }`,
    fragmentShader: `
      uniform float power;
      varying float visibility;
      void main() {
        float r = length(gl_PointCoord - .5) * 2.;
        float glow = .48 * exp(-5.3*r) + .92 * exp(-128.*r*r);
        gl_FragColor = vec4(1.,.79,.50, power * glow * visibility * (1.-smoothstep(.72,1.,r)));
      }`,
  })
  function add(parent, mesh, index, matrix, day, color, lamp) {
    tints.push({ mesh, index, day, night: new T.Color(...color) })
    if (!lamp) return
    if (!fixtures.has(parent)) fixtures.set(parent, [])
    const p = new T.Vector3().setFromMatrixPosition(matrix)
    if (lamp === true) p.y -= 0.065
    else {
      // Точка ореола перед рассеивателем, с тыла её закрывает корпус.
      p.addScaledVector(new T.Vector3().setFromMatrixColumn(matrix, 0).normalize(), 0.08)
      p.beam = lamp
    }
    fixtures.get(parent).push(p)
  }
  function finish() {
    for (const [parent, points] of fixtures) {
      const glow = new T.Points(new T.BufferGeometry().setFromPoints(points), material)
      glow.name = 'Street_glow'
      glow.visible = false
      parent.add(glow)
      halos.push(glow)
    }
  }
  // Для повторяемых кварталов матрицы опор и цвета одинаковы.
  // Переиспользуем их вместе с картой точек, пересчитываем лишь сдвиг группы.
  const walks = []
  function repeat(template) {
    if (!walks.length) walks.push(template)
    const group = template.clone()
    walks.push(group)
    fixtures.set(group, fixtures.get(template))
    group.children.forEach((mesh, i) => {
      if (mesh.isInstancedMesh) mesh.instanceColor = template.children[i].instanceColor
      if (mesh.isPoints) halos.push(mesh)
    })
    return group
  }
  // Мягкая подсветка кузова от ближайших опор. Суммируем на CPU один
  // раз за кадр, учитывая выбранную обочину и стык двух соседних плит.
  const irradiance = { value: 0 }
  const inspection = { value: 0 }
  // Семь расстояний для шести бликов. На границе отбора яркость
  // исчезает до замены последнего источника.
  const nearest = { value: Array.from({ length: 6 }, () => new T.Vector4()) }
  const distances = new Float32Array(7)
  function update(sections, x) {
    // Положение для лака нужно и сухой ночью. Днём update не вызывается.
    distances.fill(52 * 52)
    let light = 0,
      fill = 0
    function gather(group, dx, dz) {
      for (const p of fixtures.get(group) ?? []) {
        let r2 = (p.x + dx - x) ** 2 + (p.z + dz) ** 2
        let weight = 1
        if (p.beam) {
          const d2 = ((p.beam.x + dx - x) / beamWidth) ** 2 + ((p.beam.z + dz) / beamLength) ** 2
          if (d2 >= 1) continue
          // Приоритет внутри пучка. В шейдере остаются настоящие
          // координаты панели, на МКАД она не вытесняет фонари.
          const spot = (1 - d2) ** 2
          fill += spot
          weight = p.beam.power * spot
          r2 /= 3.6 * spot
        } else {
          const d2 = r2 / (p.y * p.y)
          if (d2 < 6.25) light += (1 - d2 / 6.25) ** 3
        }
        if (r2 >= distances[6]) continue
        let i = 6
        while (i > 0 && r2 < distances[i - 1]) {
          distances[i] = distances[i - 1]
          if (i < 6) nearest.value[i].copy(nearest.value[i - 1])
          i--
        }
        distances[i] = r2
        if (i < 6) nearest.value[i].set(p.x + dx - x, p.y, p.z + dz, weight)
      }
    }
    for (const { part, straight, service, enabled, lot, park } of sections) {
      if (part.visible) gather(part, 0, part.position.z)
      const side = enabled ? service : straight
      if (!side.visible) continue
      gather(side, 0, side.position.z)
      if (enabled && park) gather(park.group, 0, side.position.z)
      if (enabled) gather(lot, lot.position.x, side.position.z)
    }
    for (const walk of walks)
      if (walk.visible && walk.parent.visible) gather(walk, walk.position.x, walk.parent.position.z)
    nearest.value.forEach((lamp, i) => {
      lamp.w *= Math.min(1, (distances[6] - distances[i]) / 100) / (1 + distances[i] / 460)
    })
    inspection.value = fill / 4
    irradiance.value = Math.min(1.6, light + fill * 0.48)
  }
  function parkPools(group, { left, width }) {
    const canvas = document.createElement('canvas'),
      g = canvas.getContext('2d')
    canvas.width = width * 3
    canvas.height = block * 3
    // R8 сохраняет красный канал. Сначала смешать прозрачные
    // ореолы с чёрным, иначе полупрозрачный белый даст 255.
    g.fillStyle = 'black'
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.scale(3, 3)
    g.translate(-left, halfBlock)
    g.globalCompositeOperation = 'lighter'
    for (const { x, y, z } of fixtures.get(group) ?? []) {
      const reach = 2.52 * y
      const pool = g.createRadialGradient(x, z, 0, x, z, reach)
      pool.addColorStop(0, '#fffffffa')
      pool.addColorStop(0.4, '#ffffff9a')
      pool.addColorStop(1, '#ffffff00')
      g.fillStyle = pool
      g.fillRect(x - reach, z - reach, 2 * reach, 2 * reach)
    }
    return intensity(g)
  }
  const tint = new T.Color()
  function toggle(strength) {
    const on = Number(strength)
    if (power.value === on) return
    power.value = on
    const changed = new Set()
    for (const { mesh, index, day, night } of tints) {
      mesh.setColorAt(index, tint.lerpColors(day, night, on))
      changed.add(mesh)
    }
    for (const mesh of changed) mesh.instanceColor.needsUpdate = true
    for (const glow of halos) glow.visible = on > 0
  }

  // Два канала одной карты на плиту: обычная обочина и съезд. Положение
  // каждого пятна берём из тех же матриц, что и сами светильники.
  function pools(tile, previous) {
    const w = 128,
      h = block
    const pixels = new Uint8Array(w * h * 2)
    function paint(group, dz, channel) {
      group.traverse((part) => {
        if (group === tile.part && part !== group) return
        for (const p of fixtures.get(part) ?? []) {
          const target = p.beam ?? p
          const x = target.x + (part === group ? 0 : part.position.x) + 44
          const z = target.z + dz + halfBlock
          const rx = p.beam ? beamWidth : p.y * 1.65,
            rz = p.beam ? beamLength : p.y * 2.65
          for (let j = Math.max(0, Math.floor(z - rz)); j < Math.min(h, z + rz); j++) {
            for (let i = Math.max(0, Math.floor(x - rx)); i < Math.min(w, x + rx); i++) {
              const r2 = ((i + 0.5 - x) / rx) ** 2 + ((j + 0.5 - z) / rz) ** 2
              if (r2 >= 1) continue
              const k = 2 * (j * w + i) + channel
              const strength = p.beam ? 51 * p.beam.power * (1 - r2) ** 2 : 175 * (1 - r2) ** 3
              pixels[k] = Math.min(255, pixels[k] + strength)
            }
          }
        }
      })
    }
    for (const [i, side] of ['straight', 'service'].entries()) {
      paint(tile.part, 0, i)
      paint(tile[side], -halfBlock, i)
      paint(previous[side], halfBlock, i)
    }
    const map = new T.DataTexture(pixels, w, h, T.RGFormat)
    map.magFilter = map.minFilter = T.LinearFilter
    map.needsUpdate = true
    return map
  }
  return {
    add,
    finish,
    repeat,
    toggle,
    update,
    irradiance,
    inspection,
    nearest,
    pools,
    parkPools,
    dispose() {
      for (const geometry of new Set(halos.map((h) => h.geometry))) geometry.dispose()
      material.dispose()
    },
  }
}

// Координаты света в системе кузова. На обмене обе машины перемещаются
// вдоль Z относительно камеры. За пределами обмена второй луч выключен.
export function pavementLights() {
  const beams = [new T.Vector4(0, 0, 0, 0), new T.Vector4(0, 0, 0, 0)]
  // Маневрирует одна машина. Передаём ось кузова +Z на плоскости дороги
  // и знак борта. Нулевой знак выключает оба отсвета.
  const signalAxis = new T.Vector3()
  const signalLights = [new T.Vector3(), new T.Vector3()]
  const uniforms = {
    signalAxis: { value: signalAxis },
    signalLights: { value: signalLights },
    lampsPower: { value: 0 },
    shadowFade: { value: 0 },
    wet: { value: 0 },
    headlights: { value: 0 },
    beams: { value: beams },
    spread: { value: new T.Vector2() },
    lateral: { value: new T.Vector2() },
  }
  function update(cars) {
    let count = 0
    signalAxis.z = 0
    for (const id in cars) {
      const { root, width, length } = cars[id]
      const route = cars[id].definition?.route
      if (!root.visible || route === 'cycle' || route === 'water') continue
      const yaw = root.rotation.y
      beams[count].set(Math.cos(yaw), Math.sin(yaw), root.position.z, length * 0.5)
      const pair = cars[id].definition?.lowBeam
      uniforms.spread.value.setComponent(
        count,
        pair ? (pair.right[0] - pair.left[0]) / 2 : width * 0.32,
      )
      uniforms.lateral.value.setComponent(count, root.position.x)
      const signals = cars[id].signalLamps
      if (uniforms.headlights.value && signals) {
        // Берём те же рассеиватели, которые видны в этом кадре. Матрицы
        // учитывают и сдвиг при перелёте, и наклон рамы мотоцикла.
        for (const { lamp, side, end } of signals) {
          if (!lamp.visible) continue
          signalAxis.set(beams[count].y, beams[count].x, side === 'right' ? 1 : -1)
          lamp.getWorldPosition(signalLights[end === 'front' ? 0 : 1])
        }
      }
      count++
    }
    if (!count) beams[0].w = 0
    if (count < 2) beams[1].w = 0
  }
  return { uniforms, update }
}

export const beamShader = `
uniform float lampsPower, shadowFade, headlights;
uniform vec4 beams[2];
uniform vec3 signalLights[2], signalAxis;
vec2 signalLocal(vec2 delta, float endSign) {
  return vec2(dot(delta,vec2(signalAxis.y,-signalAxis.x))*signalAxis.z,
              dot(delta,signalAxis.xy)*endSign);
}
float signalSpill(vec2 delta, float endSign) {
  if(dot(delta,delta)>9.) return 0.;
  vec2 p=signalLocal(delta,endSign);
  // Короткое пятно у угла кузова с мягким обрезом под бампером.
  vec2 d=(p-vec2(.29,.46))*vec2(1.68,1.26);
  return exp(-dot(d,d))*smoothstep(-.43,.34,p.y+.68*p.x)
          *smoothstep(-.58,.04,p.x);
}
uniform vec2 spread, lateral;
uniform sampler2D pools;
uniform vec2 services;
vec3 lamps(vec2 p,vec4 pose,float width) {
  p.y -= pose.z;
  vec2 local = mat2(pose.x,pose.y,-pose.y,pose.x) * p;
  float dist = abs(local.y)-pose.w;
  if(dist<=-.28 || dist>=39.) return vec3(0.);
  vec2 x = local.x+vec2(-width,width);
  if(local.y>0.){
    float rear = smoothstep(-.28,.68,dist) * exp(-max(dist,0.)*1.14);
    return vec3(.51,.012,.003) * dot(exp(-x*x*1.6),vec2(rear));
  }
  float falloff = smoothstep(-.12,3.5,dist) * (1.-smoothstep(9.,39.,dist));
  vec2 cone = x / (.56 + .135 * max(dist,0.));
  float beam = dot(exp(-cone*cone),vec2(.5)) * falloff / (1.+.00135*dist*dist);
  return vec3(1.78,2.05,2.48) * beam;
}
`
