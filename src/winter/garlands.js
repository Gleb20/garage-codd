import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Локальные координаты подвижных узлов. Огоньки и груз открываются вместе
// с крышками кофров, обод вращается и поворачивается вместе с вилкой.
function moto(add) {
  for (const s of [-1, 1]) {
    const { strand } = add(s < 0 ? 'LeftLid' : 'RightLid')
    strand(
      [
        [s * 0.009, 0.043, -0.196],
        [s * 0.009, 0.043, 0.194],
        [0, 0.043, 0.217],
        [-s * 0.199, 0.043, 0.223],
      ],
      0.046,
    )
  }
  const { strand, gift } = add('TopLid')
  strand(
    [
      [-0.178, 0.043, -0.231],
      [-0.178, 0.043, -0.014],
      [-0.157, 0.043, 0.007],
      [0.157, 0.043, 0.007],
      [0.178, 0.043, -0.014],
      [0.178, 0.043, -0.231],
    ],
    0.046,
  )
  gift(0.19, 0.105, 0.192, 0.104, -0.125, 0.04)
}

function velo(add) {
  const { strand } = add('Frame')
  for (const s of [-1, 1]) {
    strand(
      [
        [s * 0.025, 0.984, -0.406],
        [s * 0.025, 0.938, -0.322],
        [s * 0.025, 0.751, 0.045],
        [s * 0.025, 0.739, 0.184],
      ],
      0.046,
    )
    strand(
      [
        [s * 0.045, 0.429, -0.027],
        [s * 0.045, 0.847, -0.405],
      ],
      0.046,
    )
    strand(
      [
        [s * 0.034, 0.399, 0.106],
        [s * 0.034, 0.802, 0.2],
      ],
      0.046,
    )
  }
  for (const name of ['WheelSpin_FX', 'WheelSpin_RX']) {
    const rim = add(name)
    for (const s of [-1, 1]) {
      const ring = Array.from({ length: 28 }, (_, i) => {
        const angle = (i * Math.PI) / 14
        return [s * 0.04, 0.284 * Math.cos(angle), 0.284 * Math.sin(angle)]
      })
      rim.strand(ring, 0.065, true)
    }
  }
  const lid = add('CaseLid')
  lid.strand(
    [
      [-0.122, 0.023, -0.327],
      [-0.122, 0.023, -0.063],
      [-0.075, 0.023, 0],
      [0.075, 0.023, 0],
      [0.122, 0.023, -0.063],
      [0.122, 0.023, -0.327],
    ],
    0.047,
  )
  lid.gift(0.159, 0.102, 0.184, 0.089, -0.157, 0.014)
}

function kater(add) {
  const { strand } = add('Body')
  for (const s of [-1, 1]) {
    strand(
      [
        [s * 1.315, 2.564, -3.26],
        [s * 1.315, 2.655, 0.421],
      ],
      0.163,
    )
    strand(
      [
        [0.46, 2.08, -5.63],
        [0.594, 2.16, -5.49],
        [0.82, 2.12, -5.04],
        [0.97, 2.11, -4.8],
        [1.06, 2.07, -4.58],
        [1.15, 2.01, -4.37],
        [1.22, 1.94, -4.18],
        [1.27, 1.84, -3.99],
        [1.31, 1.63, -3.7],
      ].map(([x, y, z]) => [s * (x + 0.009), y + 0.011, z]),
      0.16,
    )
    strand(
      [
        [s * 1.11, 2.235, 1.93],
        [s * 1.11, 2.235, 3.52],
      ],
      0.16,
    )
  }
  strand(
    [
      [-1.27, 2.564, -3.293],
      [-0.75, 2.564, -3.405],
      [0.75, 2.564, -3.405],
      [1.27, 2.564, -3.293],
    ],
    0.16,
  )
  strand(
    [
      [-1.27, 2.655, 0.477],
      [1.27, 2.655, 0.477],
    ],
    0.16,
  )
}

