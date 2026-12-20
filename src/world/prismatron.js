import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { apothem, count, crossSection, pitch, projectIndex, projects } from '../simulation/prism.ts'
import { boardSites } from './ring.ts'
import { cell, inset, posterAtlas } from './posters.js'

const { width, height } = boardSites[0]
const center = (i) => (i + 0.5) * pitch - width / 2

// Один замкнутый профиль. Грань k имеет нормаль с азимутом −120° k.
// Полосы привязаны к физическим координатам краёв, пропуск в шве не сжимает рисунок.
export function blade() {
  const p = [],
    uv = [],
    slots = []
  const vertex = (i, y, u, slot) => {
    const [x, z] = crossSection[i % 6]
    p.push(x, (y - 0.5) * height, z)
    uv.push(u, y)
    slots.push(slot)
  }
  for (let i = 0; i < 6; i++) {
    const slot = i % 2 ? -1 : (3 - i / 2) % 3
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ])
      vertex(i + x, y, 0.5 + ((2 * x - 1) * crossSection[1][0]) / pitch, slot)
  }
  for (let i = 1; i < 5; i++) {
    for (const v of [0, i, i + 1]) vertex(v, 1, 0, -1)
    for (const v of [0, i + 1, i]) vertex(v, 0, 0, -1)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('slot', new T.Float32BufferAttribute(slots, 1))
  geo.computeVertexNormals()
  return geo
}

function printMaterial(map, projectors, faces, current) {
  const mat = new T.MeshBasicMaterial({ map })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { projectors, faces, current })
    const link = 'varying vec2 sheet; varying vec3 side; varying float edge;\n'
    shader.vertexShader =
      link +
      `
    uniform vec3 faces;
    uniform float current;
    #ifdef USE_INSTANCING
      attribute float slot;
    #endif
    ` +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        float id=faces[max(0,int(slot))];
        sheet=vec2((float(gl_InstanceID)+uv.x)/${count}.0, uv.y);
        side=mat3(instanceMatrix)*normal;
        edge=step(slot,-.5);
      #else
        float id=current;
        sheet=uv;
        side=normal;
        edge=0.;
      #endif
      vec2 origin=vec2(mod(id,2.),3.-floor(id*.5));
      vMapUv=(origin+mix(vec2(${inset / cell}),vec2(${1 - inset / cell}),sheet))*vec2(.5,.25);
    `,
      )
    shader.fragmentShader =
      link +
      'uniform float projectors;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      // Два пятна от верхних прожекторов, затенение кромок рамой и поворот к свету.
      vec2 q=vec2(abs(sheet.x-.5)-.25,1.-sheet.y);
      float led=exp(-dot(q*q,vec2(23.,3.)));
      float border=min(min(sheet.x,1.-sheet.x)*2.,min(sheet.y,1.-sheet.y));
      float ao=.65+.35*smoothstep(0.,.023,border);
      float front=max(0.,side.z);
      float rim=pow(max(0.,dot(side,vec3(-.72,0.,.694))),18.);
      float light=mix(1.,.57+.65*led,projectors);
      diffuseColor.rgb=ao*light*mix(diffuseColor.rgb*(.31+.69*front)+.095*rim,vec3(.18+.5*rim),edge);
    `,
      )
  }
  return mat
}

