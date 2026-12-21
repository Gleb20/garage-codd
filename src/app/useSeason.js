import { useEffect, useRef, useState } from 'react'

const key = 'garage.season'
function preferred(params) {
  if (params.has('winter')) return params.get('winter') === '1'
  if (params.has('qa')) return false
  try {
    return localStorage.getItem(key) === 'newYear'
  } catch {
    return false
  }
}

export function useSeason(ok, params, pauseTour) {
  const bridge = useRef(null)
  const flight = useRef(null)
  const [winter, setWinter] = useState(false)
  const [stage, setStage] = useState(null)
  function stop() {
    flight.current?.abort()
    flight.current = null
    bridge.current?.resume()
    pauseTour.current?.(false)
    setStage(null)
  }

  async function toggle(remember = true) {
    const scene = bridge.current
    if (!scene || flight.current) return
    const controller = new AbortController()
    flight.current = controller
    scene.pause()
    pauseTour.current?.(true)
    const { signal } = controller
    const progress = (value) => {
      signal.throwIfAborted()
      setStage({ value, cancelable: value < 50 })
    }
    try {
      progress(0)
      await scene.change(!winter, signal, progress)
      signal.throwIfAborted()
      setWinter(!winter)
      if (remember) {
        try {
          localStorage.setItem(key, winter ? 'standard' : 'newYear')
        } catch {
          /* Хранилище может быть недоступно в приватном режиме. */
        }
      }
      stop()
    } catch (error) {
      if (signal.aborted) return
      console.warn('Не удалось сменить сезон', error)
      flight.current = null
      setStage({ failed: true, cancelable: true })
    }
  }
  useEffect(() => {
    if (!ok) return
    if (preferred(params)) toggle(false)
    return () => flight.current?.abort()
  }, [ok])
  return { bridge, winter, stage, toggle, stop }
}
