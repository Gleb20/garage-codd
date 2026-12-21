import { landscape } from './landscape.js'
import { patrol } from './patrol.js'
import { crews } from './coat.js'
import { curtains } from './curtains.js'
import { screens } from './screens.js'
import { garlands } from './garlands.js'
import { snow } from './snow.js'

// Сезон владеет только своими объектами. Главная сцена, камера и симуляция
// переживают переключение целиком, в том числе в середине осмотра.
export function newYear(context) {
  const parts = []
  function dispose() {
    while (parts.length) parts.pop().dispose()
  }
  try {
    parts.push(landscape(context))
    parts.push(snow(context))
    parts.push(patrol(context))
    parts.push(crews(context))
    parts.push(garlands(context))
    parts.push(curtains(context))
    parts.push(screens(context))
  } catch (error) {
    dispose()
    throw error
  }
  return {
    restore: () => newYear(context),
    frame(dt) {
      let animate = false
      for (const part of parts) if (part.frame(dt)) animate = true
      return animate
    },
    dispose,
  }
}
