// Координаты печати 1000 × 500. Вылет фона нужен для фильтрации у границ ячейки.
export function paper(g, fill) {
  g.fillStyle = fill
  g.fillRect(-20, -10, 1040, 520)
}
export function gradient(g, x, y, u, v, ...colors) {
  const ink = g.createLinearGradient(x, y, u, v)
  colors.forEach((c, i) => ink.addColorStop(i / (colors.length - 1), c))
  return ink
}
export function shape(g, color, d) {
  g.fillStyle = color
  g.fill(new Path2D(d))
}
export function line(g, color, width, d) {
  g.strokeStyle = color
  g.lineWidth = width
  g.stroke(new Path2D(d))
}
export function oval(g, color, x, y, w, h = w) {
  g.fillStyle = color
  g.beginPath()
  g.ellipse(x, y, w, h, 0, 0, 2 * Math.PI)
  g.fill()
}
export function box(g, color, x, y, w, h, r = 0) {
  g.fillStyle = color
  if (!r) return g.fillRect(x, y, w, h)
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill()
}
// Ширина строки фиксирована и при подстановке системного шрифта на телефоне.
export function type(g, text, color, x, y, width, size, spacing = -0.018) {
  g.save()
  g.font = '900 ' + size + 'px Arial, sans-serif'
  g.letterSpacing = size * spacing + 'px'
  const m = g.measureText(text)
  g.translate(x, y)
  g.scale(width / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight), 1)
  g.fillStyle = color
  g.fillText(text, m.actualBoundingBoxLeft, 0)
  g.restore()
}
