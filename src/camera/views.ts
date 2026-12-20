import { MathUtils, Vector3 } from 'three'
export function cue(
  target: [number, number, number],
  azimuth: number,
  elevation: number,
  radius: number,
  width: number,
  height = 0,
) {
  return { target: new Vector3(...target), azimuth, elevation, radius, width, height }
}
export type Views = Record<
  string,
  ReturnType<typeof cue> & { local?: boolean; door?: number; metric?: boolean }
>
// Тот же предел для прибытия в drive и дальнейшего сопровождения на МКАД.
export const maxDriveRadius = 43
export const exterior = {
  drive: cue([0, 0.94, 0], 2.61, 0.062, 9.12, 6.45),
  approach: cue([0, 0.98, 0], 2.96, 0.14, 9.75, 7.1),
  merge: cue([0, 1.24, -1.02], -0.07, 0.165, 13.4, 8.35),
  depart: cue([0, 1.26, -1.19], -0.14, 0.21, 13.8, 8.35),
  return: cue([0, 0.94, 0.06], 2.61, 0.062, 9.12, 6.45),
  home: cue([0, 0.97, 0.05], -2.25, 0.211, 8.85, 6.05),
  rear: cue([0, 1.13, 0.77], 0.66, 0.25, 10, 6.0),
  profile: cue([0, 1, 0.2], -Math.PI / 2, 0.055, 10.4, 6.8),
}

// В середине обмена центры разнесены на 15,5 м. На широком экране
// показываем пару в профиль, на узком разводим машины по глубине.
function exchangeView(parked: boolean, portrait: boolean, scale: number) {
  const side = parked ? -1 : 1
  if (scale > 2)
    return portrait
      ? cue([0, 1.56, -4], side * 2.965, 0.267, 27, 11)
      : cue([0, 1.63, 0], (side * Math.PI) / 2, parked ? 0.22 : 0.17, 21, 34.4)
  return portrait
    ? cue([0, 1.1, -5], side * 2.93, 0.288, 19.5, 9.2)
    : cue([0, 1.1, 0], (side * Math.PI) / 2, parked ? 0.22 : 0.17, 15, 26.4)
}

type Viewport = { width: number; height: number }
type Opening = { top: number; bottom: number }

// Размеры кадра в метрах на плоскости цели. При запросе с дороги карточка
// появится только после остановки, пока резервируем место под неё.
export function frameView(
  name: string,
  cameras: Views,
  { width, height }: Viewport,
  scale: number,
  raise: number,
  opening?: Opening,
) {
  if (name === 'nose') {
    // Короткий план над передней кромкой. Края дороги и горизонт за кадром.
    const moto = scale < 1 && raise < -0.22
    const front = moto ? -0.62 : (scale <= 1 ? -2.04 : -2.35) * scale
    const span = moto ? 0.145 : 0.27
    const fov = MathUtils.radToDeg(2 * Math.atan(span * Math.min(1, height / width)))
    return {
      target: new Vector3(scale > 2 ? -0.32 : 0, moto ? 1.05 : 1.06 + raise, front),
      // Для длинного MAN обходим со стороны разделителя, вдали от крон у обочины.
      azimuth: scale > 2 ? Math.PI : 2.98,
      elevation: 0.83,
      radius: moto ? 2 : 2.75 * Math.sqrt(scale),
      offset: 0,
      fov,
    }
  }
  const portrait = width < height
  const narrow = width < 701 && portrait
  const pair = name === 'exchange' || name === 'overtake'
  const inside = name === 'cabin' || cameras[name]?.door !== undefined
  const view: Views[string] = pair
    ? exchangeView(name === 'exchange', portrait, scale)
    : cameras[name] || cameras.home
  const target = view.target.clone()
  if (!view.local) target.y += raise
  let fov = narrow ? 54 : 35.8
  if (pair) fov = portrait ? 54 : 46
  if (inside) fov = narrow ? (view.door !== undefined ? 105 : 92) : 72
  const span = 2 * Math.tan(MathUtils.degToRad(fov / 2))
  const top = opening?.top ?? height * 0.13
  const bottom = opening?.bottom ?? height * (narrow ? 0.7 : 0.76)
  const detail = inside || view.height > 0
  const offset = detail ? 0.5 - (top + bottom) / (2 * height) : narrow ? 0.055 : 0.051
  const available = Math.max(0.25, (bottom - top - 24) / height)
  const radius = inside
    ? view.radius
    : (pair || view.metric ? 1 : scale) *
      Math.max(
        pair ? view.radius : (view.radius * 35.8) / fov,
        (view.width * height) / (span * width),
        view.height / (span * available),
      )
  return {
    target,
    azimuth: view.azimuth,
    elevation: view.elevation,
    radius: name === 'drive' ? Math.min(maxDriveRadius, radius) : radius,
    offset,
    fov,
  }
}
