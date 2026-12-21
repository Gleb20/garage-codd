import { poerTrim, trimMask } from './paintRain.js'
import { materialHooks } from './materialHooks.ts'
import * as T from 'three'

// Уровень детализации, доля отражения с учётом угла и яркость.
const coatings = {
  piano: ['0.0', '.096+.24*fresnel', '.62'],
  coach: ['0.0', '.19+.33*fresnel', '.89'],
  privacy: ['0.0', '.145+.22*fresnel', '.74'],
  tinted: ['0.32', '0.36+0.55*fresnel', '1.45'],
  vinyl: ['1.12', '(.103+.55*fresnel)*(1.-smoothstep(.21,.46,roughnessFactor))', '1.16'],
  plating: ['0.60', 'metalnessFactor*.58*(1.-smoothstep(.29,.64,roughnessFactor))', '1.33'],
}

// The filtered light probe stays static. Refresh opposing faces of the sharp
// reflection separately so moving facades don't trigger a PMREM on every frame.
export function reflections(gl, scene, models) {
  const hooks = materialHooks()
  const cube = new T.WebGLCubeRenderTarget(192, {
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const probe = new T.CubeCamera(0.19, 129, cube)
  probe.position.set(0, 1.3, 0)
  let frame = 0,
    stopped = false
  const uniform = { value: cube.texture }
  let stale = false
  const faces = [0, 4, 2, 4, 0, 4]
  function update(parked, full = false, visible = true, weather = false) {
    if (!visible) {
      stale = true
      return
    }
    if (parked && stopped && !full && !stale && !weather) return
    const shadows = gl.shadowMap.autoUpdate
    const shown = models.visible
    const rt = gl.getRenderTarget()
    try {
      gl.shadowMap.autoUpdate = false
      models.visible = false
      if ((parked && !weather) || full || stale) probe.update(gl, scene)
      else {
        const i = faces[frame++ % faces.length]
        // Three normally rebuilds all cube mip levels after each face.
        cube.texture.generateMipmaps = false
        gl.setRenderTarget(cube, i)
        gl.render(scene, probe.children[i])
        cube.texture.generateMipmaps = true
        gl.setRenderTarget(cube, i + 1)
        gl.render(scene, probe.children[i + 1])
      }
      stopped = parked
      stale = false
    } finally {
      cube.texture.generateMipmaps = true
      models.visible = shown
      gl.shadowMap.autoUpdate = shadows
      gl.setRenderTarget(rt)
    }
  }
  // Остекление MAN использует уже снятую карту освещения. При смене
  // времени суток меняется сама текстура, дополнительных проходов нет.
  const environment = {
    get value() {
      return scene.environment
    },
  }
  function apply(car, source = true) {
    return hooks.apply((capture) => {
      const materials = new Set()
      car.traverse((o) => {
        if (o.isMesh && o.material.isMeshStandardMaterial) materials.add(o.material)
      })
      for (const mat of materials) {
        const fixed = source === 'environment'
        let profile
        if (fixed) {
          if (mat.name === 'Privacy glass') profile = 'privacy'
          if (mat.name === 'MAN • Чёрный глянец') profile = 'piano'
          if (['MAN • Панорамное стекло', 'MAN • Стекло кабины'].includes(mat.name))
            profile = 'coach'
        } else if (/^Patrol|^Bumper/.test(mat.name)) profile = 'vinyl'
        else if (mat.name === 'Solar glass') profile = 'tinted'
        else if (mat.name === poerTrim) profile = 'vinylTrim'
        else if (/^Grille • bright|^Mirror silver|^Reflector|^Trim •/.test(mat.name))
          profile = 'plating'
        if (!profile || !capture(mat)) continue
        const trim = profile === 'vinylTrim'
        // Одна выборка той же кубической карты. Раздельные LOD и доли отражения.
        const [lod, coat, scale] = trim
          ? coatings.vinyl.map((v, i) => ' (coatedTrim ? ' + v + ' : ' + coatings.plating[i] + ')')
          : coatings[profile]
        mat.customProgramCacheKey = () => profile
        mat.onBeforeCompile = (shader) => {
          if (trim) trimMask(shader)
          shader.uniforms.streetReflection = fixed ? environment : uniform
          shader.fragmentShader =
            'uniform samplerCube streetReflection;\n' +
            shader.fragmentShader.replace(
              '#include <opaque_fragment>',
              `
          vec3 look=normalize(vViewPosition);
          vec3 reflectedDir=inverseTransformDirection(reflect(-look,normal),viewMatrix);
          float angle=1.-clamp(dot(normal,look),0.,1.);
          float fresnel=angle*angle*angle*angle;
          vec3 sharp=textureLod(streetReflection,reflectedDir,${lod}).rgb;
          ${fixed ? 'if(skyMix>0.) sharp=mix(sharp,textureLod(nightReflection,reflectedDir,0.).rgb,skyMix); sharp*=mix(vec3(1.),vec3(.88,.73,.60),amber); sharp=mix(sharp,min(sharp,vec3(.85))*vec3(.62,.72,.83),overcast);' : ''}
          float coat=${coat};
          outgoingLight=mix(outgoingLight,sharp*${scale},coat);
          #include <opaque_fragment>
        `,
            )
        }
        mat.needsUpdate = true
      }
    })
  }
  return {
    apply,
    get bindings() {
      return hooks.size
    },
    update,
    dispose() {
      hooks.restore()
      cube.dispose()
    },
  }
}
