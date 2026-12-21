import { useEffect } from 'react'
import { Check, RotateCw } from 'lucide-react'
import { asset } from '../shared/assets.ts'
import type { VehicleDefinition } from '../vehicles/types.ts'
import { Panel } from './Panel.tsx'

type Props = {
  models: readonly Pick<VehicleDefinition, 'id' | 'title' | 'service'>[]
  winter?: boolean
  current: string
  pending: string | null
  failed: Partial<Record<string, boolean>>
  select: (id: string) => void
  close: () => void
}

const thumbnail = (id: string, winter: boolean) =>
  asset('thumbnails/' + id + (winter ? '-winter.webp' : '.webp'))

// Диалог размонтируется при закрытии. Оставляем в памяти только карточки
// посещённых сезонов, один адрес на модель и сезон, без ссылок на 3D-сцену.
const previews = new Map<string, HTMLImageElement>()

export function useCatalogPreviews(models: Props['models'], winter: boolean, ready: boolean) {
  useEffect(() => {
    if (!ready) return
    function warm() {
      for (const { id } of models) {
        const src = thumbnail(id, winter)
        if (previews.has(src)) continue
        const image = new Image()
        previews.set(src, image)
        image.fetchPriority = 'low'
        image.src = src
        image.decode().catch(() => previews.delete(src))
      }
    }
    if (typeof window.requestIdleCallback === 'function') {
      const job = window.requestIdleCallback(warm, { timeout: 1000 })
      return () => window.cancelIdleCallback(job)
    }
    const timer = setTimeout(warm, 100)
    return () => clearTimeout(timer)
  }, [models, winter, ready])
}

export function Catalog({
  models,
  winter = false,
  current,
  pending,
  failed,
  select,
  close,
}: Props) {
  return (
    <Panel title="Выберите транспорт" kind="catalog" close={close}>
      <div className="fleet">
        {models.map(({ id, title, service }) => (
          <button
            key={id}
            data-car={id}
            aria-pressed={id === current}
            aria-current={id === current || undefined}
            aria-busy={pending === id}
            disabled={pending === id}
            data-retry={failed[id] || undefined}
            onClick={() => {
              close()
              select(id)
            }}
          >
            <img
              key={thumbnail(id, winter)}
              src={thumbnail(id, winter)}
              alt=""
              width="480"
              height="288"
              onError={({ currentTarget: image }) => {
                if (winter && image.getAttribute('src') === thumbnail(id, true))
                  image.src = thumbnail(id, false)
                else image.style.visibility = 'hidden'
              }}
            />
            <strong>{title}</strong>
            <span>{service}</span>
            {id === current && <Check className="selected" aria-hidden />}
            {failed[id] && (
              <b>
                <RotateCw aria-hidden />
                Повторить
              </b>
            )}
            {pending === id && <b>Загрузка…</b>}
            {pending && id === current && <b>Остаться</b>}
          </button>
        ))}
      </div>
    </Panel>
  )
}
