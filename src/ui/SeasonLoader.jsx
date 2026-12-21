import React, { useEffect, useLayoutEffect, useRef } from 'react'
import { Snowflake } from 'lucide-react'

function Crystal({ progress, leaving }) {
  const ref = useRef(null)
  const amount = useRef(progress)
  useLayoutEffect(() => {
    amount.current = progress
  }, [progress])
  useEffect(() => {
    let closed = false,
      release
    // Держим программу заставки в ленивой части. Статическая снежинка
    // остаётся при недоступном контексте или ограничении анимации.
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      import('./crystal.js')
        .then(({ crystal }) => {
          if (!closed) release = crystal(ref.current, amount, leaving)
        })
        .catch(() => {})
    return () => {
      closed = true
      release?.()
    }
  }, [leaving])
  return (
    <div className="crystal" aria-hidden="true">
      <canvas ref={ref} width="320" height="320" hidden />
      <Snowflake strokeWidth={1} />
    </div>
  )
}

export function SeasonLoader({ season }) {
  const modal = useRef(null)
  const { stage, stop, winter, toggle } = season
  useLayoutEffect(() => {
    const dialog = modal.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const title = stage.failed
    ? 'Не удалось сменить сезон'
    : winter
      ? 'Возвращаемся в лето'
      : 'Зимний патруль'
  return (
    <dialog
      className="season-loading"
      ref={modal}
      aria-labelledby="season-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation()
      }}
      onCancel={(e) => {
        e.preventDefault()
        if (stage.cancelable) stop()
      }}
    >
      {!stage.failed && <Crystal progress={stage.value} leaving={winter} />}
      <h2 id="season-title" aria-live="polite">
        {title}
      </h2>
      {stage.failed ? (
        <>
          <p>Проверьте соединение и попробуйте ещё раз.</p>
          <button className="retry-season" onClick={() => toggle()}>
            Повторить
          </button>
        </>
      ) : (
        <progress value={stage.value} max="100" aria-label="Подготовка сцены" />
      )}
      <button disabled={!stage.cancelable} onClick={stop}>
        {stage.failed ? 'К поездке' : 'Отмена'}
      </button>
    </dialog>
  )
}
