import { clearBoard, projectView } from '../camera/prism.js'
import { patrol } from '../simulation/patrol.ts'
import { pointAtHit } from '../vehicles/equipment.ts'
import React, { useLayoutEffect, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import * as T from 'three'
import { reflections } from './reflections'
import { traffic } from '../simulation/traffic.ts'
import { route } from '../world/route'
import { lighting } from './lighting.js'
import { vehicleById } from '../vehicles/registry.ts'
import { fleetSession } from '../vehicles/session.ts'
import { asset } from '../shared/assets.ts'
import { cameraRig } from '../camera/controller'
import { loadFleet, disposeModel } from '../vehicles/loadFleet.ts'
import { mountVehicle, shadeFloor } from './vehicleEffects'
import { routePreview } from './routePreview.ts'
import { readAtlas } from './atlas'

import ripples from '../../assets/environment/ripples.webp'
import wake from '../../assets/environment/wake.webp'
import reflection from '../../assets/environment/reflection.webp'

const hdriUrl = asset('route/sky.hdr')
const asphalt = ['diff', 'nor_gl', 'arm'].map((m) => asset('route/asphalt_' + m + '.jpg'))

// Start all critical requests together. A suspended/cached GLB would retain the
// first model after the handover, so the session owns even the initial load.
function startup(start, fail, tour, definition) {
  let stopped = false,
    first,
    teardown
  const textures = new Set()
  function own(texture) {
    if (stopped) texture.dispose()
    else textures.add(texture)
    return texture
  }
  function stop() {
    stopped = true
    teardown?.()
    teardown = undefined
    if (first) disposeModel(first.group)
    first = undefined
    for (const texture of textures) texture.dispose()
    textures.clear()
  }
  const loader = new T.TextureLoader()
  Promise.all([
    loadFleet(definition).then((car) => {
      if (stopped) disposeModel(car.group)
      else first = car
    }),
    new HDRLoader().loadAsync(hdriUrl).then(own),
    Promise.all(asphalt.map((url) => loader.loadAsync(url).then(own))),
    readAtlas(),
    Promise.all(
      (tour === 'wake' || tour === 'pier'
        ? [ripples, reflection, wake]
        : [ripples, reflection]
      ).map((url) => loader.loadAsync(url).then(own)),
    ),
  ])
    .then(([, sky, maps, atlas, waterMaps]) => {
      if (stopped) return
      const car = first
      first = undefined
      teardown = start(car, sky, maps, atlas, waterMaps)
      // После успешного запуска эти текстуры освобождает маршрут вместе с материалами.
      for (const map of waterMaps) textures.delete(map)
    })
    .catch((error) => {
      if (stopped) return
      stop()
      fail(error)
    })
  return stop
}

export default function Studio({
  initialId,
  speedRef,
  projectsRef,
  commandRef,
  hotspotRef,
  inspect,
  night,
  selectRef,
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
  const definition = vehicleById[initialId]
  const movie = debug && new URLSearchParams(location.search).has('movie')
  const { scene, camera, gl, size, invalidate, get } = useThree()
  const group = useRef(),
    fill = useRef(),
    key = useRef(),
    last = useRef(),
    state = useRef(),
    speed = useRef()
  const [error, fail] = useState()
  if (error) throw error
  useLayoutEffect(() => startup(start, fail, tour, definition), [scene, gl, camera, definition])

  function start(initial, sky, maps, atlas, waterMaps) {
    const roadScene = route(maps, atlas, waterMaps, tour === 'pier' ? patrol.beam : undefined)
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
    const shadow = shadeFloor()
    const mirror = reflections(gl, scene, parent)
    const fleet = fleetSession({
      load: (model) => loadFleet(model, () => new T.TextureLoader().loadAsync(wake)),
      mount: (car) => {
        const rig = mountVehicle(car, parent, roadScene, mirror, shadow)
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
    const sim = traffic(vehicles, initialId, ctrl, notify)
    const light = lighting(gl, scene, parent, sky, fill.current, key.current)
    function setNight(on) {
      roadScene.setNight(on)
      for (const car of Object.values(vehicles)) car.setNight?.(on)
      roadScene.lightCars(vehicles)
      light.apply(on)
      mirror.update(sim.road.mode === 'park', true, reflective(vehicles))
      invalidate()
    }
    function dispose() {
      state.current = undefined
      selectRef.current = null
      commandRef.current = null
      if (debug) delete window.inspectPoer
      fleet.dispose()
      light.dispose()
      mirror.dispose()
      shadow.dispose()
      ctrl.dispose()
      orbit.removeEventListener('change', refresh)
      roadScene.world.removeFromParent()
      roadScene.dispose()
    }
    try {
      fleet.install(initialId, initial)
      vehicles[initialId].root.visible = !tour
      roadScene.update(sim.road.s, sim.road.x, sim.road.speed)
      const preview = tour ? routePreview(camera, roadScene, movie, tour) : undefined
      if (preview) {
        orbit.enabled = false
        setNight(night)
      } else {
        light.apply(false)
        mirror.update(false, true, reflective(vehicles))
      }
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
      state.current = {
        projects,
        openBoard: debug && !tour && new URLSearchParams(location.search).has('prism'),
        sim,
        fleet,
        ctrl,
        mirror,
        roadScene,
        setNight,
        preview,
        seconds: 0,
      }
      selectRef.current = fleet.select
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
          get rig() {
            return vehicles[sim.current]
          },
          focus: (n) => ctrl.focus(n, true),
        }
      ready(true)
      invalidate()
      return dispose
    } catch (error) {
      dispose()
      throw error
    }
  }

  useLayoutEffect(() => state.current?.setNight(night), [night])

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
  useLayoutEffect(() => invalidate(), [request, hover, active, inspect])
  useLayoutEffect(() => {
    currentCar()?.hover(hover)
  }, [hover, request.id])

  function advance(dt, request, active) {
    if (!state.current) return
    const { sim, ctrl, roadScene, mirror, fleet } = state.current
    if (state.current.projects.frame(dt)) return
    const previous = sim.current
    const moving = sim.frame(dt, request, active)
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
    if (roadScene.night) roadScene.lightCars(fleet.vehicles)
    mirror.update(sim.road.mode === 'park', movie, reflective(fleet.vehicles))
    const kmh = Math.round(velocity * 3.6)
    if (speed.current !== kmh) {
      speed.current = kmh
      const meter = speedRef.current
      if (meter) meter.textContent = kmh
    }
    if (ctrl.frame(dt, sim.road) || moving) invalidate()
    clearBoard(camera.position, sim.origin ?? sim.road)
    roadScene.billboard.update(camera, sim.prism)
    state.current.projects.project()
  }
  useFrame((_, d) => {
    if (state.current?.preview) return state.current.preview.frame(Math.min(0.09, d))
    if (state.current?.openBoard && projectsRef.current) {
      state.current.openBoard = false
      advance((165 - state.current.sim.road.s) / state.current.sim.road.speed, request, active)
      projectsRef.current.open()
    }
    if (!movie && !document.hidden) advance(Math.min(0.09, d), request, active)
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
        shadow-normalBias={0.012}
        shadow-bias={-0.00012}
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