function section() {
  const pieces = [],
    points = []
  function add(shape, x, y, z, color) {
    const geometry = shape.toNonIndexed().translate(x, y, z)
    const rgb = new T.Color(color)
    const values = new Float32Array(geometry.attributes.position.count * 3)
    for (let i = 0; i < values.length; i += 3) rgb.toArray(values, i)
    geometry.setAttribute('color', new T.BufferAttribute(values, 3))
    pieces.push(geometry)
  }
  function gift(w, h, d, base, z, feet) {
    const tape = '#ffc94c',
      paper = '#e00e37'
    const box = (y, width, height, depth, color, offset = 0) =>
      add(new T.BoxGeometry(width, height, depth), 0, base + y, z + offset, color)
    for (const s of [-1, 1]) {
      box(-feet / 2, w * 0.82, feet, 0.017, '#203138', s * d * 0.41)
      const bow = new T.TorusGeometry(1, 0.145, 5, 12)
      bow
        .scale(0.14 * w, 0.078 * w, 0.28 * w)
        .rotateZ(0.38 * s)
        .rotateY(0.31)
      add(bow, s * w * 0.138, base + h + 0.1 * w, z - s * w * 0.045, tape)
    }
    box(0.48 * h, w, 0.96 * h, d, paper)
    box(h - 0.01, w + 0.006, 0.02, d + 0.006, paper)
    box(0.5 * h, w * 0.14, h + 0.002, d + 0.009, tape)
    box(0.5 * h, w + 0.009, h + 0.003, d * 0.14, tape)
    box(h + 0.01, 0.021, 0.017, 0.027, tape)
  }
  // Раскладка по длине пути без дублирования огоньков на углах и стыке.
  function strand(coords, pitch, loop = false) {
    const path = coords.map((p) => new T.Vector3(...p))
    const curve = new T.CatmullRomCurve3(path, loop)
    const count = Math.round(curve.getLength() / pitch)
    const spaced = curve.getSpacedPoints(count)
    if (loop) spaced.pop()
    for (const p of spaced) points.push(...p.toArray())
    add(new T.TubeGeometry(curve, count, pitch * 0.044, 3, loop), 0, 0, 0, '#203138')
  }
  return { gift, strand, pieces, points }
}

function lightMaterial(size) {
  return new T.ShaderMaterial({
    uniforms: {
      size: { value: size },
      height: { value: 1 },
      time: { value: 0 },
      night: { value: 0 },
    },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
    uniform float height,time,size;
    varying float power,white;
    void main(){
      vec4 view=modelViewMatrix*vec4(position,1.);
      // Центр колбы смещён к наблюдателю на радиус провода.
      view.xyz-=normalize(view.xyz)*(size*.081);
      gl_Position=projectionMatrix*view;
      gl_PointSize=clamp(size*height*projectionMatrix[1][1]/max(.1,-view.z),6.,96.);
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
  })
}

function mount(car, id) {
  const sections = new Map()
  const arrange = { kater, moto, velo }[id]
  arrange((name) => {
    const part = section()
    sections.set(car.group.getObjectByName(name), part)
    return part
  })
  const bulbs = lightMaterial({ moto: 0.038, velo: 0.029, kater: 0.137 }[id])
  const base = new T.MeshStandardMaterial({ roughness: 0.39, metalness: 0.1, vertexColors: true })
  const nodes = []
  for (const [parent, { pieces, points }] of sections) {
    const wire = new T.Mesh(mergeGeometries(pieces), base)
    const geometry = new T.BufferGeometry().setAttribute(
      'position',
      new T.Float32BufferAttribute(points, 3),
    )
    const lights = new T.Points(geometry, bulbs)
    for (const item of [wire, lights]) {
      item.name = item.isMesh ? 'WinterWire' : 'WinterBulbs'
      item.userData.trim = true
      item.raycast = () => {}
      parent.add(item)
      nodes.push(item)
    }
  }
  const detach = () => {
    for (const item of nodes) item.removeFromParent()
  }
  car.group.addEventListener('removed', detach)
  return {
    car,
    frame(dt, { environment, gl, ctrl }) {
      const { height, time, night } = bulbs.uniforms
      height.value = gl.domElement.height
      night.value = environment.sample.dusk
      time.value = ctrl.reducedMotion ? 0 : time.value + dt
      base.color.setScalar(1 - 0.41 * night.value)
    },
    dispose() {
      car.group.removeEventListener('removed', detach)
      detach()
      for (const item of nodes) item.geometry.dispose()
      base.dispose()
      bulbs.dispose()
    },
  }
}

const targets = ['moto', 'velo', 'kater']
export function garlands(ctx) {
  const kits = new Map()
  return {
    frame(dt) {
      for (const id of targets) {
        const car = ctx.vehicles[id]
        let current = kits.get(id)
        if (current?.car !== car) {
          current?.dispose()
          kits.delete(id)
          current = car && mount(car, id)
          if (current) kits.set(id, current)
        }
        current?.frame(dt, ctx)
      }
    },
    dispose() {
      for (const kit of kits.values()) kit.dispose()
      kits.clear()
    },
  }
}
