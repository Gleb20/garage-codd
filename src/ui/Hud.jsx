import React, { useRef } from 'react'
import { EquipmentList } from './EquipmentList.tsx'
import { EquipmentCard } from './EquipmentCard.tsx'
import { Panel } from './Panel.tsx'
import { Route, List, Scan, Rotate3d } from 'lucide-react'

const afloat = { drive: 'На реке', enter: 'К пирсу', leave: 'Отход', closing: 'Готовимся к отходу' }
const status = {
  drive: 'МКАД',
  enter: 'На стоянку',
  closing: 'Закрываем отсеки',
  leave: 'Выезд',
  loading: 'Загрузка',
  swap: 'Смена машины',
}

export function Hud({ controls, speedRef }) {
  const {
    switching,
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
    setHover,
  } = controls
  const { panel, setPanel } = controls
  const list = panel === 'equipment'
  const trigger = useRef(null)
  const close = () => {
    setPanel(null)
    setHover(null)
  }
  const { points, detail } = model
  const point = inspecting && request.point && points[request.point]
  const stopped = mode === 'park'
  const moving = mode === 'drive' || mode === 'enter' || mode === 'leave'
  const hasList = Object.keys(points).length > 0
  return (
    <footer>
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
              : point.next && (!point.action || active[request.point])
                ? { label: points[point.next].label, select: () => handle(point.next) }
                : undefined
          }
        />
      ) : (
        inspecting && (
          <div className="hint">
            <Rotate3d />
            Вращайте и приближайте
          </div>
        )
      )}
      <div className="roadbar" hidden={!ok}>
        <div className="mode" hidden={stopped}>
          <span aria-live="polite">
            {model.route === 'cycle' && mode === 'drive'
              ? 'Велодорожка'
              : (model.route === 'water' && afloat[mode]) || status[mode]}
          </span>
          <span className="speed" hidden={!moving}>
            {' '}
            ·{' '}
            <b id="speed" ref={speedRef}>
              80
            </b>{' '}
            км/ч
          </span>
        </div>
        {hasList && (
          <button
            ref={trigger}
            className="equipment-trigger"
            data-id="equipment"
            title="Оснащение"
            aria-label="Оснащение"
            aria-haspopup="dialog"
            aria-expanded={list}
            disabled={switching}
            onClick={() => setPanel('equipment')}
          >
            <List />
            {stopped && 'Оснащение'}
          </button>
        )}
        <button
          className={park ? 'return' : 'inspect'}
          data-id="trip"
          disabled={switching}
          onClick={() => drive(!park)}
        >
          {park ? <Route /> : <Scan />}
          {park ? (model.route !== 'road' ? 'В путь' : 'На МКАД') : 'Осмотреть'}
        </button>
      </div>
      {list && (
        <Panel kind="equipment" title="Оснащение" close={close}>
          <EquipmentList
            points={points}
            title={model.title}
            active={active}
            view={request.name}
            disabled={!ok || switching}
            hover={hover}
            onHover={setHover}
            onSelect={(id) => {
              close()
              handle(id, trigger.current)
            }}
          />
        </Panel>
      )}
    </footer>
  )
}
