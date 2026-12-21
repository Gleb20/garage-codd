import { selectEquipment } from '../vehicles/equipment.ts'
import type { Request, Mode } from '../simulation/traffic.ts'
import type { EquipmentState } from '../vehicles/types.ts'
import { useState, useEffect, useEffectEvent, useRef } from 'react'
import { vehicleById, type VehicleId } from '../vehicles/registry.ts'

type Intent = Request & { point?: string }

export function useGarage(initialId: VehicleId, params: URLSearchParams) {
  const [panel, setPanel] = useState<'catalog' | 'options' | 'equipment' | null>(null)
  const [active, toggle] = useState<EquipmentState>({})
  const [hover, setHover] = useState<string | null>(null)
  const [request, dispatch] = useState<Intent>({ name: 'drive', park: false, id: initialId })
  const origin = useRef<HTMLButtonElement | null>(null)
  const [current, show] = useState<VehicleId>(initialId)
  const [mode, setMode] = useState<Mode>('drive')
  const [pending, setPending] = useState<VehicleId | null>(null)
  const [failure, setFailure] = useState<VehicleId | null>(null)
  const [failed, setFailed] = useState<Partial<Record<VehicleId, boolean>>>({})
  const selectRef = useRef<((id?: VehicleId) => void) | null>(null)
  const [ok, ready] = useState(false)
  const [rain, setRain] = useState(() => params.get('rain') === '1')
  const [night, setNight] = useState(() => params.get('night') === '1')
  const [full, setFull] = useState(false)
  const [tour, play] = useState(false)
  const pauseTour = useRef<((paused: boolean) => void) | null>(null)
  const [startWait, setWait] = useState(0)
  const model = vehicleById[current]
  const park = request.park
  const switching = request.id !== current || mode === 'swap'
  const inspecting = mode === 'park' && park && !switching && !pending && !tour
  useEffect(() => {
    if (!request.point) origin.current = null
  }, [request.point])
  const notify = (type: Mode, id: VehicleId) => {
    setMode(type)
    show(id)
  }
  const cancel = () => {
    setFailure(null)
    selectRef.current?.()
    setPending(null)
  }
  const focus = ({ name, ...more }: Pick<Intent, 'name' | 'reset' | 'point'>) =>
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
    setFailure(null)
    setPending(id)
    selectRef.current?.(id)
  }
  // The scene calls this only after mounting the winning request. Until then
  // both the camera and equipment keep following the current model.
  const selected = (id: VehicleId, success: boolean) => {
    setPending(null)
    if (!success) {
      setFailure(id)
      setFailed((old) => ({ ...old, [id]: true }))
      return
    }
    setPanel(null)
    play(false)
    toggle({})
    setHover(null)
    dispatch(({ park }) => ({ id, park, name: park ? 'home' : 'drive' }))
  }
  useEffect(() => {
    if (!tour || mode !== 'park' || !model.tour) return
    const { cues } = model.tour
    let started = performance.now()
    let index = 0
    let timeout: ReturnType<typeof setTimeout>
    let paused: number | undefined
    function schedule() {
      const [ms, name, on] = cues[index]
      timeout = setTimeout(
        () => {
          focus({ name, reset: ms === 0 })
          toggle(on)
          if (++index === cues.length) play(false)
          else schedule()
        },
        started + ms + (ms ? startWait : 0) - performance.now(),
      )
    }
    pauseTour.current = (pause) => {
      if (pause && paused === undefined) {
        paused = performance.now()
        clearTimeout(timeout)
      } else if (!pause && paused !== undefined) {
        started += performance.now() - paused
        paused = undefined
        if (index < cues.length) schedule()
      }
    }
    schedule()
    return () => {
      clearTimeout(timeout)
      pauseTour.current = null
    }
  }, [tour, startWait, mode, model])
  function closeInspection() {
    cancel()
    play(false)
    setHover(null)
    dispatch({ id: request.id, park, name: park ? 'home' : 'drive' })
    if (!request.point || switching) return
    // После вращения или входа в салон исходная кнопка может быть недоступна.
    const button = origin.current
    const target =
      button?.isConnected && !button.hidden
        ? button
        : document.querySelector<HTMLButtonElement>('[data-id=equipment]')
    target?.focus({ preventScroll: true })
    origin.current = null
  }
  const escape = useEffectEvent(() => {
    if (!ok) return
    if (pending || failure) cancel()
    else closeInspection()
  })
  const handle = (id: string, button?: HTMLButtonElement) => {
    setHover(null)
    if (!ok || switching) return
    cancel()
    if (id === 'home' || id === 'reset') {
      play(false)
      if (id === 'reset') toggle({})
      dispatch({ id: request.id, park, name: park ? 'home' : 'drive', reset: id === 'reset' })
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
    const selection = selectEquipment(model, id, { name: request.name, active })
    if (!selection) return
    play(false)
    toggle(selection.active)
    const point = id === model.detail?.action ? model.detail.parent : id
    if (button || point !== request.point) origin.current = button ?? null
    const back = !model.points[point].action && selection.name === 'home'
    focus({ name: selection.name, point: back ? undefined : point })
  }
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement)
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) escape()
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
    panel,
    setPanel,
    inspecting,
    closeInspection,
    night,
    rain,
    toggleRain: () => setRain((on) => !on),
    toggleNight: () => setNight((on) => !on),
    model,
    request,
    active,
    hover,
    setHover,
    pending,
    failed,
    failure,
    selectRef,
    pauseTour,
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
      dispatch({ id: request.id, park, name: request.name === 'rear' ? 'home' : 'rear' })
    },
  }
}
