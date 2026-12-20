import { loop, boardSites, relativeZ } from '../world/ring.ts'

export const projects = [
  { title: 'Электросудно', url: 'https://electrosudno.ru/' },
  { title: 'Московский транспорт детям', url: 'https://i.transport.mos.ru/kids' },
  { title: 'Urban Transport Data', url: 'https://urbantransportdata.ru/' },
  { title: 'Сайт ЦОДД', url: 'https://gucodd.mos.ru/' },
  { title: 'Аудиоэкскурсии', url: 'https://i.transport.mos.ru/river' },
  { title: 'Онлайн-БКЛ', url: 'https://i.transport.mos.ru/bkl' },
  { title: 'Зелёное кольцо', url: 'https://gucodd.mos.ru/green-ring' },
  { title: 'Звёзды в метро', url: 'https://i.transport.mos.ru/metro_stars' },
] as const

type Site = (typeof boardSites)[number]

// Один и тот же сдвиг для скрытых граней, дальней плоскости и адреса в диалоге.
export function projectIndex(site: Site, index: number) {
  return (index + site.projectOffset) % projects.length
}

export function approachingBoard(s: number) {
  let nearest: Site | undefined
  let distance = 92
  for (const site of boardSites) {
    const ahead = relativeZ(site.s, s)
    if (ahead >= 6 && ahead <= distance) {
      nearest = site
      distance = ahead
    }
  }
  return nearest
}

export const count = 40
export const pitch = boardSites[0].width / count
export const turn = (Math.PI * 2) / 3
const width = pitch - 0.0025
export const apothem = width / Math.sqrt(12)
// Обход от левого края лицевой грани. На трёх вершинах снята фаска.
export const crossSection = [0, 1, 2].flatMap((k) =>
  [-1, 1].map((side) => {
    const x = side * (width / 2 - 0.001)
    const c = Math.cos(k * turn),
      s = Math.sin(k * turn)
    return [x * c + apothem * s, apothem * c - x * s]
  }),
)

export type Direction = 1 | -1
const delay = 0.014,
  swing = 0.84
export const duration = swing + delay * (count - 1)
export function rotation(i: number, t: number, d: Direction) {
  const lag = (d === 1 ? i : count - 1 - i) * delay
  const u = Math.min(1, Math.max(0, (t - lag) / swing))
  return d * turn * (u * u * (3 - 2 * u))
}

// Вызывать только внутри одного шага дорожного пути, до передачи другой среде.
export function lapCount(from: number, to: number) {
  return Math.floor(to / loop) - Math.floor(from / loop)
}

export function mechanism() {
  let front = 0,
    time = 0,
    direction: Direction = 1,
    moving = false
  const faces = [0, 1, projects.length - 1]
  function start(d: Direction) {
    if (moving) return false
    moving = true
    direction = d
    time = 0
    return true
  }
  function step(dt: number, instant = false) {
    if (!moving) return
    time += dt
    if (!instant && time < duration) return
    front = (front + direction + 3) % 3
    faces[(front + direction + 3) % 3] =
      (faces[front] + direction + projects.length) % projects.length
    moving = false
  }
  return {
    faces,
    start,
    step,
    get front() {
      return front
    },
    get index() {
      return faces[front]
    },
    get moving() {
      return moving
    },
    angle(i: number) {
      return front * turn + (moving ? rotation(i, time, direction) : 0)
    },
    advanceLaps(n: number) {
      // При перемотке пропущенные обороты не блокируют ближайший осмотр.
      for (let i = 0; i < n; i++) {
        step(0, true)
        start(1)
      }
    },
  }
}
