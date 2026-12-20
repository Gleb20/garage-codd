import * as T from 'three'
import { random } from '../world/surfaces.js'

// Только наружная плёнка и эмаль. В салоне и на оптике капель нет.
export const panels = new Set([
  'Patrol • gloss vinyl',
  'Canopy / green alloy',
  'Bumper • patrol wrap',
  'Zelenka.001',
  'Zelenka_CODD',
  'MAN • #51BC33',
  'Patrol • #51BC33',
])

// Направление уклона капли в RG. Края тайла сшиваются по модулю размера.
export function beads() {
  const size = 256
  const pixels = new Uint8Array(size * size * 2).fill(128)
  const r = random(185)
  for (let n = 0; n < 480; n++) {
    const x = r() * size,
      y = r() * size,
      radius = 1.05 + 1.85 * r() ** 2
    for (let j = Math.floor(y - radius); j <= y + radius; j++)
      for (let i = Math.floor(x - radius); i <= x + radius; i++) {
        const u = (i - x) / radius,
          v = (j - y) / radius
        const d2 = u * u + v * v
        if (d2 >= 1) continue
        const k = 2 * (((j + size) % size) * size + ((i + size) % size))
        const strength = Math.min(1, 5 * (1 - d2)) * 127
        pixels[k] = 128 + u * strength
        pixels[k + 1] = 128 + v * strength
      }
  }
  const map = new T.DataTexture(pixels, size, size, T.RGFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.needsUpdate = true
  return map
}

// Координаты в метрах детали. Капли остаются на месте при поворотах
// кузова и движении дверей, независимо от раскладки графики в атласе.
export function paintRain(shader, rain, map) {
  shader.uniforms.paintRain = rain
  shader.uniforms.paintBeads = map
  const varyings = 'varying vec3 vPanel, vPanelNormal, vPanelScale;\n'
  shader.vertexShader =
    varyings +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    vPanelScale=max(vec3(.00001),vec3(
      length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz)));
    vPanel=position*vPanelScale*1.9;
    vPanelNormal=normal/vPanelScale;
    `,
    )
  shader.fragmentShader =
    varyings +
    `
    uniform float paintRain;
    uniform sampler2D paintBeads;
    #ifndef USE_NORMALMAP_OBJECTSPACE
      uniform mat3 normalMatrix;
    #endif
    ` +
    shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `
      #include <normal_fragment_maps>
      if(paintRain>0.) {
        // Одна проекция по ведущей оси, чтобы капли не вытягивались вдоль дверей.
        vec3 n=abs(vPanelNormal);
        bool side=n.x>max(n.y,n.z), top=n.y>n.z;
        vec2 uv=side?vPanel.zy:(top?vPanel.xz:vPanel.xy);
        vec2 slope=texture2D(paintBeads,uv).rg*2.-vec2(256./255.);
        vec3 bump=side?vec3(0.,slope.yx):(top?vec3(slope.x,0.,slope.y):vec3(slope,0.));
        float up = (vec4(nonPerturbedNormal,0.)*viewMatrix).y;
        float film=paintRain*smoothstep(-.35,.27,up);
        normal=normalize(normal+film*1.1*(normalMatrix*(bump*vPanelScale)));
        roughnessFactor*=1.-film*(.27+.54*dot(slope,slope));
      }
      `,
    )
}
