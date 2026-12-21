import { roadState } from '../simulation/journey.ts'
import { pairSight, roadEye, roadSight } from './roadSight.ts'
import { bridge } from '../world/river.ts'
import { boatView, inCabin, narrowRiverView, riverEye } from './boat.ts'
import { cycleArrival } from './cycle.ts'
import { wheelCamera } from './intro.js'
import { frameView } from './views.ts'
import { liftView, ridingView } from './transfer.ts'
import { cinemaProfile, idleSeconds, joinSeconds, period } from './cinema.ts'
import { Vector3, CatmullRomCurve3, Euler, Spherical, MathUtils } from 'three'

const wrap = (t) => Math.atan2(Math.sin(t), Math.cos(t))
const tangent = (fov) => Math.tan(MathUtils.degToRad(fov) / 2)
const field = (fov, scale) => MathUtils.radToDeg(2 * Math.atan(tangent(fov) * scale))
export function cameraRig(ctrl, camera, size, cameras, dimensions) {
  const sight = roadSight(camera)
  const startupRoad = roadState(47, false)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let sightBlend = 1,
    fitBlend = 1,
    bowBlend = 0,
    vehicleHeight = 2.26,
    driveRadius = 9,
    tracking = false,
    flight,
    opening,
    awaitingCard = false,
    current = 'home',
    scale = 1,
    pairScale = 1,
    raise = 0,
    follow = false,
    profile = cinemaProfile(cameras),
    clock = 0,
    entering = 0,
    approachingPier = false,
    lastRoad,
    manual = false,
    orbitFit,
    held = false,
    idle = 0,
    joining,
    lens = 1,
    shiftX = 0,
    originalField
  // Orbit controls turn around the exterior. In the cabin keep the eye fixed
  // between the front seats and allow the passenger to look around instead.
  const canvas = ctrl.domElement
  let exchanging = false
  let aerial,
    arrivalView,
    length = 5.31,
    cycle = false,
    afloat = false,
    riverX = 0,
    heading = 0
  // Цель уже может быть снаружи, пока глаз ещё в рубке.
  let wheelhouseEye = false
  let leavingCabin = false
  let seated = false,
    drag = null,
    yaw = 0,
    pitch = 0
  function press(e) {
    if (seated && !exchanging) {
      drag = [e.clientX, e.clientY]
      canvas.setPointerCapture(e.pointerId)
    }
  }
  function release() {
    drag = null
  }
  function inspect(e) {
    if (!seated || !drag) return
    yaw += (e.clientX - drag[0]) * 0.005
    pitch = MathUtils.clamp(pitch + (e.clientY - drag[1]) * 0.005, -1.34, 1.34)
    drag = [e.clientX, e.clientY]
    camera.quaternion.setFromEuler(new Euler(pitch, yaw, 0, 'YXZ'))
    ctrl.dispatchEvent({ type: 'change' })
  }
  canvas.addEventListener('pointerdown', press)
  canvas.addEventListener('pointermove', inspect)
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  const orient = () => new Spherical().setFromVector3(camera.position.clone().sub(ctrl.target))
  function place(theta, phi, radius, target, fov, shift, horizontal = 0) {
    camera.fov = fov
    camera.setViewOffset(
      size.width,
      size.height,
      size.width * horizontal,
      size.height * shift,
      size.width,
      size.height,
    )
    ctrl.target.copy(target)
    camera.position.setFromSpherical(new Spherical(radius, phi, theta)).add(target)
    ctrl.update()
  }
  function focus(name, instant = false, seconds) {
    orbitFit = undefined
    const fromGesture = manual || held || !!joining
    // После жеста начинаем с видимой орбиты, уже ограниченной ограждениями.
    // Повторная коррекция поверх ручного зума даёт скачок на первом кадре.
    const handoff = fromGesture && !afloat && !cycle && (name === 'merge' || name === 'drive')
    const previousBlend = handoff ? 0 : sightBlend
    const horizontal = camera.view?.offsetX / camera.view?.fullWidth || 0
    restoreField()
    const previousLens = lens
    shiftX = 0
    lens = 1
    joining = undefined
    manual = false
    idle = 0
    const lifting = name === 'lift' || name === 'riverLift'
    const unobstructed =
      lifting ||
      name === 'exchange' ||
      name === 'overtake' ||
      name === 'cabin' ||
      cameras[name]?.door !== undefined
    if (unobstructed || seated || handoff) {
      sight.release()
      sightBlend = 0
    } else sight.restore()
    const leaving = seated
    leavingCabin = leaving
    const gaze = camera.quaternion.clone()
    seated = false
    const door = cameras[name]?.door
    const wheelhouse = afloat && inCabin(name)
    const cutaway = afloat && (wheelhouse || wheelhouseEye)
    const visibility = Number(canvas.style?.opacity || 1)
    if (afloat && !cutaway && canvas.style) canvas.style.opacity = ''
    const inside = name === 'cabin' || door !== undefined
    const exit = leaving ? cameras[current]?.door : undefined
    const arrival = cycle && name === 'cycleArrival'
    ctrl.enabled = !exchanging && !leaving && !inside && !cutaway && !arrival && name !== 'bow'
    release()
    if (name === 'exchange' || name === 'overtake') pairScale = scale
    const previous = current
    current = name
    tracking = false
    follow = false
    clock = 0
    entering = 0

    awaitingCard = !opening && (inside || cameras[name]?.height > 0)
    const from = orient(),
      start = ctrl.target.clone()
    const resolve = () => {
      if (arrival) return cycleArrival(size.width / size.height)
      return afloat
        ? boatView(name, cameras, size, heading, opening, riverX)
        : lifting
          ? liftView(size, length, cycle, name === 'riverLift' ? from.theta : undefined)
          : cycle && (name === 'drive' || name === 'home' || name === 'boarding')
            ? ridingView(size, cameras, name)
            : pairSight(
                frameView(name, cameras, size, scale, raise, opening),
                name,
                size.width >= size.height,
              )
    }
    const tangent = arrival || (cycle && (name === 'drive' || name === 'lift'))
    const initialHeading = tangent ? heading : 0
    let to = resolve()
    let prevFov = field(camera.fov, previousLens)
    let prevShift = camera.view?.offsetY / camera.view?.fullHeight || 0
    let az = wrap(to.azimuth + initialHeading - from.theta)
    const duration =
      seconds ??
      (cutaway ? 0.48 : undefined) ??
      (inside || leaving ? 1.28 : 0.56 + 0.2 * Math.abs(az))
    const alongside =
      afloat &&
      ((previous === 'drive' && name === 'home') || (previous === 'home' && name === 'drive'))
    const moving = ['merge', 'return', 'depart'].includes(name)
    ctrl.minDistance = 0.36
    const side = (leaving ? to.azimuth : from.theta) < 0 ? -1 : 1
    // В МСЦ глаз движется по проходу через проём выбранной двери.
    // Ближние планы сохраняют глаз при смене соотношения сторон.
    const eye = camera.position.clone()
    const bus = door !== undefined || exit !== undefined
    function aisle() {
      const dest = new Vector3()
        .setFromSphericalCoords(to.radius, Math.PI / 2 - to.elevation, to.azimuth)
        .add(to.target)
      const points = [eye]
      const opening = door ?? exit
      const stair = new Vector3(0.048, opening < 0 ? 2.16 : 2.43, opening)
      const gate = new Vector3(1.71, opening < 0 ? 1.95 : 1.824, opening)
      if (!leaving) points.push(gate, stair)
      const a = points.at(-1),
        b = inside ? dest : stair
      if (Math.abs(a.z - b.z) > 1.16) {
        for (const z of [-5.47, -5.08, 0.75, 1.76].sort((x, y) => (x - y) * Math.sign(b.z - a.z))) {
          if ((z - a.z) * (z - b.z) < 0) points.push(new Vector3(0, z < -5.3 ? 2.25 : 2.57, z))
        }
      }
      if (!inside) points.push(stair, gate)
      points.push(dest)
      const facing = camera.clone()
      facing.position.copy(inside ? eye : dest)
      facing.lookAt(1.19, opening < 0 ? 1.87 : 1.75, opening)
      return { curve: new CatmullRomCurve3(points), direction: facing.quaternion }
    }
    let path = bus ? aisle() : null
    let time = 0
    flight = (dt, resized = false) => {
      if (resized) {
        // При повороте меняются оба конца последнего перелёта. Высота
        // исходной цели остаётся от большей машины, время не сбрасываем.
        to = resolve()
        if (bus) path = aisle()
        if (previous === 'exchange' || previous === 'overtake') {
          const pair = pairSight(
            frameView(previous, cameras, size, pairScale, raise),
            previous,
            size.width >= size.height,
          )
          from.set(pair.radius, Math.PI / 2 - pair.elevation, pair.azimuth)
          start.z = pair.target.z
          prevFov = pair.fov
          prevShift = pair.offset
        }
        az = wrap(to.azimuth + initialHeading - from.theta)
      } else time = motion.matches ? duration : time + dt
      if (afloat && (name === 'drive' || (previous === 'bow' && name === 'home'))) {
        to = resolve()
        az += wrap(to.azimuth - from.theta - az)
      }
      const { radius, fov, offset, target: end } = to
      const u = Math.min(time / duration, 1),
        t = u * u * u * (10 + u * (6 * u - 15))
      // Начало перехода из ручного зума сохраняет показанный крупный план.
      bowBlend =
        afloat && (name === 'bow' || previous === 'bow')
          ? MathUtils.smootherstep(u, 0, fromGesture ? 0.6 : 0.21) *
            (1 - MathUtils.smootherstep(u, 0.79, 1))
          : 0
      fitBlend = fromGesture ? MathUtils.smootherstep(u, 0, 0.65) : 1
      sightBlend = unobstructed ? 0 : MathUtils.lerp(previousBlend, 1, t)
      const arc = Math.sin(t * Math.PI) * (moving ? 1 : Math.min(1, Math.abs(az) * 0.65))
      const phi =
        MathUtils.lerp(from.phi, Math.PI / 2 - to.elevation, t) - arc * (moving ? 0.245 : 0.123)
      const push = name === 'return'
      const dolly = cycle ? 0.26 : push ? -1.35 : moving ? 1.62 : 1.35
      // При обходе пирса в середине дуги видна вся длина борта.
      const widen = alongside ? 14 * narrowRiverView(size.width / size.height) : 0
      const field = MathUtils.lerp(prevFov, fov, t) + arc * (push ? 12 : widen),
        shift = MathUtils.lerp(prevShift, offset, t)
      if (cutaway) {
        const closed = u >= 0.5
        if (canvas.style) {
          const fade = MathUtils.smoothstep(Math.abs(u - 0.5), 0.09, 0.5)
          canvas.style.opacity = String(
            instant || motion.matches ? 1 : fade * (closed ? 1 : visibility),
          )
        }
        if (closed) {
          wheelhouseEye = wheelhouse
          place(to.azimuth, Math.PI / 2 - to.elevation, radius, end, fov, offset)
        }
      } else if (path) {
        place(to.azimuth, Math.PI / 2 - to.elevation, radius, end, field, shift)
        const look = camera.quaternion.clone()
        path.curve.getPoint(t, camera.position)
        // При входе и выходе взгляд проходит через середину проёма.
        if (inside !== leaving) {
          const q = inside ? t : 1 - t
          camera.quaternion.copy(inside ? gaze : look).slerp(path.direction, Math.min(1, 4 * q))
          camera.quaternion.slerp(inside ? look : gaze, MathUtils.smoothstep(q, 0.26, 0.95))
        } else camera.quaternion.copy(gaze).slerp(look, t)
        if (u < 1) ctrl.target.set(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position)
      } else if (inside !== leaving && (u < 1 || inside)) {
        // Route the camera through a side window, clear of the cargo and roof.
        const q = inside ? t : 1 - t,
          outer = inside ? from : new Spherical(radius, Math.PI / 2 - to.elevation, to.azimuth)
        const windowAngle = side * 1.324
        if (q < 0.62) {
          const k = q / 0.62
          place(
            outer.theta + wrap(windowAngle - outer.theta) * k,
            MathUtils.lerp(outer.phi, 1.35, k),
            MathUtils.lerp(outer.radius, 1.83, k) + Math.sin(k * Math.PI) * 0.74,
            (inside ? start : end).clone().lerp(cameras.cabin.target, k),
            field,
            shift,
          )
        } else {
          const k = (q - 0.62) / 0.38
          const v = new Vector3(1.73 * side, 0.406, 0.435).lerp(new Vector3(0, 0.355, 0.91), k)
          const spherical = new Spherical().setFromVector3(v)
          place(
            spherical.theta,
            spherical.phi,
            spherical.radius,
            cameras.cabin.target,
            field,
            shift,
          )
          // Pass in front of the nearest headrest without turning the gaze.
          const x = Math.abs(camera.position.x - 0.005)
          const seat = Math.sin((Math.PI / 2) * Math.min(1, x / 0.39)) ** 2
          camera.position.z -= 0.23 * seat * Math.exp(-((Math.max(0, x - 0.39) / 0.4) ** 2))
        }
        if (leaving) camera.quaternion.slerp(gaze, Math.max(0, 1 - t * 3.1))
      } else if (name === 'riverLift') {
        // Уходим вверх с показанного ракурса без облёта в сторону опор.
        const lateral = MathUtils.lerp(
          from.radius * Math.sin(from.phi),
          radius * Math.cos(to.elevation),
          t,
        )
        const height = MathUtils.lerp(
          from.radius * Math.cos(from.phi),
          radius * Math.sin(to.elevation),
          t,
        )
        place(
          from.theta,
          Math.atan2(lateral, height),
          Math.hypot(lateral, height),
          start.clone().lerp(end, t),
          field,
          shift,
          horizontal * (1 - t),
        )
      } else
        place(
          from.theta + (az + (tangent ? heading - initialHeading : 0)) * t,
          Math.max(0.15, phi),
          MathUtils.lerp(from.radius, radius, t) + arc * dolly,
          start.clone().lerp(end, t),
          field,
          shift,
          horizontal * (1 - t),
        )
      if (u === 1 && wheelhouse) {
        seated = true
        const e = new Euler().setFromQuaternion(camera.quaternion, 'YXZ')
        yaw = e.y
        pitch = e.x
      }
      if (u === 1 && inside) {
        seated = true
        yaw = door === undefined ? 0 : to.azimuth
        pitch = door === undefined ? -0.372 : -to.elevation
      }
      if (u === 1) {
        ctrl.enabled = !exchanging && !seated && !arrival && name !== 'bow'
        driveRadius = radius
        if (arrival) arrivalView = to
        tracking = name === 'merge' || name === 'depart'
        flight = null
        follow = tangent || name === 'drive' || name === 'return'
        ctrl.minDistance = inside ? 0.36 : 0.52
      }
    }
    if (instant || motion.matches) {
      flight(duration)
      if (instant && name === 'drive' && !cycle && !afloat)
        sight.apply(ctrl.target, startupRoad, length, vehicleHeight, 1)
    }
  }
  function paintFlight() {
    const { eye, aim, fov, shift, hold } = aerial(size)
    camera.fov = fov
    camera.setViewOffset(size.width, size.height, 0, size.height * shift, size.width, size.height)
    camera.position.copy(eye)
    camera.lookAt(aim)
    ctrl.target.copy(aim)
    if (hold) fitRoad(lastRoad.yaw, hold)
  }
  ctrl.enablePan = false
  ctrl.maxPolarAngle = Math.PI * 0.489
  ctrl.minPolarAngle = 0.15
  ctrl.maxDistance = 44
  ctrl.rotateSpeed = 0.64
  ctrl.zoomSpeed = 0.8
  const stop = () => {
    if (exchanging || !ctrl.enabled) return
    if (
      !manual &&
      !flight &&
      !cycle &&
      !afloat &&
      length > 7 &&
      lastRoad?.mode === 'drive' &&
      (current === 'drive' || current === 'return')
    ) {
      const first = profile.frame(camera, lastRoad.yaw)
      // Берём управление в показанной точке, включая высоту. Иначе первое
      // движение попадает в скрытую часть орбиты за обочиной.
      if (length > 12) sight.release()
      orbitFit = {
        radius: sight.radius(ctrl.target),
        angle: Math.atan2(camera.position.x, camera.position.z),
        scale: tangent(camera.fov) / first.tan,
        offset: shiftX - first.shiftX,
        zoom: 1,
      }
    }
    held = true
    manual = current === 'drive' || current === 'return'
    joining = undefined
    idle = 0
    flight = null
    awaitingCard = false
    follow = false
    tracking = false
  }
  function end() {
    held = false
  }
  // При ручном вращении заново вписываем оба свеса после ограничения
  // обочиной. Храним увеличение отдельно от автоматической поправки кадра.
  function manualField(road) {
    const fit = profile.frame(camera, road.yaw)
    const angle = Math.atan2(camera.position.x, camera.position.z)
    const blend = MathUtils.smootherstep(Math.abs(wrap(angle - orbitFit.angle)), 0, 0.3)
    const scale = MathUtils.lerp(orbitFit.scale, 1, blend)
    lens = (fit.tan * scale * orbitFit.zoom) / tangent(camera.fov)
    shiftX = fit.shiftX + orbitFit.offset * (1 - blend)
  }
  ctrl.addEventListener('start', stop)
  ctrl.addEventListener('end', end)
  function vehicle(len, h, views, riding = false, rotation = 0, water = false) {
    if (!water) wheelhouseEye = false
    afloat = water
    ctrl.maxDistance = water ? 16 : 44
    if (canvas.style) canvas.style.opacity = ''
    vehicleHeight = h
    length = len
    cycle = riding
    heading = rotation
    if (views) {
      cameras = views
      profile = cinemaProfile(views)
    }
    scale = Math.max(len / 5.31, h / 2.26, 0.84)
    raise = (h - 2.12) * 0.51
  }
  // Поправка кадра применяется к уже ограниченной орбите. При жесте
  // сохраняем её без автоматического вписывания, чтобы не отменять зум.
  function restoreField() {
    if (originalField !== undefined) {
      camera.fov = originalField
      originalField = undefined
    }
  }
  function showField() {
    if (lens === 1 && !shiftX) return
    originalField = camera.fov
    camera.fov = field(camera.fov, lens)
    camera.setViewOffset(
      size.width,
      size.height,
      shiftX * size.width,
      camera.view.offsetY,
      size.width,
      size.height,
    )
  }

  function constrain(road, shot) {
    if (afloat && road && !wheelhouseEye) {
      sight.applyRiver(ctrl.target, road)
      // У борта горизонтальный размер меняется почти втрое. Считаем
      // проекцию после ограничения берегом, как на обычном облёте.
      if (flight && bowBlend) {
        const fit = profile.frame(camera, road.yaw)
        originalField = camera.fov
        camera.fov = MathUtils.lerp(
          camera.fov,
          MathUtils.radToDeg(2 * Math.atan(fit.tan)),
          bowBlend,
        )
        const v = camera.view
        camera.setViewOffset(
          size.width,
          size.height,
          MathUtils.lerp(v.offsetX, fit.shiftX * size.width, bowBlend),
          v.offsetY,
          size.width,
          size.height,
        )
      }
    }
    if (!road || cycle || afloat || seated || (leavingCabin && flight)) return
    const passing = exchanging && road.mode === 'drive' && road.station === null ? fitBlend : 0
    if (sightBlend || passing) {
      const free = length > 12 && road.mode === 'drive' && !exchanging
      sight.apply(
        ctrl.target,
        road,
        length,
        vehicleHeight,
        sightBlend,
        passing,
        free && manual ? orbitFit : undefined,
        free && shot?.start ? shot : undefined,
      )
    }
    if ((current === 'merge' && (flight || tracking)) || (current === 'lift' && exchanging))
      fitRoad(road.yaw, fitBlend)
  }

  // При выходе из бокового плана и перестроении ближний свес MAN
  // уходит за край портрета. Вписываем его после обхода препятствий,
  // сохраняя сдвиг исходного кадра и не меняя радиус орбиты.
  function fitRoad(heading, blend) {
    const { left, right } = profile.bounds(camera, heading)
    const offset = (2 * camera.view.offsetX) / camera.view.fullWidth
    const half = Math.max(-left / (1 - offset), right / (1 + offset))
    const overflow = half / (camera.aspect * tangent(camera.fov)) - 0.9
    if (overflow > 0) {
      // Мягко включаем поправку между 90 и 100 % ширины.
      const extra = overflow < 0.1 ? 5 * overflow ** 2 : overflow - 0.05
      originalField = camera.fov
      camera.fov = MathUtils.lerp(camera.fov, field(camera.fov, 1 + extra / 0.95), blend)
    }
    camera.updateProjectionMatrix()
  }

  function cinema(dt, road, shownAngle, shownField) {
    const yaw = cycle || afloat ? heading : 0
    const base = afloat ? boatView('drive', cameras, size, 0).azimuth : cameras.drive.azimuth
    if (manual) {
      idle += dt
      if (idle <= idleSeconds) return
      dt = idle - idleSeconds
      const pose = orient()
      entering = period
      clock = profile.phase(
        (afloat ? pose.theta : shownAngle) - yaw,
        base,
        size.width / size.height,
        road,
      )
      joining = {
        pose,
        fov: camera.fov,
        target: ctrl.target.clone(),
        time: 0,
        span: tangent(shownField),
        orbitFit,
        shiftX,
      }
      manual = false
      orbitFit = undefined
      follow = true
    }
    const start = joining
    if (start) {
      // Интеграл разгона до скорости проезда. В конце совпадают и
      // положение, и скорость. Время сверх стыка не теряется.
      const advance = (time) => {
        const u = Math.min(1, time / joinSeconds)
        return joinSeconds * u ** 3 * (1 - u * 0.5) + Math.max(0, time - joinSeconds)
      }
      clock += advance(start.time + dt) - advance(start.time)
      start.time += dt
      if (start.time >= joinSeconds) joining = undefined
    } else {
      clock += dt
      entering = Math.min(period, entering + dt)
    }
    clock %= period
    const view = afloat
      ? boatView('drive', cameras, size, yaw, undefined, riverX)
      : cycle
        ? ridingView(size, cameras, 'drive')
        : frameView(current, cameras, size, scale, raise)
    const shot = profile.shot(clock, base, size.width / size.height, road)
    const t = MathUtils.smootherstep(start ? start.time : entering, 0, joinSeconds)
    // У длинного кузова при наезде от обочины сначала проходим через
    // фронтальную ось, иначе ограничитель развернёт камеру назад.
    const dolly = start || cycle || afloat ? t : MathUtils.smootherstep(entering, 4.5, 10)
    const from = start?.pose
    const az = shot.azimuth + yaw
    const target = new Vector3(0, view.target.y, 0)
    const phi = MathUtils.lerp(
      from?.phi ?? Math.PI / 2 - view.elevation,
      Math.PI / 2 - shot.elevation,
      dolly,
    )
    const radius = MathUtils.lerp(from?.radius ?? view.radius, shot.radius, dolly)
    let angle = afloat && !start ? az + wrap(view.azimuth - base - yaw) * (1 - t) : az
    let destination
    if (start && t < 1) {
      // Считаем поле зрения у движущегося конечного плана. В ручном
      // крупном плане вершины кузова могут быть за объективом.
      camera.position
        .setFromSphericalCoords(shot.radius, Math.PI / 2 - shot.elevation, az)
        .add(target)
      if (afloat) riverEye(camera.position, road.x, bridge.s - road.s, true)
      else if (!cycle) roadEye(camera.position, road, length, vehicleHeight)
      camera.lookAt(target)
      destination = profile.frame(camera, yaw)
      angle = profile.orbitAngle(
        Math.atan2(camera.position.x, camera.position.z),
        radius,
        phi,
        road,
      )
    }
    place(
      angle,
      phi,
      radius,
      (start?.target ?? view.target).clone().lerp(target, t),
      MathUtils.lerp(start?.fov ?? view.fov, view.fov, t),
      view.offset,
    )
    return { t, yaw, start, destination }
  }
  if (dimensions) vehicle(dimensions.length, dimensions.height)
  focus('drive', true)
  return {
    focus,
    intro(spin, pose, progress) {
      ctrl.enabled = false
      const drive = frameView('drive', cameras, size, scale, raise)
      sight.release()
      sight.intro(drive, startupRoad, length, vehicleHeight)
      wheelCamera(camera, spin, pose, size, drive, progress)
    },
    cover(opacity) {
      if (canvas.style) canvas.style.opacity = String(1 - opacity)
    },
    get azimuth() {
      return orient().theta
    },
    get reducedMotion() {
      return motion.matches
    },
    get inRoom() {
      return seated && cameras[current]?.door !== undefined
    },
    get inside() {
      return (
        seated ||
        wheelhouseEye ||
        current === 'cabin' ||
        cameras[current]?.door !== undefined ||
        (leavingCabin && !!flight)
      )
    },
    exchange(active) {
      // Сбрасываем и указатели, уже зажатые при загрузке модели.
      if (active) {
        release()
        end()
        if (canvas.ownerDocument) ctrl.connect(canvas)
      }
      exchanging = active
      ctrl.enabled = !seated && !active
    },
    flyover(view) {
      aerial = view
    },
    vehicle,
    card(bounds, name) {
      // После съезда уточняем резерв по фактической высоте карточки.
      opening = bounds
      if (bounds && awaitingCard && current === name && !exchanging) focus(name, false, 0.24)
    },
    resize(s, paused = false) {
      size = s
      if (paused) return
      if (aerial) paintFlight()
      else if (exchanging && flight) {
        // Между кадрами симуляции пересчитываем и защиту объектива.
        // Иначе в портрете при возврате из салона теряется поправка двора.
        sight.restore()
        flight(0, true)
        constrain(lastRoad)
      } else if (!flight && (current === 'drive' || current === 'return')) {
        const offset = camera.view.offsetY / camera.view.fullHeight
        camera.setViewOffset(
          size.width,
          size.height,
          shiftX * size.width,
          offset * size.height,
          size.width,
          size.height,
        )
      } else focus(current, true)
    },
    frame(dt, road) {
      if ((canvas.ownerDocument ?? globalThis.document)?.hidden) return !!flight
      lastRoad = road
      const shownField = camera.fov
      const shownAngle = manual
        ? Math.atan2(camera.position.x - ctrl.target.x, camera.position.z - ctrl.target.z)
        : 0
      restoreField()
      sight.restore()
      if (afloat && road) {
        heading = road.yaw
        riverX = road.x
      }
      if (aerial) {
        paintFlight()
        return true
      }
      if (cycle && road) heading += wrap(road.yaw - heading)
      const driving = (current === 'drive' || current === 'return') && road?.mode === 'drive'
      // При отмене захода на пирс больше не нужно спешить к носу.
      // Подхватываем показанный ракурс до следующего шага.
      if (afloat && approachingPier && driving && flight && !exchanging) focus('drive', false, 1.28)
      approachingPier = afloat && road?.mode === 'enter'
      let shot
      if (motion.matches) {
        tracking = false
        if ((cycle || afloat) && follow && entering && driving) focus('drive', true)
      }
      if (flight) flight(dt)
      else if (driving && !exchanging && !motion.matches && !held && (manual || follow)) {
        shot = cinema(road.speed === 0 ? 0 : dt, road, shownAngle, shownField)
        if (!shot) ctrl.update()
      } else if (afloat && follow && entering && road.mode === 'enter' && !motion.matches) {
        focus('drive', false, 2.5)
        flight(dt)
      } else if (afloat && follow) {
        const v = boatView('drive', cameras, size, heading, undefined, road.x)
        place(v.azimuth, Math.PI / 2 - v.elevation, v.radius, v.target, v.fov, v.offset)
      } else if (tracking && road) {
        const pose = orient(),
          view = cameras[current]
        const yaw = road.yaw
        const lag = 1 - Math.exp(-dt * 5.2)
        const az = view.azimuth + yaw * 0.91
        const lift = view.elevation + 0.16 * Math.abs(yaw)
        const target = view.target.clone()
        target.y += raise
        target.applyAxisAngle(new Vector3(0, 1, 0), yaw)
        place(
          pose.theta + wrap(az - pose.theta) * lag,
          MathUtils.lerp(pose.phi, Math.PI / 2 - lift, lag),
          pose.radius,
          ctrl.target.clone().lerp(target, lag),
          camera.fov,
          camera.view.offsetY / size.height,
        )
      } else if (cycle && follow) {
        // Только следование за касательной, без автоматического облёта.
        const view =
          current === 'lift'
            ? liftView(size, length, true)
            : current === 'cycleArrival'
              ? arrivalView
              : cameras.drive
        place(
          view.azimuth + heading,
          Math.PI / 2 - view.elevation,
          driveRadius,
          view.target,
          camera.fov,
          camera.view.offsetY / size.height,
        )
      } else if (!seated) ctrl.update()
      if (manual && orbitFit && driving) {
        const offset = camera.position.sub(ctrl.target)
        const ratio = offset.length() / orbitFit.radius
        orbitFit.zoom = MathUtils.clamp(orbitFit.zoom * ratio, 0.1, 1.65)
        offset.setLength(orbitFit.radius).add(ctrl.target)
      }
      constrain(road, shot)
      if (manual && orbitFit && driving) manualField(road)
      if (shot) {
        const { t, yaw, start } = shot
        const frame = shot.destination ?? profile.frame(camera, yaw)
        const span = tangent(camera.fov)
        const first = start?.span ?? span
        lens = (first * (frame.tan / first) ** t) / span
        shiftX = MathUtils.lerp(start?.shiftX ?? 0, frame.shiftX, t)
      }
      showField()
      return !!flight
    },
    dispose() {
      canvas.removeEventListener('pointerdown', press)
      canvas.removeEventListener('pointermove', inspect)
      canvas.removeEventListener('pointerup', release)
      canvas.removeEventListener('pointercancel', release)
      ctrl.removeEventListener('start', stop)
      ctrl.removeEventListener('end', end)
      ctrl.dispose()
    },
  }
}
