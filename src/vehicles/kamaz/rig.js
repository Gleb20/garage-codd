import { equipmentRig } from '../equipmentRig.js'
export const drives = {
  RearDoors: 'cargo',
  EntryDoor: 'entry',
  StepsOut: 'entry',
  AirDoor: 'air',
  PowerDoor: 'power',
  RescueDoor: 'rescue',
  Lockers: 'locker',
  Service: 'service',
  MastLift: 'mast',
  Beacons: 'lightbar',
}
const access = {
  compressor: 'air',
  generator: 'power',
  fire: 'rescue',
  desk: 'entry',
  bars: 'cargo',
  ropes: 'locker',
  camera: 'mast',
}
const roles = {
  Beam: 'lightbar',
  LightRails: 'lightbar',
  BeaconLeft: 'lightbar',
  BeaconRight: 'lightbar',
  TowHook: 'hook',
  Hitch: 'hitch',
  WorkScreen: 'desk',
  Navigation: 'cabin',
  Windows: 'cabin',
  Cabin: 'cabin',
  Entry: 'entry',
  Steps: 'entry',
  Desk: 'desk',
  DoorL: 'cargo',
  DoorR: 'cargo',
  TowBars: 'bars',
  Air: 'air',
  Compressor: 'compressor',
  Power: 'power',
  Generator: 'generator',
  Rescue: 'rescue',
  Extinguishers: 'fire',
  LockerL: 'locker',
  LockerR: 'locker',
  Recovery: 'ropes',
  Cables: 'locker',
  ServiceA: 'service',
  ServiceB: 'service',
  Fuel: 'service',
  Mast: 'mast',
  MastCamera: 'camera',
}
export function actionFor(obj) {
  if (obj.isSprite) return
  for (let o = obj; o; o = o.parent) if (Object.hasOwn(roles, o.name)) return roles[o.name]
}
export function kamazRig(model, chassis) {
  return equipmentRig(model, chassis, drives, access, {
    x: [0.18, 0.38, 0.55],
    y: 3.079,
    z: -2.548,
    halfDepth: 0.143,
  })
}
