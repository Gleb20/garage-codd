import React, { Suspense, useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { NeutralToneMapping, PCFShadowMap } from 'three'
import { Header } from '../ui/Header'
import { Hud } from '../ui/Hud'
import { useGarage } from './useGarage'
import Studio from '../rendering/Studio'

const debug = new URLSearchParams(location.search).has('qa')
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
export default function App() {
  const controls = useGarage()
  const speedRef = useRef(null)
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
      <Header controls={controls} />
      <div
        className="stage"
        onWheel={() => play(false)}
        onPointerDown={() => play(false)}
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
                  speedRef,
                  night: controls.night,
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
          {!ok && (
            <div className="loading">
              <span />
              Загружаем пикап
            </div>
          )}
        </Boundary>
      </div>
      <Hud controls={controls} speedRef={speedRef} />
    </main>
  )
}
