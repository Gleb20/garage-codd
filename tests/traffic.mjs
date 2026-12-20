import { traffic } from '../src/simulation/traffic.ts'
import { Group } from 'three'
import assert from 'node:assert/strict'
// Integrate the same Three.js clip sampler as the viewer (see verify.mjs).
export function testDrive(rig, scene) {
  let frames = 0
  for (const dt of [1 / 24, 1 / 60, 0.083]) {
    const cars = { poer: { ...rig, group: scene, length: 5.31, height: 2.12, root: new Group() } }
    for (const id of ['kamaz', 'moskvich']) {
      const root = new Group()
      root.visible = false
      cars[id] = {
        root,
        group: new Group(),
        roll(d) {
          assert(Number.isFinite(d))
        },
        length: 6,
        height: 2,
      }
    }
    const statuses = []
    const sim = traffic(cars, 'poer', { focus() {}, vehicle() {}, exchange() {} }, (s, id) =>
      statuses.push([s, id]),
    )
    let req = { id: 'poer', park: false, name: 'drive' },
      active = {}
    function tick(seconds) {
      for (let i = 0; i < Math.ceil(seconds / dt); i++) {
        const s0 = sim.road.s
        sim.frame(dt, req, active)
        frames++
        assert(sim.road.s >= s0 - 1e-8)
        if (sim.road.mode !== 'park' || sim.mode === 'swap') assert(rig.closed())
        if (sim.mode === 'swap') {
          const visible = Object.values(cars).filter((c) => c.root.visible)
          assert(visible.length === 2)
          assert(Math.abs(visible[0].root.position.z - visible[1].root.position.z) >= 15.49)
        }
      }
    }
    const ask = (park, id, name, on = {}) => {
      req = { id, park, name }
      active = on
    }
    tick(61)
    assert(sim.road.s > 1296)
    ask(true, 'poer', 'cargo', { cargo: true })
    tick(1.7)
    ask(true, 'poer', 'all', { cargo: true, display: true, beacon: true })
    tick(sim.road.remaining + 6)
    assert.equal(sim.mode, 'park')
    assert.equal(rig.clips.Tray.t, rig.clips.Tray.d)
    ask(false, 'poer', 'drive')
    tick(0.8)
    assert.equal(sim.mode, 'closing')
    ask(true, 'poer', 'cargo', { cargo: true })
    tick(2)
    assert.equal(sim.mode, 'park')
    ask(true, 'moskvich', 'home')
    tick(8)
    assert.equal(sim.current, 'moskvich')
    ask(false, 'moskvich', 'drive')
    tick(0.5)
    tick(sim.road.ramp + 1)
    assert.equal(sim.mode, 'leave')
    assert(sim.road.x < 0 && sim.road.x > -3.75)
    tick(sim.road.remaining + 0.1)
    assert.equal(sim.mode, 'drive')
    for (const id of ['kamaz', 'poer', 'moskvich', 'poer']) {
      ask(false, id, 'drive')
      tick(4)
      assert.equal(sim.current, id)
      assert.equal(sim.mode, 'drive')
      assert(cars[id].root.visible)
    }
    ask(true, 'poer', 'display', { display: true })
    tick(0.58)
    ask(false, 'poer', 'drive')
    tick(sim.road.remaining + 0.5)
    assert.equal(sim.mode, 'leave')
    tick(sim.road.remaining - 0.6)
    assert.equal(sim.mode, 'leave')
    assert(sim.road.remaining < 1)
    tick(2)
    assert.equal(sim.mode, 'drive')
    assert.equal(sim.road.x, -3.75)
    assert(rig.closed())
  }
  console.log(
    'Checked',
    frames,
    'frames across road wrap, interruptions, stop, restart and vehicle handovers',
  )
}
