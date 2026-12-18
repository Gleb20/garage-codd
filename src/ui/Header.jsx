import React from 'react'
import { fleet, primary, vehicleById, modelUrl } from '../vehicles/registry.ts'
import { Maximize, Minimize, Scan, RotateCcw, ArrowDownToLine, Play, Square } from 'lucide-react'
export function Header({ controls }) {
  const { current, request, available, change, switching, pickup, tour, ok, handle, full } =
    controls
  return (
    <header>
      <div className="identity">
        <div className="brand">
          <svg viewBox="0 0 42 23" width="36" aria-hidden="true">
            <path
              d="M1 22 13 1h6L7 22zm11 0L24 1h6L18 22zm11 0L35 1h6L29 22z"
              fill="currentColor"
            />
          </svg>
          Дорожный патруль
        </div>
        <h1>{vehicleById[current].title}</h1>
        <div className="fleet" role="group" aria-label="Выбрать машину">
          {fleet.map(({ id, title, shortName }) => (
            <button
              key={id}
              disabled={switching || available[id] === undefined}
              data-retry={available[id] === false || undefined}
              aria-label={available[id] === false ? 'Повторить загрузку — ' + title : shortName}
              title={available[id] === false ? 'Повторить загрузку — ' + title : title}
              data-car={id}
              aria-pressed={id === request.id}
              onClick={() => change(id)}
            >
              {available[id] === false ? '↻ ' : ''}
              {shortName}
            </button>
          ))}
        </div>
      </div>
      <div className="actions">
        {pickup && (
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
        <button title="Общий вид" aria-label="Общий вид" onClick={() => handle('home')}>
          <Scan />
          <span>Общий вид</span>
        </button>
        <button title="Сбросить всё" aria-label="Сбросить всё" onClick={() => handle('reset')}>
          <RotateCcw />
        </button>
        {pickup && (
          <a
            title="Скачать модель GLB"
            aria-label="Скачать модель GLB"
            href={modelUrl}
            download="Great-Wall-Poer.glb"
          >
            <ArrowDownToLine />
          </a>
        )}
        {document.fullscreenEnabled && (
          <button
            title={full ? 'Выйти из полного экрана' : 'На весь экран'}
            aria-label={full ? 'Выйти из полного экрана' : 'На весь экран'}
            onClick={() =>
              full ? document.exitFullscreen() : document.documentElement.requestFullscreen()
            }
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        )}
      </div>
    </header>
  )
}
