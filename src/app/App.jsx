import React, { Suspense, useLayoutEffect, useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { NeutralToneMapping, PCFShadowMap } from 'three'
import { Projects } from '../ui/Projects'
import { Header } from '../ui/Header'
import { Hotspots } from '../ui/Hotspots.tsx'
import { Hud } from '../ui/Hud'
import { createPerf } from './perf.ts'
import { useGarage } from './useGarage'
import { useSeason } from './useSeason'
import { SeasonLoader } from '../ui/SeasonLoader'
import { fullDpr } from '../rendering/resolution.ts'
import Studio from '../rendering/Studio'

const params = new URLSearchParams(location.search)
const debug = params.has('qa')
// Адаптацию пока проверяем отдельно. Отчёт perf сам по себе
// должен показывать тот же режим, что и обычный просмотр.
const adaptive = !debug && params.get('quality') === 'adaptive'
const perf = !debug && params.get('perf') === '1' ? createPerf() : undefined

function Measurements({ controls }) {
  useLayoutEffect(() => perf.listen(), [])
  useLayoutEffect(() => perf.commit(controls))
  return null
}

const tour =
  debug &&
  (params.has('river')
    ? params.has('pier')
      ? 'pier'
      : params.has('wake')
        ? 'wake'
        : 'river'
    : params.has('cycle') && 'cycle')
class Boundary extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error) {
    this.props.splash.fail(/WebGL context/i.test(error.message))
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
export default function App({ splash }) {
  const controls = useGarage(splash.id, params)
  const season = useSeason(controls.ok && !tour, params, controls.pauseTour)
  useLayoutEffect(() => {
    if (controls.ok) splash.open()
  }, [controls.ok, splash])
  const projectsRef = useRef(null)
  const commandRef = useRef(null)
  const speedRef = useRef(null)
  const hotspotRef = useRef(null)
  const inspect = controls.inspecting && controls.request.name !== 'cabin'
  const gesture = useRef(null)
  const {
    mode,
    current,
    ok,
    play,
    setHover,
    active,
    request,
    ready,
    handle,
    hover,
    notify,
    selected,
  } = controls
  return (
    <main
      onClickCapture={perf?.click}
      inert={!ok}
      data-mode={mode}
      data-car={current}
      data-season={season.winter ? 'newYear' : 'standard'}
      className={ok ? 'ready' : ''}
    >
      {perf && <Measurements controls={controls} />}
      {!tour && <Header controls={controls} perf={perf} season={season} />}
      {season.stage && <SeasonLoader season={season} />}
      <div
        className="stage"
        onWheel={() => play(false)}
        onPointerDownCapture={(e) => {
          gesture.current = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null
          play(false)
        }}
        onPointerMoveCapture={(e) => {
          const start = gesture.current
          if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5)
            gesture.current = null
        }}
        onPointerCancelCapture={() => {
          gesture.current = null
        }}
        onClickCapture={(e) => {
          // Клавиатурный click не имеет соответствующего pointerdown.
          if (e.detail && !gesture.current) e.stopPropagation()
          gesture.current = null
        }}
        onPointerLeave={() => setHover(null)}
      >
        <Boundary splash={splash}>
          <Canvas
            frameloop={debug ? 'always' : 'demand'}
            shadows={{ type: PCFShadowMap }}
            dpr={[1, fullDpr]}
            camera={{ fov: 35.8, near: 0.045, far: 420, position: [-6, 3, -7] }}
            gl={{
              alpha: true,
              antialias: true,
              toneMapping: NeutralToneMapping,
              toneMappingExposure: 1.0,
              preserveDrawingBuffer: debug,
            }}
          >
            <Suspense fallback={null}>
              <Studio
                {...{
                  splash,
                  seasonRef: season.bridge,
                  adaptive,
                  steady:
                    ok &&
                    !controls.pending &&
                    !controls.failure &&
                    !controls.switching &&
                    !controls.panel &&
                    !controls.park,
                  perf,
                  speedRef,
                  projectsRef,
                  commandRef,
                  hotspotRef,
                  inspect: controls.inspecting,
                  rain: controls.rain,
                  night: tour ? params.has('night') : controls.night,
                  tour,
                  selectRef: controls.selectRef,
                  pending: controls.pending,
                  active,
                  request,
                  ready,
                  handle,
                  hover,
                  setHover,
                  debug,
                  notify,
                  selected,
                }}
              />
            </Suspense>
          </Canvas>
          {!tour &&
            ok &&
            controls.model.route === 'road' &&
            !controls.pending &&
            !controls.failure &&
            !controls.switching &&
            !controls.park &&
            mode === 'drive' && <Projects ref={projectsRef} send={commandRef} />}
          {inspect && (
            <Hotspots
              ref={hotspotRef}
              points={controls.model.points}
              selected={request.point}
              active={active}
              onSelect={handle}
            />
          )}
        </Boundary>
      </div>
      {!tour && <Hud controls={controls} speedRef={speedRef} />}
    </main>
  )
}
