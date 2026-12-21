import React, { useRef, useState } from 'react'
import { fleet, vehicleById } from '../vehicles/registry.ts'
import { Panel } from './Panel.tsx'
import { Catalog, useCatalogPreviews } from './Catalog.tsx'
import {
  Copy,
  Maximize,
  Minimize,
  Scan,
  RotateCcw,
  Rotate3d,
  Play,
  Square,
  CloudRain,
  Snowflake,
  TreePine,
  Moon,
  Sun,
  ChevronDown,
  Ellipsis,
  X,
} from 'lucide-react'

function PerfCopy({ perf }) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState('')
  async function copy() {
    const report = perf.report()
    try {
      await navigator.clipboard.writeText(report)
      setManual('')
      setCopied(true)
    } catch {
      setCopied(false)
      setManual(report)
    }
  }
  return (
    <>
      <button data-id="perf" onClick={copy}>
        <Copy aria-hidden="true" />
        <span aria-live="polite">{copied ? 'Отчёт скопирован' : 'Скопировать отчёт'}</span>
      </button>
      {manual && (
        <label className="perf-manual">
          Скопируйте отчёт вручную
          <textarea autoFocus readOnly value={manual} onFocus={(e) => e.target.select()} />
        </label>
      )}
    </>
  )
}

function Options({ controls, close, perf, season }) {
  const { model, handle, full, park, rear, request, switching } = controls
  const run = (action) => () => {
    close()
    action()
  }
  return (
    <Panel kind="options" title="Действия" close={close}>
      <button disabled={switching} onClick={run(() => handle('home'))}>
        <Scan />
        Общий вид
      </button>
      {park && model.views.rear && !model.tour && (
        <button disabled={switching} onClick={run(rear)}>
          <Rotate3d />
          {request.name === 'rear' ? 'Вид спереди' : 'Вид сзади'}
        </button>
      )}
      <button
        data-id="rain"
        role="switch"
        aria-checked={controls.rain}
        onClick={controls.toggleRain}
      >
        {season.winter ? <Snowflake aria-hidden="true" /> : <CloudRain aria-hidden="true" />}
        {season.winter ? 'Снег' : 'Дождь'}
        <span aria-hidden="true" />
      </button>
      <button
        data-id="season"
        role="switch"
        aria-checked={season.winter}
        disabled={switching || !!controls.pending}
        onClick={run(() => season.toggle())}
      >
        <TreePine aria-hidden="true" />
        Новогодний режим
        <span aria-hidden="true" />
      </button>
      <button disabled={switching} onClick={run(() => handle('reset'))}>
        <RotateCcw />
        Сбросить всё
      </button>
      {document.fullscreenEnabled && (
        <button
          onClick={run(() =>
            full ? document.exitFullscreen() : document.documentElement.requestFullscreen(),
          )}
        >
          {full ? <Minimize /> : <Maximize />}
          {full ? 'Выйти из полного экрана' : 'На весь экран'}
        </button>
      )}
      {perf && <PerfCopy perf={perf} />}
    </Panel>
  )
}

export function Header({ controls, perf, season }) {
  const { current, pending, failed, failure, change, switching, model, tour, ok, handle, night } =
    controls
  const { panel, setPanel } = controls
  useCatalogPreviews(fleet, season.winter, ok && !season.stage)
  const trigger = useRef(null)
  const close = () => setPanel(null)
  const choose = (id) => {
    trigger.current?.focus({ preventScroll: true })
    change(id)
  }
  return (
    <header>
      <div className="identity">
        <div className="brand">
          <svg viewBox="0 0 42 23" width="32" aria-hidden="true">
            <path
              d="M1 22 13 1h6L7 22zm11 0L24 1h6L18 22zm11 0L35 1h6L29 22z"
              fill="currentColor"
            />
          </svg>
          Гараж ЦОДД
        </div>
        <h1>
          <button
            ref={trigger}
            data-id="catalog"
            title="Выбрать транспорт"
            aria-label={model.title + ' — выбрать транспорт'}
            aria-haspopup="dialog"
            aria-expanded={panel === 'catalog'}
            disabled={!ok}
            aria-disabled={switching}
            onClick={() => !switching && setPanel('catalog')}
          >
            {model.title}
            <ChevronDown />
          </button>
        </h1>
      </div>
      <div className="actions">
        <button
          data-id="night"
          disabled={!ok}
          title={night ? 'Включить день' : 'Включить ночь'}
          aria-label="Ночной режим"
          aria-pressed={night}
          onClick={controls.toggleNight}
        >
          {night ? <Sun /> : <Moon />}
          <span>{night ? 'День' : 'Ночь'}</span>
        </button>
        {model.tour && (
          <button
            className="tour"
            title={tour ? 'Остановить показ' : 'Запустить показ'}
            disabled={!ok || switching}
            aria-label={tour ? 'Остановить показ' : 'Запустить показ'}
            aria-pressed={tour}
            onClick={() => handle('tour')}
          >
            {tour ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
            <span>{tour ? 'Стоп' : 'Показ'}</span>
          </button>
        )}
        <button
          data-id="options"
          aria-label="Действия"
          title="Действия"
          aria-haspopup="dialog"
          aria-expanded={panel === 'options'}
          disabled={!ok}
          onClick={() => setPanel('options')}
        >
          <Ellipsis />
        </button>
      </div>
      {(pending || failure) && (
        <div className="notice">
          {pending ? (
            <span role="status">Загружаем {vehicleById[pending].shortName}…</span>
          ) : (
            <>
              <span role="alert">Не загрузился {vehicleById[failure].shortName}</span>
              <button onClick={() => choose(failure)}>Повторить</button>
            </>
          )}
          <button
            aria-label={pending ? 'Отменить загрузку' : 'Скрыть ошибку'}
            onClick={() => choose(current)}
          >
            <X />
          </button>
        </div>
      )}
      {panel === 'catalog' && (
        <Catalog
          models={fleet}
          winter={season.winter}
          {...{ current, pending, failed, select: choose, close }}
        />
      )}
      {panel === 'options' && (
        <Options controls={controls} close={close} perf={perf} season={season} />
      )}
    </header>
  )
}
