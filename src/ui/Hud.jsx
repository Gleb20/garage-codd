import { EquipmentList } from './EquipmentList.tsx'
import { EquipmentCard } from './EquipmentCard.tsx'
import React from 'react'
import { fleet, primary, vehicleById } from '../vehicles/registry.ts'
import { Route, ParkingSquare, Mouse, Rotate3d, ArrowLeft, ArrowRight } from 'lucide-react'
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
    pending,
    mode,
    request,
    model,
    active,
    hover,
    handle,
    drive,
    ok,
    park,
    inspecting,
    closeInspection,
    tour,
    setHover,
    change,
    rear,
  } = controls
  const { points, detail } = model
  const point = inspecting && request.point && points[request.point]
  const hasActions = Object.values(points).some((point) => point.action)
  const other = fleet.find((v) => v !== primary && v.id !== current)
  return (
    <footer>
      <div className="roadbar">
        <div className="mode" aria-live="polite">
          {pending ? 'Загружаем ' + vehicleById[pending].shortName : status[mode]}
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
      {point ? (
        <EquipmentCard
          key={request.point}
          point={point}
          on={!!active[request.point]}
          onToggle={() => handle(request.point)}
          onClose={closeInspection}
          detail={
            detail && active[detail.parent] && detail.views.includes(request.name)
              ? {
                  label: detail.labels[request.name === detail.action ? 1 : 0],
                  select: () => handle(detail.action),
                }
              : undefined
          }
        />
      ) : (
        !switching &&
        Object.keys(points).length > 0 &&
        !tour &&
        (mode === 'drive' || mode === 'enter' || request.name === 'home') && (
          <div className="hint">
            <Mouse size={16} /> <span>Вращайте и приближайте модель</span>
            <i />
            {mode === 'drive'
              ? 'Выберите деталь для остановки'
              : mode === 'enter'
                ? 'Осмотр начнётся после остановки'
                : 'Выберите точку на машине или деталь в списке'}
          </div>
        )
      )}
      <EquipmentList
        points={points}
        title={model.title}
        active={active}
        view={request.name}
        disabled={!ok || switching}
        hover={hover}
        onHover={setHover}
        onSelect={handle}
      />
      {!hasActions && (
        <div className="other">
          <button disabled={switching || pending === primary.id} onClick={() => change(primary.id)}>
            <ArrowLeft />К пикапу
          </button>
          <button disabled={switching} onClick={rear}>
            <Rotate3d />
            {request.name === 'rear' ? 'Вид спереди' : 'Вид сзади'}
          </button>
          {other && (
            <button disabled={switching || pending === other.id} onClick={() => change(other.id)}>
              {other.shortName}
              <ArrowRight />
            </button>
          )}
        </div>
      )}
    </footer>
  )
}
