import { Check, RotateCw } from 'lucide-react'
import { asset } from '../shared/assets.ts'
import type { VehicleDefinition } from '../vehicles/types.ts'
import { Panel } from './Panel.tsx'

type Props = {
  models: readonly Pick<VehicleDefinition, 'id' | 'title' | 'service'>[]
  current: string
  pending: string | null
  failed: Partial<Record<string, boolean>>
  select: (id: string) => void
  close: () => void
}

export function Catalog({ models, current, pending, failed, select, close }: Props) {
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
            <img src={asset('thumbnails/' + id + '.webp')} alt="" width="640" height="384" />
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
