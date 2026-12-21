import * as T from 'three'

// Единая лента на неподвижной обшивке. Координаты в метрах модели.
// Боковые фестоны заканчиваются до проёмов: створки выходят наружу.
function festoon(line, x, top, start, end, count, dip) {
  const points = []
  for (let i = 0; i <= count * 8; i++) {
    const t = (i % 8) / 8
    points.push([x, top - dip * 4 * t * (1 - t), start + ((end - start) * i) / (count * 8)])
  }
  line(...points)
}

// Снежинки на свободных полях между люками и крышными установками.
function crystal(line, x, y, z) {
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3
    const p = (r, w = 0) => [
      x + r * Math.cos(a) - w * Math.sin(a),
      y,
      z + r * Math.sin(a) + w * Math.cos(a),
    ]
    if (i < 3) line(p(-0.69), p(0.69))
    line(p(0.532, -0.175), p(0.34), p(0.532, 0.175))
  }
}

function coach(line) {
  crystal(line, 0, 3.717, -4.04)
  crystal(line, 0, 3.717, 4.41)
  for (const s of [-1, 1]) {
    const p = (x, y, z) => [s * x, y, z]
    const pane = (y, z) => p(1.297, y, z)
    // Кромка крыши обходит кондиционер и переднюю балку.
    line(p(0, 3.714, -6.1), p(0.96, 3.714, -6.1), p(0.96, 3.714, 5.94), p(0, 3.714, 5.94))
    const start = s < 0 ? -5.39 : -5.65
    for (const [a, b, n] of s < 0
      ? [[start, 6.18, 7]]
      : [
          [start, 0.2, 4],
          [1.35, 6.18, 3],
        ]) {
      festoon(line, s * 1.297, 3.37, a, b, n, 0.34)
      line(pane(3.37, a), pane(2.22, a), pane(2.22, b), pane(3.37, b))
    }
    line(pane(3.51, -6.11), pane(3.51, 6.22))
    if (s < 0) line(pane(2.93, -6.65), pane(2.93, -5.48), pane(1.49, -5.48), pane(1.49, -6.65))
    // Передок повторяет эллиптические сечения tools/bus/nose.
    for (const [x, y, z, offset] of [
      [1.295, 0.428, -7.25, 0.388],
      [1.295, 1.033, -7.235, 0.375],
      [1.233, 3.217, -6.94, 0.274],
    ]) {
      const row = []
      for (let i = y > 3 ? 1 : 0; i <= 12; i++) {
        const a = (i * Math.PI) / 24
        row.push(p(x * Math.sin(a), y, z + offset * (1 - Math.cos(a))))
      }
      line(...row)
    }
    line(
      p(1.295, 0.428, -6.862),
      p(1.295, 1.033, -6.86),
      p(1.286, 2.4, -6.8),
      p(1.271, 2.94, -6.772),
      p(1.233, 3.217, -6.666),
    )
    // Между задними фонарями. Открыты номер, стоп-сигнал и камера.
    line(p(0, 2.435, 7.218), p(0.782, 2.435, 7.218), p(0.75, 0.635, 7.218), p(0.355, 0.635, 7.218))
  }
}

function truck(line) {
  crystal(line, -0.04, 3.479, 1.759)
  for (const s of [-1, 1]) {
    const p = (x, y, z) => [-0.04 + s * x, y, z]
    line(
      p(0.125, 2.702, -3.339),
      p(0.653, 2.702, -3.312),
      p(0.962, 2.702, -3.279),
      p(1.039, 2.32, -3.412),
      p(1.039, 2.056, -3.511),
      p(1.065, 1.975, -3.59),
      p(1.081, 1.607, -3.616),
    )
    line(
      p(0, 1.111, -3.723),
      p(0.658, 1.111, -3.694),
      p(0.985, 1.111, -3.67),
      p(1.07, 1.111, -3.645),
    )
    line(
      p(1.099, 2.029, -3.5),
      p(1.106, 2.001, -3.25),
      p(1.1, 2.001, -2.535),
      p(1.053, 2.674, -2.535),
      p(1.035, 2.674, -3.24),
    )
    line(
      p(1.135, 1.578, -2.35),
      p(1.093, 1.944, -2.35),
      p(1.021, 2.778, -2.35),
      p(1.028, 2.778, -3.081),
      p(0.86, 2.798, -3.245),
      p(0, 2.778, -3.293),
    )
    // На кунге шнуры выше проёмов компрессора и генератора.
    const edge = (y, z) => p(1.288, y, z)
    line(
      p(1.236, 1.254, -1.347),
      p(1.236, 3.233, -1.347),
      edge(3.233, -1.308),
      edge(3.233, 3.636),
      edge(1.25, 3.636),
    )
    // Справа уменьшаем провисание над козырьком входной двери.
    festoon(line, -0.04 + s * 1.286, 3.185, -1.25, 3.576, 4, s > 0 ? 0.14 : 0.208)
    line(p(0, 3.479, -1.214), p(0.979, 3.479, -1.214), p(0.979, 3.479, 3.596), p(0, 3.479, 3.596))
    line(p(0, 3.28, 3.716), p(1.174, 3.28, 3.716), edge(3.233, 3.636))
    line(p(0, 1.21, 3.716), p(1.174, 1.21, 3.716), edge(1.25, 3.636))
  }
}

