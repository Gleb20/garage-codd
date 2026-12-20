import React, { Suspense, useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { NeutralToneMapping, PCFShadowMap } from 'three'
import { Projects } from '../ui/Projects'
import { Header } from '../ui/Header'
import { Hotspots } from '../ui/Hotspots.tsx'
import { Hud } from '../ui/Hud'
import { useGarage } from './useGarage'
import Studio from '../rendering/Studio'

const params = new URLSearchParams(location.search)
const debug = params.has('qa')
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
  render() {
    return this.state.failed ? (
      <div className="loading">
        Не удалось загрузить модель. Проверьте WebGL 2.
        <button onClick={() => location.reload()}>Повторить</button>
      </div>
    ) : (
      this.props.children
    )
  }
}
export default function App({ initialId }) {
  const controls = useGarage(initialId)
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
    <main data-mode={mode} data-car={current} className={ok ? 'ready' : ''}>
      {!tour && <Header controls={controls} />}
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
        <Boundary>
          <Canvas
            frameloop={debug ? 'always' : 'demand'}
            shadows={{ type: PCFShadowMap }}
            dpr={[1, 1.6]}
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
                  initialId,
                  speedRef,
                  projectsRef,
                  commandRef,
                  hotspotRef,
                  inspect: controls.inspecting,
                  night: tour ? params.has('night') : controls.night,
                  tour,
                  selectRef: controls.selectRef,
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
          {!ok && (
            <div className="loading">
              <span />
              Загружаем {controls.model.title}
            </div>
          )}
        </Boundary>
      </div>
      {!tour && <Hud controls={controls} speedRef={speedRef} />}
    </main>
  )
}