// Несущая рама и мелкая фурнитура собраны в два статических пакета.
function housing(projectors) {
  const parent = new T.Group()
  const steel = '#8696a1',
    bright = '#c5d0d5',
    dark = '#33404c',
    seal = '#13202a',
    z = -apothem
  let parts = []
  function part(geo, x, y, z, color, rx = 0, rz = 0) {
    geo.rotateX(rx).rotateZ(rz).translate(x, y, z)
    const rgb = new T.Color(color).toArray(),
      data = new Float32Array(geo.attributes.position.count * 3)
    for (let i = 0; i < data.length; i += 3) data.set(rgb, i)
    geo.setAttribute('color', new T.BufferAttribute(data, 3))
    parts.push(geo)
  }
  function box(x, y, z, w, h, d, c, rx, rz) {
    part(new T.BoxGeometry(w, h, d), x, y, z, c, rx, rz)
  }
  function shaft(x, y, z, r, h, c, rx, segments = 8) {
    part(new T.CylinderGeometry(r, r, h, segments), x, y, z, c, rx)
  }
  function pack(name) {
    const geometry = mergeGeometries(parts)
    parts = []
    const mesh = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.43, roughness: 0.48 }),
    )
    mesh.name = name
    parent.add(mesh)
    return mesh
  }
  // Нулевая высота узла — середина плаката, фундамент заглублён в грунт.
  box(0, -8.92, -0.28, 1.45, 0.52, 1.32, '#808786')
  box(0, -8.61, -0.28, 1.1, 0.1, 1.04, dark)
  box(0, -5.27, -0.28, 0.72, 6.6, 0.57, steel)
  box(0, -1.9, -0.28, 1.1, 0.14, 0.68, dark)
  box(0, 0, -0.335, 6.14, 3.38, 0.36, dark)
  for (const d of [-1, 1]) {
    box(d * 0.327, -5.25, 0.012, 0.048, 6.55, 0.026, bright)
    box(d * 3.082, 0, -0.228, 0.134, 3.39, 0.58, steel)
    box(0, d * 1.615, -0.23, 6.032, 0.174, 0.58, steel)
    box(0, d * 1.764, -0.285, 6.19, 0.136, 0.68, dark)
    box(0, d * 1.674, 0.071, 6.28, 0.039, 0.03, bright)
    box(0, d * 1.54, 0.063, 6.042, 0.029, 0.016, dark)
    box(d * 3.105, 0, 0.07, 0.045, 3.3, 0.025, bright)
    box(d * 3.03, 0, 0.066, 0.028, 3.07, 0.009, dark)
    // Консоль, вилка и корпус LED с наклоном к полотну.
    const x = d * 1.5
    box(x, 1.88, 0.235, 0.064, 0.071, 1.11, dark)
    box(x, 1.83, -0.19, 0.17, 0.14, 0.28, steel)
    box(x, 1.85, 0.788, 0.49, 0.136, 0.272, dark, -0.48)
  }
  for (const d of [-1, 1])
    for (const e of [-1, 1])
      box(d * 0.76, -2.14, -0.28 + e * 0.19, 1.03, 0.095, 0.105, steel, 0, d * 0.64)
  box(2.523, -1.883, -0.15, 0.73, 0.302, 0.39, dark)
  pack('Тривижн · рама и опора')
  for (const d of [-1, 1]) {
    for (const e of [-1, 1]) {
      shaft(0.45 * d, -8.52, -0.28 + 0.43 * e, 0.05, 0.077, bright, 0, 6)
      box(d * 0.45, -1.86, -0.28 + e * 0.245, 0.075, 0.09, 0.075, bright)
      box(d * 3.078, e * 1.615, 0.074, 0.107, 0.116, 0.016, dark)
      shaft(d * 3.078, e * 1.615, 0.091, 0.024, 0.021, bright, Math.PI / 2, 6)
    }
    for (let i = 0; i < 7; i++) {
      const y = (i - 3) * 0.463
      shaft(d * 3.068, y, 0.069, 0.011, 0.022, bright, Math.PI / 2, 6)
      box(d * 3.15, y, -0.195, 0.012, 0.013, 0.46, dark)
    }
    for (let i = -9; i <= 9; i++)
      shaft(i * 0.32, d * 1.609, 0.067, 0.009, 0.018, bright, Math.PI / 2, 6)
    for (let j = -5; j <= 5; j++)
      box(d * 1.5 + j * 0.039, 1.925, 0.752, 0.014, 0.042, 0.214, steel, -0.48)
    for (let i = 0; i < count; i++) {
      shaft(center(i), d * 1.514, z, 0.013, 0.03, bright)
      shaft(center(i), d * 1.521, z, 0.032, 0.014, seal)
    }
    // Поперечины задней стенки, накладки и угловые раскосы.
    box(0, d * 1.37, -0.575, 6.18, 0.13, 0.14, steel)
    box(0, 0, -0.596, 3.68, 0.083, 0.086, steel, 0, d * 0.79)
    for (let j = -2; j <= 2; j++) box(d * (1.55 + j * 0.53), 0, -0.543, 0.058, 2.61, 0.045, steel)
  }
  // Нижний вал с опорами и мотор-редуктором в торцевом кожухе.
  part(new T.CylinderGeometry(0.048, 0.048, 5.92, 10), 0, -1.854, -0.15, steel, 0, Math.PI / 2)
  for (let i = -3; i <= 3; i++) box(0.74 * i, -1.842, -0.15, 0.087, 0.16, 0.17, seal)
  box(2.523, -1.883, 0.058, 0.694, 0.266, 0.033, steel)
  for (let i = 0; i < 10; i++) box(2.33 + i * 0.04, -1.88, 0.078, 0.014, 0.143, 0.011, seal)
  pack('Тривижн · привод, крепления и оси')
  for (const d of [-1, 1]) box(d * 1.5, 1.783, 0.826, 0.44, 0.02, 0.22, bright, -0.48)
  const lamps = pack('Тривижн · прожекторы')
  lamps.material.onBeforeCompile = (shader) => {
    shader.uniforms.projectors = projectors
    shader.fragmentShader =
      'uniform float projectors;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance=projectors*vec3(3.,2.8,2.4);',
      )
  }
  return parent
}

