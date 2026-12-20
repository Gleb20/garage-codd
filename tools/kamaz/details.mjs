import sharp from 'sharp'
import { BufferGeometry, Float32BufferAttribute, PlaneGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Шкалы, пиктограммы и переплетения условны. Без шрифтов и исходных фотографий.
function dial(x, radius, angle) {
  const ticks = Array.from({ length: 51 }, (_, i) => {
    const y = radius - (i % 5 === 0 ? 16 : 9)
    return `<path transform="rotate(${i * 5.2 - 130})" d="M0 -${radius - 4}V-${y}" stroke="${i > 43 ? '#ee683a' : '#d7dbc9'}" stroke-width="${i % 5 === 0 ? 3 : 1.5}"/>`
  })
  return `<g transform="translate(${x} 83)">
    <circle r="${radius + 2}" fill="#101315" stroke="#484d4e" stroke-width="4"/>
    ${ticks.join('')}<path transform="rotate(${angle})" d="M-3 9L0 -${radius - 10}L3 9Z" fill="#ff6137"/>
    <circle r="7" fill="#454747"/><rect x="-23" y="24" width="46" height="12" rx="3" fill="#735925"/>
    </g>`
}

async function atlas() {
  const symbols = [
    'M9 10V22H24V10ZM12 14H20M12 18H20',
    'M9 17Q17 5 25 17L17 23ZM17 23L20 12',
    'M9 21L17 8L25 21Z',
    'M7 17H26M12 12L7 17L12 22M21 12L26 17L21 22',
    'M9 10V22Q26 16 9 10M17 11H25M18 16H26M17 21H25',
    'M9 9H24V23H9ZM13 9V23M20 9V23',
  ]
  const switches = Array.from({ length: 12 }, (_, i) => {
    const x = 10 + (i % 6) * 41,
      y = 252 + Math.floor(i / 6) * 44
    return `<g transform="translate(${x} ${y})"><rect width="34" height="37" rx="4" fill="${i === 2 ? '#b13920' : '#313639'}" stroke="#55595d"/><path d="${i === 8 ? symbols[0] : symbols[i % 6]}" fill="none" stroke="#bec2bd" stroke-width="2"/><path d="M12 30H22" stroke="${i % 3 ? '#747775' : '#e2af46'}" stroke-width="3"/></g>`
  })
  const svg = `<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg">
<defs>
<pattern id="key" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="14" height="13" rx="2" fill="#424549"/><path d="M3 4H7" stroke="#ccc"/></pattern>
<pattern id="cloth" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#575759"/><path d="M0 0H3V3H0Z M3 3H6V6H3Z" fill="#848383"/></pattern>
<pattern id="grill" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#757773"/><rect x="1" y="1" width="6" height="6" rx="1" fill="#252727"/></pattern>
<linearGradient id="shade"><stop stop-color="#161615" stop-opacity=".85"/><stop offset=".18" stop-opacity=".02"/><stop offset=".82" stop-opacity=".02"/><stop offset="1" stop-color="#161615" stop-opacity=".85"/></linearGradient>
</defs>
<rect width="512" height="512" fill="#121619"/>
${dial(99, 73, -112)}${dial(413, 73, -130)}
<rect x="190" y="45" width="132" height="58" rx="4" fill="#bd822b"/>
<path d="M200 60H296M200 72H269M200 87H240M280 87H308" stroke="#503520" stroke-width="6"/>
<path d="M193 25H318M193 128H318" stroke="#9e4832" stroke-width="9" stroke-dasharray="10 9"/>
<rect x="56" y="184" width="144" height="31" rx="3" fill="#355864"/>
<path d="M64 195H109M64 203H163" stroke="#9dbdb7" stroke-width="4"/>
<path d="M7 231H246" stroke="#45484b" stroke-width="10" stroke-dasharray="23 5"/>
${switches.join('')}
<path d="M22 378H236" stroke="#bb6f4f" stroke-width="12" stroke-dasharray="6 4"/>
<rect x="266" y="176" width="240" height="94" fill="url(#key)"/><rect x="322" y="257" width="84" height="12" fill="#424549"/>
<rect x="264" y="282" width="248" height="230" fill="url(#cloth)"/><rect x="264" y="282" width="248" height="230" fill="url(#shade)"/>
<path d="M278 282V512M498 282V512" stroke="#aaa49b" stroke-dasharray="4 4"/>
<rect y="408" width="256" height="104" fill="url(#grill)"/></svg>`
  return sharp(Buffer.from(svg)).removeAlpha().png().toBuffer()
}

export async function cabinDetails(w) {
  const texture = w.doc
    .createTexture('Instruments and cloth')
    .setMimeType('image/png')
    .setImage(await atlas())
  const material = w.surface('Interior details', 0.71).setBaseColorTexture(texture)
  const parts = new Map()
  function add(n, g, [x, y, width, height]) {
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (x + uv.getX(i) * width) / 512, (y + (1 - uv.getY(i)) * height) / 512)
    if (!parts.has(n)) parts.set(n, [])
    parts.get(n).push(g.toNonIndexed())
  }
  return {
    face(n, region, p, size, rx = 0, ry = 0) {
      add(
        n,
        new PlaneGeometry(...size)
          .rotateX(rx)
          .rotateY(ry)
          .translate(...p),
        region,
      )
    },
    insert(n, xyz, uv, index) {
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(xyz, 3))
      g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
      g.setIndex(index)
      g.computeVertexNormals()
      add(n, g, [270, 288, 236, 218])
    },
    flush() {
      for (const [n, batch] of parts) w.emit(n.getMesh(), mergeGeometries(batch), material)
    },
  }
}
