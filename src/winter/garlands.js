import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Локальные координаты подвижных узлов. Огоньки и груз открываются вместе
// с крышками кофров, обод вращается и поворачивается вместе с вилкой.
function moto(add) {
  const bike = add('Frame')
  // Стекло и панели CFMOTO закреплены на раме, вилка поворачивается отдельно.
  bike.strand(
    [
      [-0.225, 1.18, -0.591],
      [-0.245, 1.282, -0.511],
      [-0.213, 1.345, -0.52],
      [-0.221, 1.419, -0.467],
      [-0.174, 1.507, -0.433],
      [0, 1.511, -0.445],
      [0.174, 1.507, -0.433],
      [0.221, 1.419, -0.467],
      [0.213, 1.345, -0.52],
      [0.245, 1.282, -0.511],
      [0.225, 1.18, -0.591],
    ],
    0.045,
  )
  bike.strand(
    [
      [-0.181, 1.095, 0.937],
      [-0.181, 1.095, 1.157],
      [-0.162, 1.095, 1.186],
      [0.162, 1.095, 1.186],
      [0.181, 1.095, 1.157],
      [0.181, 1.095, 0.937],
    ],
    0.046,
  )
  for (const s of [-1, 1]) {
    bike.strand(
      [
        [s * 0.303, 0.737, -0.519],
        [s * 0.29, 0.813, -0.483],
        [s * 0.306, 0.84, -0.335],
        [s * 0.298, 0.806, -0.254],
        [s * 0.284, 0.764, -0.186],
      ],
      0.043,
    )
    // Низ и задняя стенка кофра остаются на раме при открытии крышки.
    bike.strand(
      [
        [s * 0.467, 0.849, 0.577],
        [s * 0.467, 0.609, 0.577],
        [s * 0.467, 0.579, 0.607],
        [s * 0.467, 0.579, 0.953],
        [s * 0.448, 0.579, 0.993],
        [s * 0.268, 0.579, 0.998],
        [s * 0.252, 0.608, 0.998],
        [s * 0.252, 0.851, 0.998],
      ],
      0.047,
    )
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
  // Боковые сумки и нижний шов кофра. Свободный промежуток над задним фонарём.
  for (const s of [-1, 1]) {
    strand(
      [
        [s * 0.221, 0.557, 0.524],
        [s * 0.221, 0.72, 0.524],
        [s * 0.227, 0.718, 0.778],
        [s * 0.227, 0.557, 0.778],
        [s * 0.21, 0.552, 0.798],
        [s * 0.13, 0.552, 0.802],
      ],
      0.046,
    )
    strand(
      [
        [s * 0.116, 0.848, 0.516],
        [s * 0.116, 0.848, 0.786],
        [s * 0.09, 0.848, 0.831],
        [s * 0.018, 0.848, 0.842],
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
    // Кромка палубы от носа до кормы. Подъём кранцев и ходовые огни свободны.
    strand(
      [
        [s * 0.082, 1.447, -5.63],
        [s * 0.298, 1.447, -5.586],
        [s * 0.552, 1.447, -5.285],
        [s * 0.841, 1.447, -4.872],
        [s * 1.139, 1.447, -4.241],
        [s * 1.32, 1.447, -3.55],
        [s * 1.37, 1.447, -3.2],
      ],
      0.232,
    )
    strand(
      [
        [s * 1.41, 1.447, -2.66],
        [s * 1.433, 1.447, -2.37],
        [s * 1.491, 1.447, -0.45],
        [s * 1.492, 1.447, 0.54],
      ],
      0.232,
    )
    strand(
      [
        [s * 1.492, 1.447, 1.02],
        [s * 1.492, 1.447, 1.65],
        [s * 1.478, 1.447, 3.24],
      ],
      0.232,
    )
    // По линии остекления рубки и скату крыши с обеих сторон.
    strand(
      [
        [s * 1.309, 2.469, -2.891],
        [s * 1.309, 2.044, -2.66],
        [s * 1.309, 1.951, -2.445],
        [s * 1.309, 1.973, -0.524],
        [s * 1.309, 2.053, -0.393],
        [s * 1.309, 2.514, -0.298],
      ],
      0.158,
    )
    strand(
      [
        [s * 0.764, 2.689, -3.265],
        [s * 0.764, 2.72, -2.872],
        [s * 0.764, 2.836, -2.657],
        [s * 0.764, 2.742, -2.465],
        [s * 0.764, 2.774, -1.747],
        [s * 0.764, 2.87, -1.554],
        [s * 0.764, 2.895, -1.378],
        [s * 0.764, 2.835, -1.17],
        [s * 0.764, 2.883, -0.142],
      ],
      0.186,
    )
    strand(
      [
        [s * 1.315, 2.564, -3.26],
        [s * 1.315, 2.569, -3.08],
      ],
      0.163,
    )
    strand(
      [
        [s * 1.315, 2.577, -2.77],
        [s * 1.315, 2.636, -0.245],
      ],
      0.163,
    )
    strand(
      [
        [s * 1.315, 2.646, 0.06],
        [s * 1.315, 2.655, 0.421],
      ],
      0.163,
    )
    // Ось носового леера смещена на 4 см вправо от оси корпуса.
    strand(
      [
        [0.42, 2.08, -5.63],
        [0.554, 2.16, -5.49],
        [0.78, 2.12, -5.04],
        [0.93, 2.11, -4.8],
        [1.02, 2.07, -4.58],
        [1.11, 2.01, -4.37],
        [1.18, 1.94, -4.18],
        [1.23, 1.84, -3.99],
        [1.27, 1.63, -3.7],
      ].map(([x, y, z]) => [0.04 + s * (x + 0.009), y + 0.011, z]),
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
      [-1.29, 2.564, -3.365],
      [-0.75, 2.564, -3.471],
      [0, 2.564, -3.486],
      [0.75, 2.564, -3.471],
      [1.29, 2.564, -3.365],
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
    geometry.deleteAttribute('uv')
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
  // Золотая бахрома по спирали вокруг шнура. Грани меняют яркость
  // при повороте камеры без текстур, дополнительных материалов или проходов.
  function tinsel(curve, count, pitch) {
    const density = 5
    const n = count * density
    // Базисы нужны лишь в точках огней. Промежуточные грани
    // поворачиваем вокруг касательной ближайшего огня.
    const { normals, binormals, tangents } = curve.computeFrenetFrames(count, false)
    const positions = new Float32Array(n * 9)
    const colors = new Float32Array(n * 9)
    const gold = new T.Color('#ffbd38'),
      glint = new T.Color('#fff5cc')
    const p = new T.Vector3(),
      edge = new T.Vector3()
    for (let i = 0; i < n; i++) {
      curve.getPointAt((i + 0.5) / n, p)
      const j = Math.round((i + 0.5) / density)
      const phase = i * 2.4
      const length = pitch * (0.25 + 0.05 * Math.sin(i * 1.7))
      const offset = i * 9
      edge
        .copy(p)
        .addScaledVector(tangents[j], -pitch * 0.23)
        .toArray(positions, offset)
      edge
        .copy(p)
        .addScaledVector(tangents[j], pitch * 0.23)
        .toArray(positions, offset + 3)
      p.addScaledVector(normals[j], length * Math.cos(phase))
        .addScaledVector(binormals[j], length * Math.sin(phase))
        .toArray(positions, offset + 6)
      gold.toArray(colors, offset)
      gold.toArray(colors, offset + 3)
      glint.toArray(colors, offset + 6)
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
    geometry.computeVertexNormals()
    pieces.push(geometry)
  }
  // Раскладка по длине пути без дублирования огоньков на углах и стыке.
  function strand(coords, pitch, loop = false) {
    const path = coords.map((p) => new T.Vector3(...p))
    const curve = new T.CatmullRomCurve3(path, loop, 'catmullrom', loop ? 0.5 : 0.08)
    curve.arcLengthDivisions = path.length * 8
    const count = Math.round(curve.getLength() / pitch)
    const spaced = curve.getSpacedPoints(count)
    if (loop) spaced.pop()
    for (const p of spaced) points.push(...p.toArray())
    // На вращающихся ободах только тонкая нить. На прямых провод не
    // нуждается в отдельном сегменте под каждую лампу.
    if (!loop) tinsel(curve, count, pitch)
    // TubeGeometry берёт сечения в узлах пути, иначе пересекает углы кофров.
    curve.getUtoTmapping = (u) => u
    const steps = loop ? path.length : path.length - 1
    add(
      new T.TubeGeometry(curve, steps, pitch * (loop ? 0.044 : 0.071), 3, loop),
      0,
      0,
      0,
      loop ? '#203138' : '#c28428',
    )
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
      view.xyz-=normalize(view.xyz)*(size*.155);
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