// Длина определяет шаг огоньков. Лицевая сторона ленты следует за камерой
// вокруг своей оси, у поворотов ось проходит по биссектрисе касательных.
function ribbon(bus) {
  const vertices = [],
    axes = [],
    uv = [],
    indices = []
  function line(...coordinates) {
    const points = []
    for (const xyz of coordinates) {
      const p = new T.Vector3(...xyz)
      const last = points.at(-1)
      // Не растягиваем поворот в углу на всю длину борта.
      if (last && last.distanceTo(p) > 0.46) {
        const k = 0.127 / last.distanceTo(p)
        points.push(last.clone().lerp(p, k), p.clone().lerp(last, k))
      }
      points.push(p)
    }
    const directions = points.slice(1).map((p, i) => p.clone().sub(points[i]).normalize())
    let length = 0
    for (const [i, p] of points.entries()) {
      const n = vertices.length / 3
      if (i) {
        length += p.distanceTo(points[i - 1])
        indices.push(n - 2, n - 1, n, n, n - 1, n + 1)
      }
      const axis = new T.Vector3()
        .addVectors(directions[i - 1] ?? directions[i], directions[i] ?? directions[i - 1])
        .normalize()
      vertices.push(...p.toArray(), ...p.toArray())
      axes.push(...axis.toArray(), ...axis.toArray())
      uv.push(length / 0.164, -1, length / 0.164, 1)
    }
  }
  if (bus) coach(line)
  else truck(line)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('strandAxis', new T.Float32BufferAttribute(axes, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  return geometry
}

export function tinsel(bus, uniforms) {
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      attribute vec3 strandAxis;
      varying vec2 vTinsel;
      void main(){
        vTinsel=uv;
        vec4 eye=modelViewMatrix*vec4(position,1.);
        vec3 side=cross(mat3(modelViewMatrix)*strandAxis,eye.xyz);
        eye.xyz+=side*(.082*uv.y/max(.0001,length(side)));
        gl_Position=projectionMatrix*eye;
      }
    `,
    fragmentShader: `
      uniform float curtainPower, curtainTime;
      varying vec2 vTinsel;
      void main(){
        float x=vTinsel.x, y=abs(vTinsel.y);
        float blur=clamp(max(fwidth(x),.5*fwidth(y)),.015,1.);
        // Короткие разнонаправленные полосы фольги. На дальнем плане
        // замещаем отдельные блики средним цветом, чтобы не рябило.
        float v=x*11.+vTinsel.y*1.27-y*2.7;
        float foil=fract(floor(v)*.618);
        float tooth=1.-abs(2.*fract(v)-1.);
        float textureMix=1.-smoothstep(.025,.105,blur);
        float edge=.43+textureMix*(.21*tooth+.18*foil-.185);
        float ribbon=1.-smoothstep(edge-.025,edge+.025+blur,y);
        vec3 gold=mix(vec3(.64,.281,.038),vec3(1.,.823,.453),textureMix*tooth*foil);
        gold*=.93+textureMix*(.91*foil-.48);
        float r=length(vec2(2.*(fract(x)-.5),y));
        float light=1.-smoothstep(.125,.242+blur,r);
        float halo=.65*pow(max(0.,1.-r),2.);
        float glow=mix(light+halo,.29*(1.-y),smoothstep(.24,.74,blur));
        glow*=.93+.14*cos(curtainTime*1.6+x*.51);
        vec3 bulb=mix(vec3(1.3,.57,.07),vec3(1.3,1.,.61),step(.74,fract(floor(x)*.25)));
        vec3 rgb=gold*(.87-.42*curtainPower)+bulb*glow*(.71+curtainPower);
        gl_FragColor=vec4(rgb,clamp(.97*ribbon+glow*1.75,0.,1.));
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new T.Mesh(ribbon(bus), material)
  mesh.name = 'WinterTinsel'
  mesh.userData.trim = true
  mesh.raycast = () => {}
  return mesh
}
