import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

type Props = {
  title: string
  kind: 'catalog' | 'equipment' | 'options'
  close: () => void
  children: ReactNode
}

// Нативный dialog удерживает Tab внутри и возвращает фокус при закрытии.
export function Panel({ title, kind, close, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const first =
      dialog.querySelector<HTMLElement>('[aria-current=true]') ??
      dialog.querySelector<HTMLElement>('button:not(:disabled)')
    first?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className={kind}
      aria-label={title}
      ref={ref}
      onCancel={close}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="panel">
        <h2>{title}</h2>
        {children}
        <button className="dismiss" aria-label="Закрыть" onClick={close}>
          <X />
        </button>
      </div>
    </dialog>
  )
}
