import { Vector3 } from 'three'
export function cue(
  target: [number, number, number],
  azimuth: number,
  elevation: number,
  radius: number,
  width: number,
) {
  return { target: new Vector3(...target), azimuth, elevation, radius, width }
}
export type Views = Record<string, ReturnType<typeof cue> & { local?: boolean }>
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
export function exchangeView(parked: boolean, portrait: boolean) {
  const side = parked ? -1 : 1
  return portrait
    ? cue([0, 1.1, -5], side * 2.93, 0.288, 19.5, 9.2)
    : cue([0, 1.1, 0], (side * Math.PI) / 2, parked ? 0.22 : 0.17, 15, 25.6)
}
