import type { EquipmentPoint, EquipmentState } from '../vehicles/types.ts'

type Props = {
  points: Readonly<Record<string, EquipmentPoint>>
  title: string
  active: EquipmentState
  view: string
  disabled: boolean
  hover: string | null
  onHover: (id: string | null) => void
  onSelect: (id: string, origin: HTMLButtonElement) => void
}

export function EquipmentList({
  points,
  title,
  active,
  view,
  disabled,
  hover,
  onHover,
  onSelect,
}: Props) {
  const entries = Object.entries(points)
  if (!entries.length) return null
  return (
    <nav className="equipment-list" aria-label={'Оснащение — ' + title}>
      {entries.map(([id, { label, icon: Icon, action, view: target }]) => (
        <button
          key={id}
          disabled={disabled}
          data-id={id}
          aria-pressed={action ? !!active[id] : view === target}
          className={id === hover ? 'linked' : ''}
          onMouseEnter={() => onHover(id)}
          onMouseLeave={() => onHover(null)}
          onFocus={(e) => {
            if (e.target.matches(':focus-visible')) onHover(id)
          }}
          onBlur={() => onHover(null)}
          onClick={(e) => onSelect(id, e.currentTarget)}
        >
          <Icon aria-hidden />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
