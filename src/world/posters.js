import { CanvasTexture, SRGBColorSpace } from 'three'
import { projects } from '../simulation/prism.ts'
import { electric, river } from './posters/waterfront.js'
import { kids, stars } from './posters/characters.js'
import { urban, metro } from './posters/city.js'
import { codd, cycle } from './posters/road.js'

export const cell = 832
export const inset = 10

// Название связывает рисунок и адрес даже при перестановке проектов.
const paint = {
  Электросудно: electric,
  'Московский транспорт детям': kids,
  'Urban Transport Data': urban,
  'Сайт ЦОДД': codd,
  Аудиоэкскурсии: river,
  'Онлайн-БКЛ': metro,
  'Зелёное кольцо': cycle,
  'Звёзды в метро': stars,
}

export function posterAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = cell * 2
  const g = canvas.getContext('2d', { alpha: false })
  const scale = (cell - 2 * inset) / 1000
  projects.forEach(({ title }, i) => {
    g.save()
    g.translate((i % 2) * cell, (Math.floor(i / 2) * cell) / 2)
    g.beginPath()
    g.rect(0, 0, cell, cell / 2)
    g.clip()
    g.translate(inset, inset / 2)
    g.scale(scale, scale)
    paint[title](g, title)
    g.restore()
  })
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}
