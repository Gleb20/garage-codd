import { roadState } from '../simulation/journey.ts'
import { pairSight, roadSight } from './roadSight.ts'
import { bridge } from '../world/river.ts'
import { boatView, inCabin, narrowRiverView, riverEye } from './boat.ts'
import { cycleArrival } from './cycle.ts'
import { wheelCamera } from './intro.js'
import { frameView, maxDriveRadius } from './views.ts'
import { liftView, ridingView } from './transfer.ts'
import { site } from '../simulation/prism.ts'
import { block, relativeZ } from '../world/ring.ts'
import { Vector3, CatmullRomCurve3, Euler, Spherical, MathUtils } from 'three'

const wrap = (t) => Math.atan2(Math.sin(t), Math.cos(t))
export function cameraRig(ctrl, camera, size, cameras, dimensions) {
  const sight = roadSight(camera)
  const startupRoad = roadState(0, false)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let sightBlend = 1,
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
    clock = 0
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
  function place(theta, phi, radius, target, fov, shift) {
    camera.fov = fov
    camera.setViewOffset(size.width, size.height, 0, size.height * shift, size.width, size.height)
    ctrl.target.copy(target)
    camera.position.setFromSpherical(new Spherical(radius, phi, theta)).add(target)
    ctrl.update()
  }
  function focus(name, instant = false, seconds) {
    const previousBlend = sightBlend
    const unobstructed =
      name === 'lift' ||
      name === 'exchange' ||
      name === 'overtake' ||
      name === 'nose' ||
      name === 'cabin' ||
      cameras[name]?.door !== undefined
    if (unobstructed || seated) {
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
    ctrl.enabled = name !== 'nose' && !exchanging && !leaving && !inside && !cutaway && !arrival
    release()
    if (name === 'exchange' || name === 'overtake') pairScale = scale
    const previous = current
    current = name
    tracking = false
    follow = false
    clock = 0

    awaitingCard = !opening && (inside || cameras[name]?.height > 0)
    const from = orient(),
      start = ctrl.target.clone()
    const resolve = () => {
      if (arrival) return cycleArrival(size.width / size.height)
      return afloat
        ? boatView(name, cameras, size, heading, opening, riverX)
        : name === 'lift'
          ? liftView(size, length, cycle)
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
    let prevFov = camera.fov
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
      if (afloat && name === 'drive') {
        to = resolve()
        az += wrap(to.azimuth - from.theta - az)
      }
      const { radius, fov, offset, target: end } = to
      const u = Math.min(time / duration, 1),
        t = u * u * u * (10 + u * (6 * u - 15))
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
      } else
        place(
          from.theta + (az + (tangent ? heading - initialHeading : 0)) * t,
          Math.max(0.15, phi),
          MathUtils.lerp(from.radius, radius, t) + arc * dolly,
          start.clone().lerp(end, t),
          field,
          shift,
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
        ctrl.enabled = name !== 'nose' && !exchanging && !seated && !arrival
        driveRadius = radius
        if (arrival) arrivalView = to
        tracking = name === 'merge' || name === 'depart'
        flight = null
        follow = afloat
          ? name === 'drive'
          : tangent || ((name === 'drive' || name === 'return') && !motion.matches)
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
    const { eye, aim, fov, shift } = aerial(size)
    camera.fov = fov
    camera.setViewOffset(size.width, size.height, 0, size.height * shift, size.width, size.height)
    camera.position.copy(eye)
    camera.lookAt(aim)
    ctrl.target.copy(aim)
  }
  ctrl.enablePan = false
  ctrl.maxPolarAngle = Math.PI * 0.489
  ctrl.minPolarAngle = 0.15
  ctrl.maxDistance = 44
  ctrl.rotateSpeed = 0.64
  ctrl.zoomSpeed = 0.8
  const stop = () => {
    if (exchanging || !ctrl.enabled) return
    flight = null
    awaitingCard = false
    follow = false
    tracking = false
  }
  ctrl.addEventListener('start', stop)
  function vehicle(len, h, views, riding = false, rotation = 0, water = false) {
    if (!water) wheelhouseEye = false
    afloat = water
    ctrl.maxDistance = water ? 16 : 44
    if (canvas.style) canvas.style.opacity = ''
    vehicleHeight = h
    length = len
    cycle = riding
    heading = rotation
    if (views) cameras = views
    scale = Math.max(len / 5.31, h / 2.26, 0.84)
    raise = (h - 2.12) * 0.51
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
      else if (exchanging && flight) flight(0, true)
      else focus(current, true)
    },
    frame(dt, road) {
      sight.restore()
      if (aerial) {
        paintFlight()
        return true
      }
      if (afloat && road) {
        heading = road.yaw
        riverX = road.x
      }
      if (cycle && road) heading += wrap(road.yaw - heading)
      if (motion.matches && !cycle && !afloat) follow = tracking = false
      if (flight) flight(dt)
      else if (afloat && follow) {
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
      } else if (follow) {
        clock += dt
        // Open out before the next junction, settle behind the vehicle to
        // travel under the spans, then drift to the front three-quarter view.
        const span = block * 2,
          station = ((road.s % span) + span) % span
        const wave = (a, b, t) => {
          const u = MathUtils.clamp((t - a) / (b - a), 0, 1)
          return u * u * (3 - 2 * u)
        }
        const blend = wave(0, 2.4, clock)
        const facing =
          (wave(94, 198, station) - wave(407, 477, station) - wave(-25, 45, station) + 1) * blend
        const crane = (wave(249, 344, station) - wave(352, 405, station)) * blend
        const theta =
          2.61 - 2.43 * facing + 0.025 * crane - 0.21 * (1 - Math.cos(clock * 0.55)) * (1 - facing)
        const lift =
          0.062 +
          0.045 * (1 - Math.cos(clock * 0.61)) * (1 - facing) +
          0.058 * facing +
          0.261 * crane
        const radius = Math.min(maxDriveRadius, driveRadius * (1 + 0.19 * facing + 2.55 * crane))
        const look = new Vector3(
          -1.55 * crane,
          0.94 + raise + 0.24 * facing,
          -0.6 * facing - 4 * crane,
        )
        const narrow = size.width < 701 && size.width < size.height
        // Только один подход за полный круг. Смотрим поверх машины вправо к щиту.
        const ahead = relativeZ(site.s, road.s)
        const pass = wave(0, 2.4, clock) * wave(-31, 21, ahead) * (1 - wave(110, 169, ahead))
        const angle = -Math.atan2(site.x - road.x, Math.max(15, ahead)) + (narrow ? 0.105 : 0.29)
        const shift = (narrow ? 0.055 : 0.051) - 0.095 * facing - 0.09 * crane
        const yaw = MathUtils.lerp(theta, angle, pass)
        const distance = MathUtils.lerp(radius, Math.min(37, driveRadius * 1.37), pass)
        // Длинный MAN проходит под порталом позже машины. Удерживаем объектив ниже балки.
        const portal = ahead + 5 + distance * Math.cos(yaw)
        const under = 1 - wave(5, 28, Math.abs(portal))
        const rise = MathUtils.lerp(lift, 0.045, pass)
        const low = Math.min(rise, Math.atan2(5.2 - look.y, distance))
        place(
          yaw,
          Math.PI / 2 - MathUtils.lerp(rise, low, under),
          distance,
          look,
          narrow ? 54 : 35.8 + 7.5 * crane,
          MathUtils.lerp(shift, narrow ? -0.1 : -0.172, pass),
        )
      } else if (!seated) ctrl.update()
      if (afloat && road && !wheelhouseEye) {
        riverEye(camera.position, road.x, bridge.s - road.s, true)
        camera.lookAt(ctrl.target)
      }
      if (road && !cycle && !afloat && !seated && sightBlend && !(leavingCabin && flight))
        sight.apply(ctrl.target, road, length, vehicleHeight, sightBlend)
      return !!flight
    },
    dispose() {
      canvas.removeEventListener('pointerdown', press)
      canvas.removeEventListener('pointermove', inspect)
      canvas.removeEventListener('pointerup', release)
      canvas.removeEventListener('pointercancel', release)
      ctrl.removeEventListener('start', stop)
      ctrl.dispose()
    },
  }
}
