import { conditions } from '../simulation/conditions.ts'
import { clearBoard, projectView } from '../camera/prism.js'
import { patrol } from '../simulation/patrol.ts'
import { pointAtHit } from '../vehicles/equipment.ts'
import React, { useLayoutEffect, useRef } from 'react'
import { addAfterEffect, addTail, useFrame, useThree } from '@react-three/fiber'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import * as T from 'three'
import { frameClock } from './frameClock.ts'
import { driveResolution } from './resolution.ts'
import { driveViewport } from './driveViewport.ts'
import { gantry } from './gantry.js'
import { tyreWater } from './tyreWater.js'
import { precipitation } from './rain.js'
import { reflections } from './reflections'
import { traffic } from '../simulation/traffic.ts'
import { route } from '../world/route'
import { lighting } from './lighting.js'
import { vehicleById } from '../vehicles/registry.ts'
import { inspectionMaps } from './inspectionMaps.ts'
import { compileVisible, prepareVehicle, vehicleMaps } from './prepareVehicle.ts'
import { fleetSession } from '../vehicles/session.ts'
import { wheelIntro } from '../camera/intro.js'
import { cameraRig } from '../camera/controller'
import { fitVehicleShadow, mountVehicle } from './vehicleEffects'
import { routePreview } from './routePreview.ts'
import { startup } from './startup.ts'
import { firstFrame } from './progress.ts'
import wake from '../../assets/environment/wake.webp'

