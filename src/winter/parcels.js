import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Тиснение обёртки. У креплений, проводов и лент неизменный белый
// отсчёт в углу. При отдалении узор гаснет по уровням детализации.
function paper() {
  const size = 64,
    pixels = new Uint8Array(size * size * 4).fill(255)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = x - 31.5,
        dy = y - 31.5
      const radius = Math.hypot(dx, dy)
      const a = Math.atan2(dx, dy)
      const f = (Math.abs((((a * 3) / Math.PI + 3.5) % 1) - 0.5) * Math.PI) / 3
      const u = radius * Math.cos(f),
        v = radius * Math.sin(f)
      if (radius > 23 || (v > 1.3 && (Math.abs(u - 11 - v) > 1.4 || v > 6))) continue
      const i = 4 * (y * size + x)
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 148
    }
  const map = new T.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.needsUpdate = true
  return map
}

// Только неподвижные точки крепления. Штанги на штатных рейлингах
// кабины занимают зазор между маячком и разворотом щита.
export function parcels(model = 'poer') {
  const pieces = []
  const points = []
  const rail = '#203138',
    ribbon = '#ffc94c'
  function add(shape, x, y, z, color, pattern) {
    const geometry = shape.index ? shape.toNonIndexed() : shape
    const { uv, position, normal } = geometry.attributes
    for (let i = 0; i < uv.count; i++) {
      if (!pattern) uv.setXY(i, 0, 0)
      else {
        const u = Math.abs(normal.getX(i)) > 0.5 ? position.getZ(i) : position.getX(i)
        const v = Math.abs(normal.getY(i)) > 0.5 ? position.getZ(i) : position.getY(i)
        uv.setXY(i, u * 12 + 0.5, v * 12 + 0.5)
      }
    }
    geometry.translate(x, y, z)
    const rgb = new T.Color(color)
    const values = new Float32Array(geometry.attributes.position.count * 3)
    for (let i = 0; i < values.length; i += 3) rgb.toArray(values, i)
    geometry.setAttribute('color', new T.BufferAttribute(values, 3))
    pieces.push(geometry)
  }
  function box(x, y, z, w, h, d, c) {
    add(new T.BoxGeometry(w, h, d), x, y, z, c)
  }
  function string(steps, at) {
    const path = []
    for (let i = 0; i <= steps; i++) {
      const p = at(i / steps)
      path.push(new T.Vector3(...p))
      points.push(...p)
    }
    const wire = new T.TubeGeometry(new T.CatmullRomCurve3(path), steps, 0.005, 4)
    add(wire, 0, 0, 0, rail)
  }
  if (model === 'moskvich') {
    // Малые плоские коробки между оптическими осями. Верх вместе с
    // лентой ниже нижней кромки корпуса камер на балке (1,658 м).
    for (const z of [0.92, 1.12]) {
      box(0, 1.615, z, 0.99, 0.012, 0.026, rail)
      const pad = z < 1 ? 0.004 : 0.014
      for (const sign of [-1, 1]) box(sign * 0.484, 1.609 - pad / 2, z, 0.031, pad, 0.035, rail)
    }
    for (const sign of [-1, 1]) {
      const x = sign * 0.23
      const color = sign === 1 ? '#d51445' : '#007990'
      box(x, 1.63, 1.02, 0.246, 0.018, 0.249, color)
      box(x, 1.64, 1.02, 0.252, 0.007, 0.255, color)
      box(x, 1.634, 1.02, 0.032, 0.026, 0.26, ribbon)
      box(x, 1.635, 1.02, 0.254, 0.026, 0.033, ribbon)
      for (const d of [-1, 1])
        add(
          new T.TorusGeometry(1, 0.17, 4, 10).scale(0.025, 0.005, 0.021).rotateY(d * 0.26),
          x + d * 0.024,
          1.65,
          1.02,
          ribbon,
        )
      string(8, (t) => [sign * 0.493, 1.609 - 0.025 * t, 0.82 + 0.39 * t])
      string(6, (t) => [sign * 0.493, 1.592 + 0.018 * t, 0.1 + 0.26 * t])
    }
    string(16, (t) => [(t - 0.5) * 0.96, 1.615, 1.137])
  } else {
    for (const z of [0.605, 0.788]) {
      for (const side of [-1, 1]) box(0.498 * side, 1.816, z, 0.062, 0.025, 0.066, rail)
      box(0, 1.836, z, 1.084, 0.022, 0.046, rail)
    }
    function gift(x, w, h, d, c, tape) {
      const base = 1.847,
        z = 0.697,
        top = base + h
      add(new T.BoxGeometry(w, h * 0.96, d), x, base + h * 0.48, z, c, true)
      box(x, top - 0.026, z, w + 0.013, 0.052, d + 0.013, c)
      box(x, base + h * 0.5, z, w * 0.14, h + 0.004, d + 0.018, tape)
      box(x, base + h * 0.5, z, w + 0.018, h + 0.006, d * 0.18, tape)
      for (const s of [-1, 1]) {
        const bow = new T.TorusGeometry(1, 0.145, 5, 12)
        bow
          .scale(0.14 * w, 0.038, 0.144)
          .rotateZ(0.38 * s)
          .rotateY(0.31)
        add(bow, x + s * w * 0.138, top + 0.044, z - s * w * 0.045, tape)
      }
      box(x, top + 0.025, z, 0.054, 0.041, 0.046, tape)
    }
    gift(-0.203, 0.492, 0.326, 0.298, '#e00e37', ribbon)
    gift(0.266, 0.359, 0.245, 0.288, '#ffb836', '#b51331')

    for (const s of [-1, 1]) {
      string(16, (t) => [
        s * 0.612,
        1.86 - 0.022 * Math.sin(t * Math.PI * 2) ** 2,
        1.08 + 1.285 * t,
      ])
      for (const z of [1.08, 1.72, 2.365]) box(s * 0.599, 1.86, z, 0.031, 0.018, 0.023, rail)
    }
    string(12, (t) => [(t - 0.5) * 0.995, 1.867, 2.462])
    for (const x of [-0.49, 0, 0.49]) box(x, 1.867, 2.448, 0.02, 0.012, 0.03, rail)
    string(10, (t) => {
      const x = (t - 0.5) * 0.88
      return [x, 1.1, -2.378 + 0.214 * x * x]
    })
    for (const x of [-0.435, 0, 0.435])
      box(x, 1.1, -2.366 + 0.214 * x * x, 0.013, 0.011, 0.036, rail)
  }
  const luggage = new T.Mesh(
    mergeGeometries(pieces),
    new T.MeshStandardMaterial({
      roughness: 0.39,
      metalness: 0.1,
      vertexColors: true,
      map: paper(),
    }),
  )
  luggage.name = 'WinterRack'
  luggage.castShadow = true
  luggage.raycast = () => {}
  const garland = new T.BufferGeometry()
  garland.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const lamps = new T.Points(
    garland,
    new T.ShaderMaterial({
      uniforms: { height: { value: 1 }, time: { value: 0 }, night: { value: 0 } },
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `
    uniform float height,time;
    varying float power,white;
    void main(){
      vec4 view=modelViewMatrix*vec4(position,1.);
      // Центр колбы смещён к наблюдателю на радиус провода.
      view.xyz-=normalize(view.xyz)*.008;
      gl_Position=projectionMatrix*view;
      gl_PointSize=clamp(.081*height*projectionMatrix[1][1]/max(.1,-view.z),6.,96.);
      power=.85+.15*cos(time*1.35+float(gl_VertexID)*.5);
      white=mod(float(gl_VertexID),4.)==0.?1.:0.;
    }`,
      fragmentShader: `
    uniform float night;
    varying float power,white;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;
      float r=dot(p,p);
      float bulb=1.-smoothstep(.007,.055,r);
      float halo=pow(max(0.,1.-r),3.)/(1.+r*15.);
      vec3 color=mix(vec3(1.,.205,.008),vec3(1.,.76,.36),white);
      gl_FragColor=vec4(mix(color,vec3(1.,.74,.34),bulb*.38),power*(bulb+.68*halo)*(.75+.25*night));
      #include <colorspace_fragment>
    }`,
    }),
  )
  lamps.name = 'WinterLights'
  lamps.raycast = () => {}
  return { luggage, lamps }
}
