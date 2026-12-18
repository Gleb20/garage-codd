import React from 'react'
import { fleet, primary, vehicleById } from '../vehicles/registry.ts'
import {
  Route,
  ParkingSquare,
  ChevronRight,
  Mouse,
  ZoomIn,
  Rotate3d,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react'
const status = {
  drive: 'МКАД',
  enter: 'Съезжаем на парковку',
  park: 'На парковке',
  closing: 'Закрываем отсеки',
  leave: 'Выезжаем на МКАД',
  loading: 'Загружаем',
  swap: 'Смена машины',
}

export function Hud({ controls, speedRef }) {
  const {
    current,
    switching,
    available,
    mode,
    request,
    pickup,
    active,
    hover,
    handle,
    drive,
    ok,
    park,
    detail,
    tour,
    setHover,
    change,
    dispatch,
  } = controls
  const items = vehicleById[current].actions
  const other = fleet.find((v) => v !== primary && v.id !== current)
  return (
    <footer>
      <div className="roadbar">
        <div className="mode" aria-live="polite">
          {status[mode]}
        </div>
        <div className="speed" hidden={mode === 'park' || mode === 'swap' || mode === 'closing'}>
          <b id="speed" ref={speedRef}>
            80
          </b>{' '}
          км/ч
        </div>
        <button data-id="trip" disabled={!ok || switching} onClick={() => drive(!park)}>
          {park ? <Route /> : <ParkingSquare />}
          {park ? 'На МКАД' : 'На парковку'}
        </button>
      </div>
      {request.name === 'cabin' && mode === 'park' ? (
        <button className="tools" onClick={() => handle('home')}>
          <Rotate3d />
          Осмотритесь мышью или пальцем
          <ChevronRight />
          Выйти
        </button>
      ) : active.cargo && mode === 'park' && ['cargo', 'tools', 'all'].includes(request.name) ? (
        <button className="tools" onClick={() => handle('tools')}>
          <ZoomIn />
          {detail ? 'К багажнику' : 'Инструменты крупно'}
          <ChevronRight />
        </button>
      ) : (
        !switching &&
        pickup &&
        !tour &&
        (mode === 'drive' || mode === 'enter' || request.name === 'home') && (
          <div className="hint">
            <Mouse size={16} /> <span>Вращайте и приближайте модель</span>
            <i />
            {mode === 'drive'
              ? 'Выберите действие для остановки'
              : mode === 'enter'
                ? 'Действие начнётся после остановки'
                : 'Нажмите на деталь или выберите действие'}
          </div>
        )
      )}
      {pickup ? (
        <nav aria-label="Действия с пикапом">
          {items.map(([id, text, Icon]) => (
            <button
              key={id}
              disabled={!ok || switching}
              data-id={id}
              aria-pressed={
                !!active[id] || (id === request.name && ['winch', 'cabin'].includes(id))
              }
              className={id === hover ? 'linked' : ''}
              onMouseEnter={() => setHover(id)}
              onMouseLeave={() => setHover(null)}
              onFocus={(e) => {
                if (e.target.matches(':focus-visible')) setHover(id)
              }}
              onBlur={() => setHover(null)}
              onClick={() => handle(id)}
            >
              <Icon />
              <span>{text}</span>
            </button>
          ))}
        </nav>
      ) : (
        <div className="other">
          <button disabled={switching} onClick={() => change(primary.id)}>
            <ArrowLeft />К пикапу
          </button>
          <button
            disabled={switching}
            onClick={() =>
              dispatch({ ...request, name: request.name === 'rear' ? 'home' : 'rear' })
            }
          >
            <Rotate3d />
            {request.name === 'rear' ? 'Вид спереди' : 'Вид сзади'}
          </button>
          {other && (
            <button disabled={switching || !available[other.id]} onClick={() => change(other.id)}>
              {other.shortName}
              <ArrowRight />
            </button>
          )}
        </div>
      )}
    </footer>
  )
}