// Ресурсы принадлежат одной сцене. Клонируем узлы рамы с общей геометрией
// и материалами. У печати свои uniform и прозрачность для каждой площадки.
export function prismatrons(projectors, owned) {
  const map = posterAtlas()
  owned.push(map)
  const frame = housing(projectors)
  const profile = blade()
  const plane = new T.PlaneGeometry(width, height)
  const boards = []

  function add(parent, site) {
    const root = frame.clone()
    root.name = 'Тривижн'
    root.position.set(site.x, site.y, -site.offset)
    parent.add(root)
    const detail = root.getObjectByName('Тривижн · привод, крепления и оси')
    const index = (i) => projectIndex(site, i)
    const faces = { value: new T.Vector3(index(0), index(1), index(projects.length - 1)) },
      current = { value: index(0) }
    const ink = printMaterial(map, projectors, faces, current)
    const bars = new T.InstancedMesh(profile, ink, count)
    bars.name = 'Тривижн · ламели'
    const farInk = printMaterial(map, projectors, faces, current)
    farInk.transparent = true
    farInk.depthWrite = false
    const flat = new T.Mesh(plane, farInk)
    flat.position.z = 0.01
    flat.name = 'Тривижн · дальний план'
    root.add(flat, bars)
    const matrix = new T.Matrix4(),
      pos = new T.Vector3()
    let dirty = true,
      front = -1
    function update(camera, prism) {
      const distance = camera ? root.getWorldPosition(pos).distanceTo(camera.position) : Infinity
      const moving = prism?.moving
      detail.visible = distance < 42
      bars.visible = distance < 36 || !!moving
      // В покое гасим субпиксельные швы до отключения ламелей.
      farInk.opacity = T.MathUtils.smoothstep(distance, 22, 36)
      flat.visible = !moving && farInk.opacity > 0
      if (!prism) return
      if (front !== prism.front) dirty = true
      front = prism.front
      current.value = index(prism.index)
      const [a, b, c] = prism.faces
      faces.value.set(index(a), index(b), index(c))
      if (!moving && !dirty) return
      for (let i = 0; i < count; i++)
        bars.setMatrixAt(
          i,
          matrix.makeRotationY(prism.angle(i)).setPosition(center(i), 0, -apothem),
        )
      bars.instanceMatrix.needsUpdate = true
      dirty = moving
    }
    // До первого кадра (в том числе в диагностических пролётах) оси на своих местах.
    for (let i = 0; i < count; i++)
      bars.setMatrixAt(i, matrix.makeTranslation(center(i), 0, -apothem))
    update()
    boards.push({ root, site, update, faces, current })
  }
  function update(camera, prism) {
    for (const board of boards) board.update(camera, prism)
  }
  return { add, boards, update }
}
