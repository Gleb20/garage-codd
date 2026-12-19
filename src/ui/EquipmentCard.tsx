import { useLayoutEffect, useRef } from 'react'
import { X, ZoomIn } from 'lucide-react'
import type { EquipmentPoint } from '../vehicles/types.ts'

type Props = {
  point: EquipmentPoint
  on: boolean
  onToggle: () => void
  onClose: () => void
  detail?: { label: string; select: () => void }
}

export function EquipmentCard({ point, on, onToggle, onClose, detail }: Props) {
  const panel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    panel.current?.focus({ preventScroll: true })
  }, [])
  return (
    <section
      className="equipment-card"
      ref={panel}
      tabIndex={-1}
      aria-labelledby="point-title"
      aria-describedby="point-description"
    >
      <div>
        <h2 id="point-title">{point.label}</h2>
        <p id="point-description">{point.description}</p>
      </div>
      {(point.action || detail) && (
        <div className="point-actions">
          {point.action && (
            <button className="toggle-point" onClick={onToggle}>
              {point.action[Number(on)]}
            </button>
          )}
          {detail && (
            <button className="tools" onClick={detail.select}>
              <ZoomIn aria-hidden />
              {detail.label}
            </button>
          )}
        </div>
      )}
      <button
        className="close-point"
        aria-label={point.view === 'cabin' ? 'Выйти из салона' : 'Закрыть карточку'}
        title="Общий вид (Esc)"
        onClick={onClose}
      >
        <X aria-hidden />
      </button>
    </section>
  )
}
