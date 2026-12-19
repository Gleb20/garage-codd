import React, { useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  GalleryHorizontalEnd,
} from 'lucide-react'
import { projects } from '../simulation/prism.ts'

function Preview({ view, command }) {
  const dialog = useRef(null)
  const { index, ready, back } = view
  const item = projects[index]
  useLayoutEffect(() => {
    const el = dialog.current
    el.showModal()
    el.querySelector('button').focus({ preventScroll: true })
    return () => el.close()
  }, [])
  const turn = (d) => {
    if (ready) command(d)
  }
  return (
    <dialog
      ref={dialog}
      className="projects"
      aria-label="Проекты Московского транспорта"
      onCancel={(e) => {
        e.preventDefault()
        command('back')
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          command('back')
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          if (!e.repeat) turn(e.key === 'ArrowLeft' ? -1 : 1)
        }
      }}
    >
      <button className="projects-back" aria-disabled={back} onClick={() => command('back')}>
        <ArrowLeft />
        Назад
      </button>
      <div className="projects-bar">
        <div className="projects-nav">
          <button aria-label="Предыдущий проект" aria-disabled={!ready} onClick={() => turn(-1)}>
            <ChevronLeft />
          </button>
          <span>
            {String(index + 1).padStart(2, '0')} / {String(projects.length).padStart(2, '0')}
          </span>
          <button aria-label="Следующий проект" aria-disabled={!ready} onClick={() => turn(1)}>
            <ChevronRight />
          </button>
        </div>
        <h2 aria-live="polite" aria-busy={!ready}>
          {item.title}
        </h2>
        <a
          role="link"
          aria-disabled={!ready}
          tabIndex={ready ? 0 : -1}
          href={ready ? item.url : undefined}
          target="_blank"
          rel="noopener noreferrer"
        >
          Открыть сайт <ArrowUpRight />
        </a>
      </div>
    </dialog>
  )
}

export function Projects({ ref, send }) {
  const target = useRef(null),
    trigger = useRef(null)
  const [view, show] = useState(null)
  const reserve = useRef({ top: 64, bottom: 100 })
  const active = !!view
  useLayoutEffect(() => {
    if (!active) return
    const bar = trigger.current.parentElement.querySelector('.projects-bar')
    const measure = () => {
      reserve.current = {
        top: bar.previousElementSibling.getBoundingClientRect().bottom + 4,
        bottom: bar.parentElement.clientHeight - bar.getBoundingClientRect().top,
      }
      send.current?.('resize')
    }
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    observer.observe(bar.parentElement)
    measure()
    return () => observer.disconnect()
  }, [active, send])
  const command = (a) => send.current?.(a)
  useImperativeHandle(
    ref,
    () => ({
      show,
      open,
      reserve: () => reserve.current,
      place(available, rect) {
        const button = trigger.current,
          hit = target.current
        if (!available && document.activeElement === button)
          document.querySelector('[data-id=trip]')?.focus({ preventScroll: true })
        if (button.hidden === available) button.hidden = !available
        if (hit.hidden === !!rect) hit.hidden = !rect
        if (!rect) return
        hit.style.transform = 'translate(' + rect.x + 'px,' + rect.y + 'px)'
        hit.style.width = rect.w + 'px'
        hit.style.height = rect.h + 'px'
      },
    }),
    [],
  )
  function open() {
    trigger.current.focus({ preventScroll: true })
    command('open')
  }
  return (
    <>
      <button
        hidden
        ref={target}
        className="projects-hit"
        aria-label="Осмотреть щит"
        tabIndex={-1}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onClick={open}
      />
      <button
        hidden
        ref={trigger}
        className="projects-trigger"
        aria-haspopup="dialog"
        onClick={open}
      >
        <GalleryHorizontalEnd />
        Проекты
      </button>
      {view && <Preview view={view} command={command} />}
    </>
  )
}
