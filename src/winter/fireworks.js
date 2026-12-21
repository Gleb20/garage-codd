import * as T from 'three'
import { relativeZ } from '../world/ring.ts'
import { random } from '../world/surfaces.js'

// Баллистический след каждого огонька задаёт время в шейдере.
// Между залпами вызова отрисовки нет. Камера свободна обогнать салют.
export function fireworks({ scene, sim, camera, ctrl }) {
  const vel = [],
    tails = []
  const rnd = random(2405)
  for (let i = 0; i < 142; i++) {
    const u = rnd() * 2 - 1,
      a = i * 2.399963,
      r = Math.sqrt(1 - u * u)
    const v = 13 + rnd() * 14
    for (let j = 0; j < 6; j++) {
      vel.push(Math.cos(a) * r * v, u * v, Math.sin(a) * r * v)
      tails.push(j / 6)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vel, 3))
  geo.setAttribute('tail', new T.Float32BufferAttribute(tails, 1))
  const uniforms = { time: { value: 0 }, pixel: { value: 1 }, tint: { value: new T.Color() } }
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute float tail;
      uniform float time,pixel;
      varying float flash;
      void main(){
        float t=max(time-tail*.21,0.);
        vec3 p=position*(1.-exp(-t*1.7))*.83;
        p.y-=3.9*t*t;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        flash=smoothstep(.0,.11,t)*(1.-smoothstep(.72,1.96,t+position.x*.009))*(1.-tail);
        gl_PointSize=clamp(pixel*(.29-.17*tail)/max(-mv.z,1.),1.,9.);
      }`,
    fragmentShader: `
      uniform vec3 tint;
      varying float flash;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float halo=max(1.-dot(p,p),0.);
        gl_FragColor=vec4((tint+.3*halo)*halo,flash);
        #include <colorspace_fragment>
      }`,
  })
  const stars = new T.Points(geo, mat)
  stars.visible = false
  stars.frustumCulled = false
  stars.name = 'Салют'
  stars.onBeforeRender = (renderer) => (uniforms.pixel.value = renderer.domElement.height)
  scene.add(stars)
  const dir = new T.Vector3()
  let x = 0,
    s = 0,
    clock = -1.9
  return {
    frame(dt, night) {
      if (ctrl.reducedMotion || night < 0.78) {
        stars.visible = false
        clock = -1.9
        return
      }
      const { x: ox, s: os } = sim.origin ?? sim.road
      clock += Math.min(0.1, dt)
      if (clock >= 2.4) clock = -(7 + rnd() * 10)
      if (clock >= 0 && !stars.visible) {
        camera.getWorldDirection(dir)
        const azimuth = Math.atan2(dir.x, -dir.z) + rnd() * 0.45 - 0.225
        x = ox + 104 * Math.sin(azimuth)
        s = os + 104 * Math.cos(azimuth)
        uniforms.tint.value.set(rnd() < 0.64 ? '#ffbf57' : '#66d6ff')
      }
      stars.visible = clock >= 0
      uniforms.time.value = clock
      stars.position.set(x - ox, 32, relativeZ(os, s))
    },
    dispose() {
      stars.removeFromParent()
      geo.dispose()
      mat.dispose()
    },
  }
}
