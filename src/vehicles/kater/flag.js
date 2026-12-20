import { MeshDepthMaterial, RGBADepthPacking, Vector2 } from 'three'

// Координаты всех трёх полос в системе мачты. Восстанавливаем плоскую
// выкройку по столбцам GLB, чтобы не складывать старые и новые волны.
const cloth = /* glsl */ `
uniform vec2 flagWind;
vec3 flagPoint(vec3 p) {
  float u = clamp((p.z - .661) / .767, 0., 1.);
  float h = p.y + .073 * sin(3.12 * u);
  float v = (h - 3.613) / .495;
  float speed = flagWind.x;
  float phase = flagWind.y;
  float a = 7.3 * u - phase + .65 * v;
  float b = 13.6 * u - 1.57 * phase - .9 * v;
  float wave = (.073 * sin(a) + .032 * sin(b)) * (.34 + .66 * speed);
  float sag = mix(.29, .045, speed) * u;
  return vec3(-.098 + u * wave,
              h - u * (sag + .024 * cos(a) + .012 * sin(b)),
              .661 + u * (.767 - .071 * (1. - speed) * u));
}
`

export function flag(scene) {
  const wind = { value: new Vector2() }
  const stripes = scene.getObjectByName('Flag').children
  function deform(shader) {
    shader.uniforms.flagWind = wind
    shader.vertexShader =
      cloth +
      shader.vertexShader
        .replace('#include <begin_vertex>', 'vec3 transformed = flagPoint(position);')
        .replace(
          '#include <beginnormal_vertex>',
          `
        vec3 along = flagPoint(position + vec3(0.,0.,.002)) - flagPoint(position - vec3(0.,0.,.002));
        vec3 across = flagPoint(position + vec3(0.,.002,0.)) - flagPoint(position - vec3(0.,.002,0.));
        vec3 objectNormal = normalize(cross(along, across));
      `,
        )
  }
  for (const stripe of stripes) {
    // Полимер белой полосы используется также корпусом и кранцами.
    stripe.material = stripe.material.clone()
    stripe.material.onBeforeCompile = deform
    stripe.material.customProgramCacheKey = () => 'kater-flag'
    stripe.geometry.boundingSphere.radius += 0.35
  }
  return {
    mount() {
      const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
      depth.onBeforeCompile = deform
      depth.customProgramCacheKey = () => 'kater-flag-depth'
      for (const stripe of stripes) stripe.customDepthMaterial = depth
      return () => {
        for (const stripe of stripes) stripe.customDepthMaterial = undefined
        depth.dispose()
      }
    },
    update({ speed, distance, clock }, reduced) {
      // Фаза от пройденного пути непрерывна при разгоне и торможении.
      wind.value.set(Math.min(1, speed / 5.5), reduced ? 0 : clock * 2.2 + distance * 1.85)
    },
  }
}
