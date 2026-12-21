import { Float32BufferAttribute } from 'three'
import { headwear, mannequin } from '../crew/form.ts'

// В тех же координатах головы, что у фуражки. Верх шапки ниже штатной
// тульи. Опушка, борода и усы двигаются вместе с головой, без новых костей.
function fur(loft, head, hat) {
  if (hat === 'tricorn') {
    // Поля и потёртости треуголки штатные. У бороды оставляем
    // десять сегментов, чтобы уложиться вместе с полями в 4000 граней.
    headwear(
      (joint, sides, rings, bend, map) => {
        // Три соседних ряда на загнутом крае образуют опушку шириной
        // около двух сантиметров. Сами поля повторяют штатный силуэт.
        loft(joint, sides, rings, bend, map, (angle, row, tone) =>
          sides === 48 && row >= 2 && row <= 4 ? 2 : tone,
        )
      },
      head,
      hat,
    )
    beard(loft, head, 10, 6)
    return
  }
  loft(head, 20, [
    [48, 97, 113, 1, 0],
    [84, 94, 110, 0, 0],
    [105, 80, 95, 4, 0],
    [123, 51, 60, 7, 0],
    [132, 20, 25, 9, 0],
  ])
  loft(
    head,
    24,
    [
      [13, 94, 109, 0, 2],
      [19, 103, 118, 0, 2],
      [41, 106, 122, 0, 2],
      [65, 103, 118, 0, 2],
      [73, 91, 107, 0, 2],
    ],
    (a) => 6 * Math.cos(a) + 2.5 * Math.sin(9 * a),
  )
  beard(loft, head, 22, 10)
}

function beard(loft, head, width, tips) {
  loft(
    head,
    width,
    [
      [-231, 15, 16, -142, 2],
      [-218, 41, 26, -136, 2],
      [-187, 69, 37, -121, 2],
      [-156, 80, 46, -104, 2],
      [-115, 91, 56, -84, 2],
      [-81, 93, 65, -60, 2],
      [-51, 89, 61, -46, 2],
      [-36, 76, 44, -50, 2],
    ],
    (a, row) => (row > 4 ? 20 * Math.sin(a) ** 2 : 0) + 5 * Math.sin(6 * a),
    (x, y, z) => [x, y, z + 4 * Math.sin(x * 0.17 + y * 0.022)],
  )
  for (const s of [-1, 1])
    loft(head, tips, [
      [-89, 7, 6, -132, 2, 60 * s],
      [-74, 20, 18, -124, 2, 45 * s],
      [-57, 29, 22, -115, 2, 30 * s],
      [-41, 23, 17, -110, 2, 22 * s],
      [-35, 10, 12, -103, 2, 14 * s],
    ])
}

