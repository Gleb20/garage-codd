import type { Request, Mode } from '../simulation/traffic.ts'
import type { EquipmentState } from '../vehicles/types.ts'
import { useState, useEffect, useRef } from 'react'
import { primary, type VehicleId } from '../vehicles/registry.ts'
import { tourCues as cues } from '../vehicles/poer/tour.ts'
export function useGarage() {
  const [active, toggle] = useState<EquipmentState>({})
  const [hover, setHover] = useState<string | null>(null)
  const [request, dispatch] = useState<Request>({ name: 'drive', park: false, id: primary.id })
  const [current, show] = useState<VehicleId>(primary.id)
  const [mode, setMode] = useState<Mode>('drive')
  const [available, setAvailable] = useState<Partial<Record<VehicleId, boolean>>>({
    [primary.id]: true,
  })
  const retryRef = useRef<((id: VehicleId) => void) | null>(null)
  const loaded = (id: VehicleId, value: boolean | undefined) =>
    setAvailable((old) => ({ ...old, [id]: value }))
  const notify = (type: Mode, id: VehicleId) => {
    setMode(type)
    show(id)
  }
  const park = request.park
  const switching = request.id !== current || mode === 'swap'
  const focus = ({ name, ...more }: Pick<Request, 'name' | 'reset'>) =>
    dispatch((old) => ({ id: old.id, park: true, name, ...more }))
  const drive = (parking: boolean) => {
    play(false)
    toggle({})
    closeup(false)
    dispatch({ id: request.id, park: parking, name: parking ? 'home' : 'drive' })
  }
  const change = (id: VehicleId) => {
    if (!switching && available[id] === false) {
      retryRef.current?.(id)
      return
    }
    if (!available[id] || id === current || switching) return
    play(false)
    closeup(false)
    toggle({})
    setHover(null)
    dispatch({ id, park, name: park ? 'home' : 'drive' })
  }
  const [ok, ready] = useState(false)
  const [full, setFull] = useState(false)
  const [detail, closeup] = useState(false)
  const [tour, play] = useState(false)
  const [startWait, setWait] = useState(0)
  useEffect(() => {
    if (!tour || mode !== 'park') return
    const ids = cues.map(([ms, name, on]) =>
      setTimeout(
        () => {
          focus({ name, reset: ms === 0 })
          toggle(on)
          closeup(name === 'tools')
          if (ms === 25000) play(false)
        },
        ms + (ms ? startWait : 0),
      ),
    )
    return () => ids.forEach(clearTimeout)
  }, [tour, startWait, mode])
  const handle = (id: string) => {
    setHover(null)
    if (!ok || switching) return
    if (id === 'home' || id === 'reset') {
      play(false)
      closeup(false)
      if (id === 'reset') toggle({})
      dispatch({ ...request, name: park ? 'home' : 'drive', reset: id === 'reset' })
      return
    }
    if (current !== primary.id) return
    if (id === 'tour') {
      setWait(active.cargo ? 3100 : active.display ? 800 : 0)
      if (!tour) {
        toggle({})
        focus({ name: 'home' })
      }
      play(!tour)
      return
    }
    play(false)
    if (id === 'winch' || id === 'cabin') {
      closeup(false)
      focus({ name: request.name === id ? 'home' : id })
      return
    }
    if (id === 'tools') {
      focus({ name: detail ? 'cargo' : 'tools' })
      closeup(!detail)
      return
    }
    const on = !active[id]
    toggle({ ...active, [id]: on })
    closeup(false)
    let name = id
    if (!on && id === 'beacon') name = 'home'
    if (!on && id === 'cargo') name = active.display ? 'all' : 'rear'
    if (!on && id === 'display') name = active.cargo ? 'cargo' : 'rear'
    if (on && ((id === 'cargo' && active.display) || (id === 'display' && active.cargo)))
      name = 'all'
    focus({ name })
  }
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement)
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        play(false)
        dispatch((r) => ({ ...r, name: r.park ? 'home' : 'drive' }))
        closeup(false)
      }
    }
    document.addEventListener('fullscreenchange', update)
    window.addEventListener('keydown', keys)
    return () => {
      document.removeEventListener('fullscreenchange', update)
      window.removeEventListener('keydown', keys)
    }
  }, [])

  return {
    current,
    request,
    dispatch,
    active,
    hover,
    setHover,
    available,
    retryRef,
    change,
    drive,
    switching,
    pickup: current === primary.id,
    tour,
    ok,
    handle,
    full,
    mode,
    park,
    detail,
    play,
    loaded,
    notify,
    ready,
  }
}
