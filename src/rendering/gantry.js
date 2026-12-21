import {
  FramebufferTexture,
  MathUtils,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three'

// Проход вплотную к стальной стойке портала. В координатах экрана
// ширина не зависит от объектива, поворота телефона и сдвига кадра.
// Непрозрачная часть закрывает все четыре угла дольше шага Studio (90 мс).
const halfWidth = 2.36
const tilt = 0.12
const speed = 19.2
const feather = 0.32

export function gantry(scene, camera) {
  const lighting = new Vector3()
  const material = new ShaderMaterial({
    uniforms: { lighting: { value: lighting } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 p;
      void main(){
        p = position.xy;
        gl_Position = modelMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 lighting;
      varying vec2 p;
      float ridge(float d, float r) {
        return 1. - smoothstep(0., r, abs(d));
      }
      void main(){
        float x = p.x;
        float y = p.y + .08*x;
        float edge = 1. - smoothstep(${halfWidth - feather}, ${halfWidth}, abs(x));
        // Две полки, углублённая стенка и мягкие блики на сгибах.
        float face = smoothstep(-1.82,-1.62,x) - smoothstep(.70,1.08,x);
        float steel = .62 + .13*y - .25*face + .20*smoothstep(-1.5,.9,x);
        steel += .42*ridge(x + 1.9,.26) + .36*ridge(x - 1.24,.24);
        steel -= .16*ridge(x + 1.46,.34) + .16*ridge(x - .46,.5);
        // Стык листов и ряд утопленных креплений в расфокусе.
        float seam = y - .38;
        steel += face*(.095*ridge(seam-.05,.08) - .16*ridge(seam,.09));
        vec2 bolt = vec2(x+.76, mod(y+.03,.5)-.25);
        steel += .11*ridge(length(bolt-vec2(.02,.045)),.15) - .18*ridge(length(bolt),.14);
        vec3 day = mix(vec3(.39,.46,.54), vec3(.64,.42,.25), lighting.y);
        vec3 sky = mix(day*(1.-.44*lighting.z), vec3(.064,.094,.16), lighting.x);
        vec3 rim = vec3(.85,.53,.23) * (.52+.28*lighting.x+.33*lighting.y);
        // Световозвращающая полоса на внешнем ребре стойки.
        float strip = smoothstep(1.43,1.66,x) - smoothstep(1.78,1.99,x);
        vec3 color = sky * max(.08, steel) * (1.-.72*strip);
        color += rim * strip * (.78-.25*y);
        gl_FragColor = vec4(color, edge);
        #include <colorspace_fragment>
      }
    `,
  })
  const post = new Mesh(new PlaneGeometry(halfWidth * 2, 2), material)
  post.name = 'Опора портала'
  post.visible = false
  post.frustumCulled = false
  post.raycast = () => {}
  post.renderOrder = 1000
  post.matrixAutoUpdate = false
  post.matrix.makeShear(0, 0, tilt, 0, 0, 0)
  // Камеры отражений и тени не должны видеть передний план.
  const layer = 2
  const wasEnabled = camera.layers.isEnabled(layer)
  post.layers.set(layer)
  camera.layers.enable(layer)
  scene.add(post)
  const handover = matchShot(scene, camera, layer)
  function frame(offset, sample, exchange) {
    handover.frame(exchange ? offset : undefined)
    post.visible =
      !exchange && offset !== undefined && Math.abs(offset * speed) < 1 + tilt + halfWidth
    if (!post.visible) return
    post.matrix.setPosition(offset * speed, 0, 0)
    post.matrixWorldNeedsUpdate = true
    lighting.set(sample.dusk, sample.gold, sample.cover)
  }
  function dispose() {
    handover.dispose()
    post.removeFromParent()
    if (!wasEnabled) camera.layers.disable(layer)
    post.geometry.dispose()
    material.dispose()
  }
  return { frame, dispose }
}

// Два плана совпадают по позе героя. При переносе окружения смешиваем
// готовые цвета в течение 180 мс. Берём их с основного экрана в том же
// кадре, до его очистки браузером. Рендер мира и чтение на CPU не нужны.
function matchShot(scene, camera, layer) {
  const area = new Vector4()
  const last = { value: null }
  const fade = { value: 0 }
  const material = new ShaderMaterial({
    transparent: true,
    toneMapped: false,
    depthWrite: false,
    depthTest: false,
    uniforms: { last, fade },
    vertexShader: `
      varying vec2 st;
      uniform float fade;
      void main(){
        st=uv;
        gl_Position=vec4(position.xy * step(.0001,fade),0.,1.);
      }
    `,
    fragmentShader: `
      varying vec2 st;
      uniform float fade;
      uniform sampler2D last;
      void main(){gl_FragColor=vec4(texture2D(last,st).rgb,fade);}
    `,
  })
  const screen = new Mesh(new PlaneGeometry(2, 2), material)
  screen.name = 'Смена фона'
  screen.visible = false
  screen.layers.set(layer)
  screen.frustumCulled = false
  screen.raycast = () => {}
  screen.renderOrder = 1001
  scene.add(screen)
  function release() {
    last.value?.dispose()
    last.value = null
    screen.visible = false
  }
  let capture = false
  screen.onBeforeRender = (gl, _, view) => {
    if (view !== camera || gl.getRenderTarget()) return
    gl.getCurrentViewport(area)
    const image = last.value?.image
    if (image && (image.width !== area.z || image.height !== area.w)) {
      release()
      fade.value = 0
    }
    if (capture) {
      screen.visible = true
      last.value ??= new FramebufferTexture(area.z, area.w)
      gl.copyFramebufferToTexture(last.value)
    }
  }
  function frame(offset) {
    if (offset === undefined || offset < -0.09 || offset >= 0.18) {
      if (screen.visible) release()
      return
    }
    capture = offset < 0
    fade.value = capture ? 0 : 1 - MathUtils.smoothstep(offset, 0, 0.18)
    screen.visible = capture || !!last.value
  }
  function dispose() {
    release()
    screen.removeFromParent()
    material.dispose()
    screen.geometry.dispose()
  }
  return { frame, dispose }
}
