import { Vector3 } from 'three'
import { laneWidth, relativeZ, sectors } from '../world/ring.ts'

const station = sectors.map((sector) => sector.station).find(Boolean)!
const bridge = sectors.map((sector) => sector.bridge).find(Boolean)!
const sign = sectors.map((sector) => sector.prismatron).find(Boolean)!

// Резервы схемы кольца в координатах камеры. Не зависят от того,
// какая временная стоянка сейчас видна. Маршруты здесь не включаются.
export function cameraAnchors(road: { s: number; x: number }) {
  const local = ({ s, x, y = 0 }: { s: number; x: number; y?: number }) =>
    new Vector3(x - road.x, y, relativeZ(road.s, s))
  const deck = local({ s: bridge.s, x: -laneWidth, y: bridge.y })
  return {
    station: local(station),
    flight: local(station.flight),
    cycle: local(station.cycle),
    deck,
    water: deck.clone().setY(bridge.waterY),
    prismatron: local(sign),
  }
}