// Два штатных прохода глубины и цвета сохраняют один слой даже на стыках
// рукавов и рукавиц. Ткань и вышивка заданы до скиннинга, в метрах от сустава.
function coat(driver, hat) {
  const [depth, figure] = driver.children
  const rider = hat === 'bicycle' || hat === 'motorcycle'
  const { geometry, bones } = rider
    ? { geometry: figure.geometry.clone(), bones: figure.skeleton.bones }
    : mannequin(hat, fur)
  const { skinIndex, position } = geometry.attributes
  const parts = bones.map(({ name }) => {
    if (name === 'Head') return 0
    if (name === 'Chest') return 1
    if (name.endsWith('Shoulder')) return 2
    if (name.endsWith('Elbow')) return 3
    if (name.endsWith('Hand')) return 4
    if (name.endsWith('Hip')) return 5
    if (name.endsWith('Knee')) return 6
    return 7
  })
  const garment = new Float32Array(position.count)
  for (let i = 0; i < position.count; i++) {
    const part = parts[skinIndex.getX(i)]
    garment[i] = part
    // Для шлемов, визоров, хвата, контакта с педалями и уже проверенных
    // зазоров вдоль бензобака и рамы оставляем исходный профиль водителя.
    if (rider) continue
    const y = position.getY(i)
    const size =
      part === 1 ? 1.07 : part === 2 || part === 3 ? 1.15 : part === 6 && y > 0.1 ? 1.17 : 1
    position.setX(i, position.getX(i) * size)
    position.setZ(i, position.getZ(i) * size)
  }
  if (!rider) geometry.computeVertexNormals()
  geometry.setAttribute('garment', new Float32BufferAttribute(garment, 1))
  const original = figure.geometry,
    summer = figure.material
  const winter = summer.clone()
  // Параметры шейдера остаются общими с экипажем. Скрытие и ночная
  // экспозиция продолжают работать, пока шуба надета.
  winter.uniforms = summer.uniforms
  if (hat !== 'cap') winter.defines = { [hat.toUpperCase()]: 1 }
  winter.vertexShader =
    'attribute float garment; varying vec4 cloth;\n' +
    summer.vertexShader.replace(
      '#include <begin_vertex>',
      'cloth=vec4(position,garment);\n#include <begin_vertex>',
    )
  winter.fragmentShader = `
    varying vec4 cloth;
    varying vec3 n,eye;
    varying float tint;
    uniform float fade,light;
    float band(float distance,float width) {
      float aa=max(.0004,fwidth(distance));
      return 1.-smoothstep(width-aa,width+aa,abs(distance));
    }
    void main(){
      vec3 N=normalize(n), V=normalize(eye);
      float edge=pow(1.-clamp(dot(N,V),0.,1.),2.6);
      float key=.5+.5*dot(N,normalize(vec3(-.44,.78,.45)));
      vec3 white=vec3(.90,1.12,1.26),blue=vec3(.012,.29,.87);
      vec3 fabric=blue;
      float y=cloth.y,part=cloth.w,fur=0.;
      // Ромбы и серебряные лучи по борту шубы, тулье и рукавам.
      float x=part<1.5?cloth.x:cloth.z;
      vec2 p=abs(fract(vec2(x,y)*13.)-.5);
      float thread=max(band(p.x+p.y-.32,.024),max(band(p.x,.021),band(p.y,.021))*step(max(p.x,p.y),.2));
      float stitch=1.-smoothstep(.17,.48,13.*max(fwidth(x),fwidth(y)));
      fabric=mix(fabric,white,.84*stitch*thread);
      if(part<.5){
        #if defined(MOTORCYCLE)
          // Тёмная маска визора и вентиляция не получают вышивку.
          float shell=smoothstep(.35,.8,tint);
          fabric=mix(vec3(.016,.054,.107),fabric,shell);
          fabric=mix(fabric,white,shell*max(band(y-.068,.008),band(y+.061,.006)));
        #elif defined(BICYCLE)
          float face=smoothstep(.59,.91,tint);
          fabric=mix(vec3(.011,.037,.086),fabric,smoothstep(.16,.33,tint));
          fabric=mix(fabric,white,face);
          if(tint<.54 && y>.039)fabric=mix(fabric,white,.84*band(y-.055,.008));
        #elif defined(TRICORN)
          // Верхний пояс и кромка трёх полей. Белые пряди используют тот же
          // материал, что и у водителя, с более тёмной тульей на просвет.
          float face=band(tint-1.,.04);
          fabric=mix(fabric*.67,vec3(.58,.8,.99),face);
          fur=smoothstep(1.08,1.35,tint);
        #else
          if(tint>.5) fabric=tint>1.5?white:vec3(.58,.8,.99);
          fur=step(1.5,tint);
        #endif
      }else if(part<1.5){
        fur=max(step(.48,y),band(y-.058,.022));
        if(cloth.z<0.)fur=max(fur,band(x,.022));
      }else if(part>2.5 && part<3.5){
        fur=step(.209,y);
      }else if(part>3.5 && part<4.5){
        fabric=vec3(.035,.46,.91);
      }else if(part>4.5){
        fabric=vec3(.012,.11,.32);
        if(part>6.5||part>5.5 && y>.15)fabric=vec3(.03,.065,.13);
        if(part>5.5 && part<6.5)fur=band(y-.15,.019);
      }
      float grain=sin(x*470.+sin(y*280.))*sin(y*590.);
      fabric=mix(fabric,white*(1.+.08*grain),fur);
      vec3 rgb=fabric*(.31+.93*key)+vec3(.44,.9,1.3)*edge;
      gl_FragColor=vec4(rgb*light,fade*(.80+.19*edge));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  depth.geometry = figure.geometry = geometry
  figure.material = winter
  return () => {
    depth.geometry = figure.geometry = original
    figure.material = summer
    geometry.dispose()
    winter.dispose()
  }
}

// При переходе в кадре могут быть сразу два водителя. Событие removed
// у корня предшествует освобождению скелета и материалов в mountVehicle.
export function crews({ vehicles }) {
  const active = new Map()
  function mount(id, car) {
    const driver = car.root.getObjectByName('Driver')
    if (!driver) return
    const reset = coat(driver, car.definition.seats.driver.hat)
    function remove() {
      active.delete(id)
      car.root.removeEventListener('removed', remove)
      reset()
    }
    active.set(id, { car, remove })
    car.root.addEventListener('removed', remove)
  }
  return {
    frame() {
      for (const [id, entry] of active) if (entry.car !== vehicles[id]) entry.remove()
      for (const id in vehicles) if (!active.has(id)) mount(id, vehicles[id])
    },
    dispose() {
      for (const entry of active.values()) entry.remove()
    },
  }
}
