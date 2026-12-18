import type { Request, Mode } from '../simulation/traffic.ts'
import type { EquipmentState } from '../vehicles/types.ts'
import { useState, useEffect, useRef } from 'react'
import { primary, vehicleById, type VehicleId } from '../vehicles/registry.ts'

export function useGarage() {
  const [active, toggle] = useState<EquipmentState>({})
  const [hover, setHover] = useState<string | null>(null)
  const [request, dispatch] = useState<Request>({ name: 'drive', park: false, id: primary.id })
  const [current, show] = useState<VehicleId>(primary.id)
  const [mode, setMode] = useState<Mode>('drive')
  const [pending, setPending] = useState<VehicleId | null>(null)
  const [failed, setFailed] = useState<Partial<Record<VehicleId, boolean>>>({})
  const selectRef = useRef<((id?: VehicleId) => void) | null>(null)
  const [ok, ready] = useState(false)
  const [night, setNight] = useState(false)
  const [full, setFull] = useState(false)
  const [tour, play] = useState(false)
  const [startWait, setWait] = useState(0)
  const model = vehicleById[current]
  const park = request.park
  const switching = request.id !== current || mode === 'swap'
  const notify = (type: Mode, id: VehicleId) => {
    setMode(type)
    show(id)
  }
  const cancel = () => {
    selectRef.current?.()
    setPending(null)
  }
  const focus = ({ name, ...more }: Pick<Request, 'name' | 'reset'>) =>
    dispatch((old) => ({ id: old.id, park: true, name, ...more }))
  const drive = (parking: boolean) => {
    cancel()
    play(false)
    toggle({})
    dispatch({ id: request.id, park: parking, name: parking ? 'home' : 'drive' })
  }
  const change = (id: VehicleId) => {
    if (!ok || switching || pending === id) return
    if (current === id) return cancel()
    setFailed((old) => ({ ...old, [id]: false }))
    setPending(id)
    selectRef.current?.(id)
  }
  // The scene calls this only after mounting the winning request. Until then
  // both the camera and equipment keep following the current model.
  const selected = (id: VehicleId, success: boolean) => {
    setPending(null)
    if (!success) {
      setFailed((old) => ({ ...old, [id]: true }))
      return
    }
    play(false)
    toggle({})
    setHover(null)
    dispatch(({ park }) => ({ id, park, name: park ? 'home' : 'drive' }))
  }
  useEffect(() => {
    if (!tour || mode !== 'park' || !model.tour) return
    const { cues } = model.tour
    const ids = cues.map(([ms, name, on], index) =>
      setTimeout(
        () => {
          focus({ name, reset: ms === 0 })
          toggle(on)
          if (index === cues.length - 1) play(false)
        },
        ms + (ms ? startWait : 0),
      ),
    )
    return () => ids.forEach(clearTimeout)
  }, [tour, startWait, mode, model])
  const handle = (id: string) => {
    setHover(null)
    if (!ok || switching) return
    cancel()
    if (id === 'home' || id === 'reset') {
      play(false)
      if (id === 'reset') toggle({})
      dispatch({ ...request, name: park ? 'home' : 'drive', reset: id === 'reset' })
      return
    }
    if (id === 'tour' && model.tour) {
      setWait(model.tour.wait?.(active) ?? 0)
      if (!tour) {
        toggle({})
        focus({ name: 'home' })
      }
      play(!tour)
      return
    }
    if (id !== model.detail?.action && !model.actions.some(([key]) => key === id)) return
    play(false)
    const selection = model.select?.(id, { name: request.name, active }) ?? {
      name: id,
      active: { ...active, [id]: !active[id] },
    }
    toggle(selection.active)
    focus({ name: selection.name })
  }
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement)
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancel()
        play(false)
        dispatch((r) => ({ ...r, name: r.park ? 'home' : 'drive' }))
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
    night,
    toggleNight: () => setNight((on) => !on),
    model,
    request,
    active,
    hover,
    setHover,
    pending,
    failed,
    selectRef,
    change,
    drive,
    switching,
    tour,
    ok,
    handle,
    full,
    mode,
    park,
    play,
    selected,
    notify,
    ready,
    rear() {
      cancel()
      dispatch({ ...request, name: request.name === 'rear' ? 'home' : 'rear' })
    },
  }
}
