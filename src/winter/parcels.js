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

// Узкие золотые волокна и тёплые лампочки используют один буфер точек.
// Каждый пятый узел даёт мягкий ореол. Фольга между ними ловит свет
// на разнонаправленных кромках и остаётся видимой при дневном свете.
function foil(uniforms) {
  return new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      uniform float height,time;
      varying vec2 twist;
      varying float bulb,shine;
      void main(){
        float n=float(gl_VertexID);
        float angle=n*2.39996;
        twist=vec2(cos(angle),sin(angle));
        bulb=mod(n,5.)==0.?1.:0.;
        shine=.5+.5*cos(time*1.35+n*.15+twist.x*2.);
        vec4 v=modelViewMatrix*vec4(position,1.);
        v.xyz-=normalize(v.xyz)*.009;
        gl_Position=projectionMatrix*v;
        float scale=height*projectionMatrix[1][1]/max(.1,-v.z);
        gl_PointSize=clamp(mix(.026,.068,bulb)*scale,1.+3.*bulb,96.);
      }`,
    fragmentShader: `
      uniform float night;
      varying vec2 twist;
      varying float bulb,shine;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r=dot(p,p);
        if(bulb>.5) {
          float core=1.-smoothstep(.012,.08,r);
          float glow=max(0.,1.-r);
          vec3 light=mix(vec3(1.,.34,.04),vec3(1.,.91,.54),core);
          gl_FragColor=vec4(light,(.82+.18*shine)*min(1.,core+.6*glow*glow));
        } else {
          vec2 q=abs(vec2(dot(p,twist),dot(p,vec2(-twist.y,twist.x))));
          float strand=min(min(q.x,q.y),abs(q.x-q.y)*.71);
          float fringe=1.-smoothstep(.06,.22,strand);
          vec3 gold=mix(vec3(.58,.19,.018),vec3(1.,.77,.25),.65*fringe+.35*shine);
          float alpha=(1.-smoothstep(.36,1.,r))*(1.-smoothstep(.12,.48,r)*(1.-fringe));
          gl_FragColor=vec4(gold*(1.-.52*night),alpha);
        }
        #include <colorspace_fragment>
      }`,
  })
}

export function tinsel(car, uniforms) {
  const material = foil(uniforms)
  const nodes = []
  function strands(parent, ...paths) {
    const points = []
    for (const path of paths) {
      const curve = new T.CatmullRomCurve3(path.map((p) => new T.Vector3(...p)))
      const count = Math.ceil(curve.getLength() / 0.096) * 5
      for (let i = 0; i < count; i++) points.push(curve.getPointAt(i / count))
    }
    const item = new T.Points(new T.BufferGeometry().setFromPoints(points), material)
    item.name = 'WinterTinsel'
    item.userData.trim = true
    item.raycast = () => {}
    parent.add(item)
    nodes.push(item)
  }
  const both = (path) =>
    path
      .map(([x, y, z]) => [-x, y, z])
      .reverse()
      .concat(path.slice(1))
  const side = (s, path) => path.map(([x, y, z]) => [x * s, y, z])
  const part = (name) => car.group.getObjectByName(name)
  const body = []
  if (car.definition.id === 'moskvich') {
    // Над фарами, у верхнего края лобового и поперёк заднего края крыши.
    body.push(
      both([
        [0, 0.93, -2.083],
        [0.34, 0.936, -2.047],
        [0.54, 0.96, -1.978],
        [0.68, 0.988, -1.816],
        [0.741, 1.005, -1.542],
      ]),
      both([
        [0, 1.555, -0.2],
        [0.4, 1.548, -0.2],
        [0.529, 1.536, -0.2],
      ]),
      both([
        [0, 1.568, 1.235],
        [0.409, 1.56, 1.235],
        [0.495, 1.603, 1.235],
      ]),
    )
    for (const s of [-1, 1]) {
      body.push(
        side(s, [
          [0.726, 1.13, -0.883],
          [0.655, 1.343, -0.506],
          [0.591, 1.496, -0.283],
          [0.582, 1.525, -0.14],
          [0.569, 1.539, 0.136],
          [0.569, 1.53, 0.81],
          [0.549, 1.529, 1.276],
          [0.506, 1.552, 1.473],
        ]),
        side(s, [
          [0.68, 1.325, -0.502],
          [0.704, 1.257, -0.137],
          [0.635, 1.423, 0.292],
          [0.711, 1.233, 0.77],
          [0.63, 1.396, 1.232],
          [0.655, 1.27, 1.514],
        ]),
        side(s, [
          [0.775, 1.063, -0.437],
          [0.811, 1.043, 0.18],
          [0.8, 1.052, 0.78],
          [0.749, 1.115, 1.36],
          [0.682, 1.198, 1.628],
        ]),
        side(s, [
          [0.882, 0.555, -0.8],
          [0.884, 0.495, -0.092],
          [0.885, 0.543, 0.382],
          [0.871, 0.517, 0.906],
        ]),
      )
    }
    // Кромка заднего стекла и линия над номером. Ноль на петле двери.
    strands(
      part('Lift'),
      both([
        [0, -0.137, 0.195],
        [0.273, -0.105, 0.149],
        [0.445, -0.087, 0.115],
        [0.515, -0.117, 0.132],
        [0.52, -0.251, 0.252],
        [0.493, -0.327, 0.365],
      ]),
      both([
        [0, -0.685, 0.581],
        [0.263, -0.704, 0.565],
        [0.53, -0.695, 0.5],
      ]),
    )
  } else {
    body.push(
      both([
        [0, 1.164, -2.302],
        [0.38, 1.162, -2.262],
        [0.557, 1.167, -2.199],
        [0.72, 1.18, -2.034],
        [0.782, 1.205, -1.65],
      ]),
      both([
        [0, 1.729, -0.443],
        [0.393, 1.711, -0.423],
        [0.608, 1.702, -0.368],
      ]),
    )
    for (const s of [-1, 1]) {
      body.push(
        side(s, [
          [0.785, 1.269, -1.057],
          [0.723, 1.469, -0.816],
          [0.673, 1.633, -0.563],
          [0.634, 1.685, -0.363],
          [0.626, 1.715, 0.15],
          [0.632, 1.702, 0.744],
          [0.626, 1.688, 0.975],
        ]),
        side(s, [
          [0.701, 1.527, -0.636],
          [0.69, 1.458, -0.542],
          [0.716, 1.404, -0.342],
          [0.675, 1.54, -0.093],
          [0.687, 1.619, 0.003],
          [0.748, 1.416, 0.409],
          [0.699, 1.609, 0.752],
          [0.755, 1.445, 0.934],
        ]),
        side(s, [
          [0.795, 1.236, -0.682],
          [0.825, 1.222, 0.063],
          [0.837, 1.238, 0.805],
          [0.812, 1.269, 0.94],
        ]),
        side(s, [
          [0.87, 0.557, -0.965],
          [0.86, 0.493, -0.486],
          [0.869, 0.562, 0.028],
          [0.869, 0.498, 0.51],
          [0.871, 0.561, 0.835],
        ]),
        side(s, [
          [0.847, 1.185, 1.115],
          [0.864, 1.156, 1.836],
          [0.833, 1.21, 2.453],
        ]),
      )
      // Обе створки и борта вращаются независимо. Все точки от петель.
      strands(
        part(s < 0 ? 'SideLeftHinge' : 'SideRightHinge'),
        side(s, [
          [0.055, -0.126, -0.58],
          [0.095, -0.266, -0.303],
          [0.05, -0.109, 0.012],
          [0.099, -0.278, 0.332],
          [0.058, -0.126, 0.683],
        ]),
      )
    }
    strands(
      part('HatchHinge'),
      both([
        [0, -0.305, 0.146],
        [0.37, -0.35, 0.166],
        [0.563, -0.285, 0.138],
        [0.533, -0.062, 0.043],
      ]),
    )
    strands(
      part('TailgateHinge'),
      both([
        [0, 0.445, 0.08],
        [0.314, 0.412, 0.069],
        [0.545, 0.446, 0.04],
        [0.594, 0.31, 0.06],
        [0.606, 0.18, 0.057],
      ]),
    )
  }
  strands(car.root, ...body)
  return {
    detach() {
      for (const item of nodes) item.removeFromParent()
    },
    dispose() {
      for (const item of nodes) item.geometry.dispose()
      material.dispose()
    },
  }
}