export default function Studio({
  splash,
  seasonRef,
  adaptive,
  steady,
  perf,
  speedRef,
  projectsRef,
  commandRef,
  hotspotRef,
  inspect,
  night,
  rain,
  selectRef,
  pending,
  active,
  request,
  ready,
  handle,
  hover,
  setHover,
  debug,
  tour,
  notify,
  selected,
}) {
  const initialId = splash.id
  const clock = React.useMemo(frameClock, [])
  const definition = vehicleById[initialId]
  const byWater = definition.route === 'water'
  const movie = debug && new URLSearchParams(location.search).has('movie')
  const { scene, camera, gl, size, invalidate, get } = useThree()
  const group = useRef(),
    fill = useRef(),
    key = useRef(),
    last = useRef(),
    state = useRef(),
    speed = useRef()
  useLayoutEffect(() => {
    const fail = (error, retry) => {
      console.warn('Не удалось подготовить сцену', error)
      splash.fail(false, retry)
    }
    return startup(
      definition,
      byWater || tour === 'wake' || tour === 'pier',
      start,
      splash.report,
      fail,
    )
  }, [scene, gl, camera, definition, tour, splash])

  async function start(initial, sky, maps, atlas, waterMaps, stages, signal, takeOwnership) {
    async function nextFrame() {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      signal.throwIfAborted()
    }
    await nextFrame()
    // В поездке следом владеет катер. Только в просмотре реки он принадлежит сцене.
    if (byWater) initial.wakeMap = waterMaps.pop()
    const roadScene = await route(
      maps,
      atlas,
      waterMaps,
      tour === 'pier' ? patrol.beam : undefined,
      (done, total) => {
        stages.section(done, total)
        return nextFrame()
      },
    )
    signal.throwIfAborted()
    stages.road()
    scene.add(roadScene.world)
    sky.mapping = T.EquirectangularReflectionMapping
    const cap = T.DataUtils.toHalfFloat(5)
    for (let i = 0; i < sky.image.data.length; i++)
      sky.image.data[i] = Math.min(cap, sky.image.data[i])
    sky.needsUpdate = true
    const orbit = new OrbitControls(camera, gl.domElement)
    const refresh = () => invalidate()
    orbit.addEventListener('change', refresh)
    const ctrl = cameraRig(orbit, camera, get().size, definition.views, definition.dimensions)
    const parent = group.current
    const mirror = reflections(gl, scene, parent)
    const portal = gantry(scene, camera)
    const drops = precipitation(scene, camera, roadScene.sections)
    const spray = tyreWater(scene, roadScene.tracks)
    const environment = conditions({ night, rain })
    const light = lighting(gl, scene, parent, sky, fill.current, key.current, roadScene)
    const mark = (phase) => {
      if (perf) performance.mark('garage:' + phase)
    }
    const fleet = fleetSession({
      mark,
      prepare: async (car, current) => {
        await prepareVehicle(gl, camera, scene, car.root, current, mark)
        if (current()) car.illuminate(environment.sample)
      },
      loadWake: () => new T.TextureLoader().loadAsync(wake),
      mount: (car) => {
        const rig = mountVehicle(car, parent, roadScene, mirror, light)
        if (car.definition.inspectionMaps) {
          const inspect = inspectionMaps(
            car.group,
            car.definition.inspectionMaps,
            gl,
            invalidate,
            perf?.inspectionMap,
          )
          return {
            ...rig,
            inspect,
            dispose() {
              inspect(false)
              rig.dispose()
            },
          }
        }
        if (!car.wakeMap) return rig
        const trail = roadScene.attachWake(car.wakeMap, patrol.beam)
        return {
          ...rig,
          wake: trail.wake,
          dispose() {
            trail.dispose()
            rig.dispose()
          },
        }
      },
      selected,
    })
    const { vehicles } = fleet
    let sim
    let winter
    let paused = false
    function refreshSeason() {
      rainFrame(0)
      light.rebuild(environment.sample)
      winter?.frame(0)
      roadScene.lightCars(vehicles)
      mirror.update(false, true, reflective(vehicles))
      invalidate()
    }
    async function changeSeason(enable, token, progress) {
      const previous = winter
      await nextFrame()
      progress(12)
      const module = enable ? await import('../winter/route.js') : undefined
      token.throwIfAborted()
      progress(50)
      await nextFrame()
      token.throwIfAborted()
      try {
        previous?.dispose()
        winter = module?.newYear({
          scene,
          sim,
          vehicles,
          environment,
          gl,
          camera,
          ctrl,
          road: roadScene,
          drops,
          spray,
        })
        refreshSeason()
        progress(72)
        await compileVisible(gl, camera, scene, scene)
        await nextFrame()
        progress(92)
        if (gl.getContext().isContextLost()) throw Error('WebGL context lost')
        gl.render(scene, camera)
        await nextFrame()
        progress(100)
        await nextFrame()
      } catch (error) {
        if (!signal.aborted) {
          winter?.dispose()
          winter = previous?.restore()
          refreshSeason()
        }
        throw error
      }
    }
    const viewport = adaptive ? driveViewport(gl, scene, camera) : undefined
    const resolution =
      viewport &&
      driveResolution(matchMedia('(pointer: coarse)').matches, (cap) => {
        mark('dpr-limit-' + cap)
        viewport.limit(cap)
      })
    const previousRotation = camera.quaternion.clone()
    function quality(ms, driving) {
      // При резком развороте (около 2 рад/с) заново собираем полное окно.
      const calm = Math.abs(previousRotation.dot(camera.quaternion)) > 1 - 0.5 * (ms / 1000) ** 2
      previousRotation.copy(camera.quaternion)
      const live =
        driving &&
        calm &&
        sim.mode === 'drive' &&
        sim.road.speed > 0 &&
        !state.current.intro &&
        !state.current.projects.paused &&
        !environment.moving
      resolution.frame(ms, sim.mode === 'park' ? 'park' : live ? 'drive' : 'hold', devicePixelRatio)
    }
    let timer,
      deadline = 0
    function cancelRain() {
      if (timer === undefined) return
      clearTimeout(timer)
      timer = undefined
    }
    function scheduleRain() {
      if (debug || ctrl.reducedMotion || timer !== undefined) return
      // Дедлайн отсчитывается от предыдущего запроса. Ожидание rAF
      // после таймера иначе снижало частоту до 20 Гц на экране 60 Гц.
      const now = performance.now()
      deadline =
        (deadline > 0 && now >= deadline && now - deadline < 32 ? deadline : now) + 1000 / 30
      timer = setTimeout(() => {
        timer = undefined
        if (!document.hidden) invalidate()
      }, deadline - now)
    }
    function rainFrame(dt) {
      drops.frame(dt, sim, vehicles, environment.sample, ctrl.reducedMotion)
      spray.frame(dt, sim, vehicles, environment.sample, ctrl.reducedMotion)
    }
    function wipeFrame(dt) {
      let sweeping = false
      for (const id in vehicles) {
        const car = vehicles[id]
        if (car.root.visible && car.wipe?.(dt, environment.weather.rain, ctrl.reducedMotion))
          sweeping = true
      }
      return sweeping
    }
    function setConditions(target) {
      environment.request(target)
      busy()
      invalidate()
    }
    function busy() {
      gl.domElement.setAttribute('aria-busy', String(environment.moving))
    }
    function updateLight(dt) {
      const previous = environment.sample
      environment.frame(dt, ctrl.reducedMotion)
      if (previous === environment.sample) return false
      light.apply(environment.sample)
      for (const car of Object.values(vehicles)) car.illuminate(environment.sample)
      if (!environment.moving) busy()
      return true
    }
    function advanceLight(dt) {
      if (document.hidden || state.current.recovering || state.current.projects.paused) return
      const changed = updateLight(dt)
      rainFrame(dt)
      wipeFrame(dt)
      if (!changed) return
      roadScene.lightCars(vehicles)
      mirror.update(false, dt > 0.15 || !environment.moving, reflective(vehicles))
      invalidate()
    }
    // В demand скрытый кадр может оказаться последним запрошенным.
    function resume() {
      resolution?.pause()
      cancelRain()
      deadline = 0
      if (!document.hidden) invalidate()
    }
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    motion.addEventListener('change', resume)
    document.addEventListener('visibilitychange', resume)
    let stopPerf,
      unwatch,
      handoff,
      submitted = false,
      recovering = false
    const canvas = gl.domElement
    function stopWatching() {
      unwatch?.()
      cancelAnimationFrame(handoff)
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
    }
    function lost(event) {
      event.preventDefault()
      recovering = true
      clock.pause()
      resolution?.pause()
      unwatch?.()
      cancelAnimationFrame(handoff)
      splash.recovering(true)
    }
    function restored() {
      light.restore(environment.sample)
      mirror.update(false, true, reflective(vehicles))
      watchFrame()
      invalidate()
    }
    // Один барьер для начала, восстановления и последнего кадра в drive.
    // На каждом из них ждём вывод главной камеры, включая повторную потерю
    // контекста между отправкой кадра и следующим тактом браузера.
    function watchFrame() {
      unwatch?.()
      unwatch = firstFrame(
        scene,
        camera,
        gl,
        () =>
          sim.current === initialId &&
          (state.current.preview || (parent.visible && vehicles[initialId].root.visible)),
        () => {
          if (!submitted) submitted = stages.frame()
          if (!submitted) return
          handoff = requestAnimationFrame(() => {
            if (gl.getContext().isContextLost()) return
            recovering = false
            splash.recovering(false)
            const { intro } = state.current
            if (intro) {
              intro.start()
              invalidate()
            } else {
              stopWatching()
              ready(true)
            }
          })
        },
      )
    }
    function dispose() {
      scene.visible = true
      stopPerf?.()
      motion.removeEventListener('change', resume)
      document.removeEventListener('visibilitychange', resume)
      stopWatching()
      viewport?.dispose()
      seasonRef.current = null
      winter?.dispose()
      state.current?.intro?.dispose()
      state.current = undefined
      selectRef.current = null
      commandRef.current = null
      if (debug) delete window.inspectPoer
      cancelRain()
      portal.dispose()
      drops.dispose()
      spray.dispose()
      fleet.dispose()
      light.dispose()
      mirror.dispose()
      ctrl.dispose()
      orbit.removeEventListener('change', refresh)
      roadScene.world.removeFromParent()
      roadScene.dispose()
    }
    takeOwnership(dispose)
    // Не замыкаем первую модель в обработчиках сцены после смены транспорта.
    fleet.install(initialId, initial)
    return prepare()

    async function prepare() {
      // Водный маршрут выставляет положение судна уже в конструкторе.
      sim = traffic(vehicles, initialId, ctrl, notify)
      if (byWater) {
        const { length, height } = definition.dimensions
        ctrl.vehicle(length, height, definition.views, false, sim.road.yaw, true)
        ctrl.focus('drive', true)
      }
      vehicles[initialId].root.visible = !tour
      fitVehicleShadow(key.current, vehicles)
      stages.mounted()
      roadScene.update(sim.road.s, sim.road.x, sim.road.speed)
      const preview = tour ? routePreview(camera, roadScene, movie, tour) : undefined
      if (preview) orbit.enabled = false
      // Пока браузер рисует заставку, запрос от OrbitControls или resize
      // не должен преждевременно запустить первый тяжёлый рендер.
      scene.visible = false
      await nextFrame()
      scene.visible = true
      // Подготовка программ и сбор списка карт тоже занимают время кадра.
      let batch = performance.now()
      const programs = light.prepare(camera)
      scene.visible = false
      for (const map of vehicleMaps(scene)) {
        if (performance.now() - batch > 5) {
          await nextFrame()
          batch = performance.now()
        }
        gl.initTexture(map)
      }
      stages.uploaded()
      await programs
      signal.throwIfAborted()
      scene.visible = true
      light.apply(environment.sample)
      vehicles[initialId].illuminate(environment.sample)
      busy()
      stages.lit()
      // Дать заставке кадр между захватом куба и компиляцией для экрана.
      scene.visible = false
      await nextFrame()
      scene.visible = true
      const screen = compileVisible(gl, camera, scene, scene)
      scene.visible = false
      await screen
      signal.throwIfAborted()
      await nextFrame()
      scene.visible = true
      if (get().size !== size && !preview) ctrl.resize(get().size, false)
      mirror.update(false, true, reflective(vehicles))
      const projects = projectView(
        camera,
        orbit,
        sim,
        ctrl,
        roadScene,
        () => get().size,
        invalidate,
        projectsRef,
      )
      commandRef.current = projects.command
      const params = new URLSearchParams(location.search)
      const openBoard = debug && !tour && definition.route === 'road' && params.has('prism')
      let intro =
        !byWater && !tour && !openBoard && !ctrl.reducedMotion && (!movie || params.has('intro'))
          ? wheelIntro(splash, vehicles[initialId], sim.road.speed)
          : undefined
      state.current = {
        get paused() {
          return paused
        },
        winterFrame(dt) {
          if (winter?.frame(dt)) scheduleRain()
        },
        projects,
        openBoard,
        quality: resolution && quality,
        get intro() {
          return intro
        },
        get recovering() {
          return recovering
        },
        finishIntro() {
          intro.dispose()
          intro = undefined
          ctrl.focus('drive', true)
          watchFrame()
        },
        sim,
        fleet,
        ctrl,
        mirror,
        portal,
        roadScene,
        setConditions,
        rainFrame,
        wipeFrame,
        scheduleRain,
        cancelRain,
        environment,
        updateLight,
        preview,
        seconds: 0,
      }
      selectRef.current = fleet.select
      seasonRef.current = {
        change: changeSeason,
        pause() {
          paused = true
          clock.pause()
          cancelRain()
        },
        resume() {
          paused = false
          invalidate()
        },
      }
      if (debug)
        window.inspectPoer = {
          GLTFLoader,
          projects,
          preview,
          scene,
          gl,
          camera,
          sim,
          vehicles,
          roadScene,
          mirror,
          advance,
          environment: {
            get light() {
              return environment.light
            },
            get weather() {
              return environment.weather
            },
            get target() {
              return environment.target
            },
            get moving() {
              return environment.moving
            },
            ...(movie && { advance: advanceLight }),
          },
          get intro() {
            return state.current.intro
          },
          get rig() {
            return vehicles[sim.current]
          },
          focus: (n) => ctrl.focus(n, true),
        }
      stopPerf = perf?.watch(
        addAfterEffect,
        addTail,
        gl,
        sim,
        environment,
        () => vehicles[sim.current]?.clips,
        () => timer !== undefined,
      )
      stages.prepared()
      canvas.addEventListener('webglcontextlost', lost)
      canvas.addEventListener('webglcontextrestored', restored)
      watchFrame()
      invalidate()
    }
  }

  useLayoutEffect(() => state.current?.setConditions({ night, rain }), [night, rain])

  function reflective(vehicles) {
    return Object.values(vehicles).some(
      (car) => car.definition.reflections === true && car.root.visible,
    )
  }
  function currentCar() {
    const session = state.current
    return session?.fleet.vehicles[session.sim.current]
  }
  useLayoutEffect(() => {
    const root = gl.domElement.closest('main')
    const card = request.point && root?.querySelector('.equipment-card')
    const bounds = card
      ? {
          top: root.querySelector('header').getBoundingClientRect().bottom,
          bottom: card.getBoundingClientRect().top,
        }
      : undefined
    state.current?.ctrl.card(bounds, request.name)
  }, [gl, size, request, inspect])
  useLayoutEffect(() => {
    state.current?.ctrl.resize(size, state.current.projects.paused)
    if (state.current?.projects.paused) state.current.projects.frame(0)
  }, [size])
  useLayoutEffect(() => invalidate(), [request, hover, active, inspect, pending])
  useLayoutEffect(() => {
    currentCar()?.hover(hover)
  }, [hover, request.id])

  function advance(dt, request, active) {
    if (!state.current || state.current.recovering || state.current.paused || document.hidden)
      return
    const { sim, ctrl, roadScene, mirror, fleet } = state.current
    state.current.cancelRain()
    if (state.current.projects.frame(dt)) return
    const { intro } = state.current
    if (intro) dt = intro.step(dt)
    const previous = sim.current
    if (previous !== request.id) fleet.vehicles[previous]?.inspect?.(false)
    fleet.vehicles[request.id]?.inspect?.(!pending && request.park)
    const moving = sim.frame(dt, request, active)
    fitVehicleShadow(key.current, fleet.vehicles)
    if (last.current && last.current.mode !== sim.mode) last.current = null
    if (previous !== sim.current) {
      fleet.arrived(sim.current)
      last.current = null
      gl.domElement.style.cursor = 'grab'
    }
    const { speed: velocity } = sim.road
    const { s, x } = sim.origin ?? sim.road
    if (!ctrl.reducedMotion) state.current.seconds += dt
    roadScene.update(s, x, velocity, sim.station, state.current.seconds)
    const { environment, updateLight } = state.current
    const daylightMoving = environment.light.phase !== Number(environment.target.night)
    const changed = updateLight(dt)
    state.current.portal.frame(sim.cutOffset, environment.sample, sim.mode === 'swap')
    if (roadScene.light.headlights || changed) roadScene.lightCars(fleet.vehicles)
    state.current.winterFrame(dt)
    mirror.update(
      sim.road.mode === 'park' && !environment.moving,
      // При обмене на стоянке флаг park не меняется, но точка съёмки
      // куба переезжает с велоплощадки или пирса к прожекторам.
      (previous !== sim.current && sim.road.mode === 'park') ||
        (movie && (!environment.moving || dt > 0.15)) ||
        ((daylightMoving || ctrl.reducedMotion) && changed && !environment.moving),
      reflective(fleet.vehicles),
      changed && !daylightMoving,
    )
    const kmh = Math.round(velocity * 3.6)
    if (speed.current !== kmh) {
      speed.current = kmh
      const meter = speedRef.current
      if (meter) meter.textContent = kmh
    }
    const sweeping = state.current.wipeFrame(dt)
    if (intro) {
      if (intro.paint(ctrl) || (intro.duration && ctrl.reducedMotion)) state.current.finishIntro()
      invalidate()
    } else if (ctrl.frame(dt, sim.road) || moving) invalidate()
    else if (sweeping || environment.weather.rain || (!daylightMoving && environment.moving))
      state.current.scheduleRain()
    else if (environment.moving || (sim.boat && !ctrl.reducedMotion)) invalidate()
    clearBoard(camera.position, sim.origin ?? sim.road)
    state.current.rainFrame(dt)
    roadScene.billboard.update(camera, sim.prism)
    state.current.projects.project()
  }
  useLayoutEffect(() => {
    // Браузер может приостановить rAF сразу при уходе вкладки в фон.
    document.addEventListener('visibilitychange', clock.pause)
    return () => document.removeEventListener('visibilitychange', clock.pause)
  }, [clock])
  useFrame((_, d) => {
    const session = state.current
    if (!session || session.recovering || session.paused || document.hidden) return clock.pause()
    const dt = clock.step(document.timeline?.currentTime, d, !!session.intro)
    if (session.preview) return session.preview.frame(dt)
    if (state.current?.openBoard && projectsRef.current) {
      state.current.openBoard = false
      advance((165 - state.current.sim.road.s) / state.current.sim.road.speed, request, active)
      projectsRef.current.open()
    }
    if (!movie || session.intro) advance(movie ? 0 : dt, request, active)
    // d — реальный интервал кадров R3F, до ограничения шага симуляции.
    state.current?.quality?.(d * 1000, steady)
    const place = hotspotRef.current
    if (!place) return
    const sim = state.current?.sim
    const points =
      sim?.inspectable &&
      (!state.current.ctrl.inside || state.current.ctrl.inRoom) &&
      sim.current === request.id
        ? currentCar().project(camera, size.width, size.height)
        : []
    place(points)
  })
  function part({ object, point }) {
    const car = currentCar()
    if (!car || request.id !== state.current.sim.current) return
    if (state.current.ctrl.inside && !state.current.ctrl.inRoom) return
    if (state.current.sim.mode !== 'drive' && !(inspect && state.current.sim.inspectable)) return
    for (let node = object; node; node = node.parent) {
      if (!node.visible) return
      if (node === car.group) return pointAtHit(car.definition, object, point)
    }
  }
  return (
    <>
      <hemisphereLight ref={fill} args={['#e1efff', '#b1a99a', 0.52]} />
      <directionalLight
        ref={key}
        color="#fff1d9"
        position={[5.55, 7.44, -3.76]}
        intensity={2.68}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-normalBias={0.005}
        shadow-bias={-0.00002}
        shadow-radius={3.5}
      />
      <group
        ref={group}
        onPointerMove={(e) => {
          if (e.pointerType === 'touch' || e.buttons) return
          e.stopPropagation()
          const k = part(e)
          setHover(k || null)
          gl.domElement.style.cursor = k ? 'pointer' : 'grab'
        }}
        onPointerOut={() => {
          setHover(null)
          gl.domElement.style.cursor = 'grab'
        }}
        onPointerDown={(e) => {
          // R3F вызывает обработчик группы для каждого пересечения луча.
          // Как и при отпускании, учитываем только переднюю поверхность.
          e.stopPropagation()
          const id = part(e)
          last.current = id
            ? { id, car: currentCar(), mode: state.current.sim.mode, x: e.clientX, y: e.clientY }
            : null
          setHover(null)
        }}
        onPointerCancel={() => {
          last.current = null
        }}
        onClick={(e) => {
          e.stopPropagation()
          const press = last.current
          last.current = null
          if (
            !press ||
            press.car !== currentCar() ||
            press.mode !== state.current.sim.mode ||
            e.delta > 5 ||
            Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5 ||
            part(e) !== press.id
          )
            return
          handle(press.id)
        }}
      />
    </>
  )
}
