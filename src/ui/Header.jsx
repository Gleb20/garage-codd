import React from 'react'
import { asset } from '../shared/assets.ts'
import { fleet } from '../vehicles/registry.ts'
import {
  Maximize,
  Minimize,
  Scan,
  RotateCcw,
  ArrowDownToLine,
  Play,
  Square,
  Moon,
  Sun,
} from 'lucide-react'
export function Header({ controls }) {
  const { current, pending, failed, change, switching, model, tour, ok, handle, full } = controls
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
        <h1>{model.title}</h1>
        <div className="fleet" role="group" aria-label="Выбрать машину">
          {fleet.map(({ id, title, shortName }) => (
            <button
              key={id}
              disabled={!ok || switching || pending === id}
              aria-busy={pending === id}
              aria-live="polite"
              data-retry={failed[id] || undefined}
              aria-label={
                pending === id
                  ? 'Загружаем ' + title
                  : pending && id === current
                    ? 'Остаться на ' + title
                    : failed[id]
                      ? 'Повторить загрузку — ' + title
                      : shortName
              }
              title={
                pending === id
                  ? 'Загружаем ' + title
                  : failed[id]
                    ? 'Повторить загрузку — ' + title
                    : title
              }
              data-car={id}
              aria-pressed={id === current}
              onClick={() => change(id)}
            >
              {failed[id] ? '↻ ' : ''}
              {shortName}
              {pending === id ? '…' : ''}
            </button>
          ))}
        </div>
      </div>
      <div className="actions">
        <button
          data-id="night"
          disabled={!ok}
          title={controls.night ? 'Включить день' : 'Включить ночь'}
          aria-label="Ночной режим"
          aria-pressed={controls.night}
          onClick={controls.toggleNight}
        >
          {controls.night ? <Sun /> : <Moon />}
          <span>{controls.night ? 'День' : 'Ночь'}</span>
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
        <button title="Общий вид" aria-label="Общий вид" onClick={() => handle('home')}>
          <Scan />
          <span>Общий вид</span>
        </button>
        <button title="Сбросить всё" aria-label="Сбросить всё" onClick={() => handle('reset')}>
          <RotateCcw />
        </button>
        {model.download && (
          <a
            title="Скачать модель GLB"
            aria-label="Скачать модель GLB"
            href={asset(model.model)}
            download={model.download}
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
