import { useImperativeHandle, useRef, type Ref } from 'react'
import { Info, Plus, Minus } from 'lucide-react'
import type { EquipmentPoint, EquipmentState } from '../vehicles/types.ts'
import { hitSize } from '../rendering/hotspots.ts'

type Projection = { id: string; x: number; y: number }

function place(layer: HTMLDivElement, projected: readonly Projection[]) {
  // У шапки и подвала прозрачная середина, учитываем только занятые области.
  const hud = layer.closest('main')!.querySelectorAll('header > *, footer > :not([hidden])')
  const rects = Array.from(hud, (el) => el.getBoundingClientRect())
  const half = hitSize / 2
  for (const button of layer.querySelectorAll('button')) {
    const point = projected.find((p) => p.id === button.dataset.hotspot)
    const hidden =
      !point ||
      rects.some(
        (r) =>
          point.x + half > r.left &&
          point.x - half < r.right &&
          point.y + half > r.top &&
          point.y - half < r.bottom,
      )
    if (hidden && document.activeElement === button) {
      const item = layer
        .closest('main')!
        .querySelector<HTMLButtonElement>(`.equipment-list [data-id="${button.dataset.hotspot}"]`)
      item?.focus({ preventScroll: true })
    }
    if (button.hidden !== hidden) button.hidden = hidden
    if (point && !hidden) {
      const translate = point.x + 'px ' + point.y + 'px'
      if (button.style.translate !== translate) button.style.translate = translate
    }
  }
}

type Props = {
  ref: Ref<(points: readonly Projection[]) => void>
  points: Readonly<Record<string, EquipmentPoint>>
  selected?: string
  active: EquipmentState
  onSelect: (id: string, origin: HTMLButtonElement) => void
}

export function Hotspots({ ref, points, selected, active, onSelect }: Props) {
  const layer = useRef<HTMLDivElement>(null)
  useImperativeHandle(ref, () => (projected) => place(layer.current!, projected), [])
  return (
    <div className="hotspots" ref={layer} role="group" aria-label="Точки на машине">
      {Object.entries(points).map(([id, { label, action }]) => {
        if (!action && id === selected) return null
        const on = !!active[id]
        const Icon = action ? (on ? Minus : Plus) : Info
        const title = label + ' — ' + (action ? action[Number(on)] : 'Осмотреть')
        return (
          <button
            key={id}
            data-hotspot={id}
            hidden
            style={{ width: hitSize, height: hitSize }}
            title={title}
            aria-label={title}
            aria-pressed={action ? on : undefined}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onClick={(e) => onSelect(id, e.currentTarget)}
          >
            <Icon aria-hidden />
          </button>
        )
      })}
    </div>
  )
}
