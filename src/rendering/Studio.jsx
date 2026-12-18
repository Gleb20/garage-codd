import React, { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import * as T from 'three'
import { reflections } from './reflections'
import { traffic } from '../simulation/traffic.ts'
import { route, haze } from '../world/route'
import { modelUrl, primary } from '../vehicles/registry.ts'
import { preload } from '../vehicles/preload'
import { asset } from '../shared/assets.ts'
import { cameraRig } from '../camera/controller'
import { bindModel } from '../vehicles/loadFleet.ts'
import { prepare, highlight, shadeFloor } from './vehicleEffects'
import { readAtlas } from './atlas'
const hdriUrl = asset('route/sky.hdr')
const asphalt = ['diff', 'nor_gl', 'arm'].map((m) => asset('route/asphalt_' + m + '.jpg'))
// Start every critical request before the first hook can suspend on the GLB.
// The component below reads the very same R3F cache entries.
useLoader.preload(GLTFLoader, modelUrl)
useLoader.preload(HDRLoader, hdriUrl)
useLoader.preload(T.TextureLoader, asphalt)
const atlasPromise = readAtlas()
const { actionFor } = primary

export default function Studio({
  speedRef,
  retryRef,
  active,
  request,
  ready,
  handle,
  hover,
  setHover,
  debug,
  notify,
  loaded,
}) {
  const movie = debug && new URLSearchParams(location.search).has('movie')
  const truck = useLoader(GLTFLoader, modelUrl)
  const sky = useLoader(HDRLoader, hdriUrl)
  const textures = useLoader(T.TextureLoader, asphalt)
  const atlas = React.use(atlasPromise)
  const { scene, camera, gl, size, invalidate } = useThree()
  const rig = useMemo(() => bindModel(primary, truck), [truck])
  const roadScene = useMemo(() => route(textures, atlas), [textures[0], atlas])
  const mirror = useRef(),
    ctrl = useRef(),
    spots = useRef(),
    last = useRef(),
    state = useRef(),
    speed = useRef()
  const shadow = useMemo(shadeFloor, [])
  const vehicles = useMemo(
    () => ({
      [primary.id]: {
        ...prepare(truck.scene, rig.length, rig.height, rig.width, shadow),
        ...rig,
        views: primary.views,
      },
    }),
    [truck, rig, shadow],
  )
  const group = useRef()
  useLayoutEffect(() => {
    // Keep the solar disc in the sky, but cap the HDR for image lighting so
    // the directional sun (which casts the shadows) isn't counted twice.
    sky.mapping = T.EquirectangularReflectionMapping
    const cap = T.DataUtils.toHalfFloat(5)
    for (let i = 0; i < sky.image.data.length; i++)
      sky.image.data[i] = Math.min(cap, sky.image.data[i])
    sky.needsUpdate = true
    scene.background = sky
    scene.backgroundIntensity = 1.71
    scene.backgroundRotation.y = 1.19
    scene.fog = new T.FogExp2(haze, 0.00835)
    scene.environment = sky
    scene.environmentIntensity = 0.78
    scene.environmentRotation.y = 1.19
    const clearLights = rig.mount()
    const orbit = new OrbitControls(camera, gl.domElement)
    orbit.addEventListener('change', () => invalidate())
    ctrl.current = cameraRig(orbit, camera, size, primary.views)
    state.current = traffic(vehicles, primary.id, ctrl.current, notify)
    const sim = state.current
    roadScene.update(sim.road.s, 0)
    // Bake a local reflection probe in linear light. The probe sees only the
    // road, sky and architecture, so no car is reflected in its own body.
    const cube = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType })
    const probe = new T.CubeCamera(0.11, 295, cube)
    group.current.visible = false
    probe.position.set(0, 1.36, 0)
    probe.update(gl, scene)
    group.current.visible = true
    scene.environment = cube.texture
    scene.environmentRotation.set(0, 0, 0)
    scene.environmentIntensity = 1.15
    mirror.current = reflections(gl, scene, group.current)
    mirror.current.update(false, true)
    mirror.current.apply(truck.scene)
    roadScene.apply(truck.scene)
    if (debug)
      window.inspectPoer = {
        GLTFLoader,
        truck,
        rig,
        scene,
        gl,
        camera,
        sim,
        vehicles,
        roadScene,
        advance,
        focus: (n) => ctrl.current.focus(n, true),
      }
    ready(true)
    const loader = preload({
      vehicles,
      parent: group.current,
      road: roadScene,
      prepare,
      shadow,
      loaded,
    })
    retryRef.current = loader.retry
    return () => {
      retryRef.current = null
      loader.dispose()
      if (debug) delete window.inspectPoer
      ctrl.current.dispose()
      clearLights()
      scene.environment = null
      scene.background = null
      cube.dispose()
      roadScene.dispose()
      mirror.current.dispose()
      vehicles[primary.id].dispose()
      shadow.dispose()
    }
  }, [truck, sky, scene, gl, camera])
  useLayoutEffect(() => {
    ctrl.current.resize(size)
  }, [size])
  useLayoutEffect(() => invalidate(), [request, hover, active])
  useLayoutEffect(() => highlight(truck.scene, hover, actionFor), [hover, truck])
  function advance(dt, request, active) {
    const sim = state.current
    const moving = sim.frame(dt, request, active)
    const { s, x, speed: velocity } = sim.road
    roadScene.update(s, x, velocity, sim.road.station)
    mirror.current.update(sim.road.mode === 'park', movie, vehicles[primary.id].root.visible)
    const kmh = Math.round(velocity * 3.6)
    if (speed.current !== kmh) {
      speed.current = kmh
      const meter = speedRef.current
      if (meter) meter.textContent = kmh
    }
    if (ctrl.current.frame(dt, sim.road) || moving) invalidate()
    spots.current.visible = !!active.lights && sim.mode === 'park' && sim.current === primary.id
  }
  useFrame((_, d) => {
    if (!movie) advance(Math.min(0.09, d), request, active)
  })
  return (
    <>
      <hemisphereLight args={['#e1efff', '#b1a99a', 0.52]} />
      <directionalLight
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
      <primitive object={roadScene.world} />
      <group ref={group}>
        <primitive
          object={vehicles[primary.id].root}
          onPointerMove={(e) => {
            if (
              !vehicles[primary.id].root.visible ||
              e.pointerType === 'touch' ||
              e.buttons ||
              request.name === 'cabin'
            )
              return
            e.stopPropagation()
            const k = actionFor(e.object)
            setHover(k || null)
            gl.domElement.style.cursor = k ? 'pointer' : 'grab'
          }}
          onPointerOut={() => {
            setHover(null)
            gl.domElement.style.cursor = 'grab'
          }}
          onPointerDown={(e) => {
            last.current = [e.clientX, e.clientY]
            setHover(null)
          }}
          onClick={(e) => {
            e.stopPropagation()
            if (
              !vehicles[primary.id].root.visible ||
              request.name === 'cabin' ||
              e.delta > 5 ||
              !last.current ||
              Math.hypot(e.clientX - last.current[0], e.clientY - last.current[1]) > 5
            )
              return
            const id = actionFor(e.object)
            if (id) handle(id)
          }}
        />
        <group ref={spots}>
          {[-0.62, 0.62].map((x) => (
            <pointLight
              key={x}
              position={[x, 1.02, -2.36]}
              color="#deeeff"
              intensity={0.46}
              distance={1.24}
            />
          ))}
        </group>
      </group>
    </>
  )
}
