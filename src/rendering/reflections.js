import { materialHooks } from './materialHooks.ts'
import * as T from 'three'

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
  function update(parked, full = false, visible = true) {
    if (!visible) {
      stale = true
      return
    }
    if (parked && stopped && !full && !stale) return
    const shadows = gl.shadowMap.autoUpdate
    const shown = models.visible
    const rt = gl.getRenderTarget()
    try {
      gl.shadowMap.autoUpdate = false
      models.visible = false
      if (parked || full || stale) probe.update(gl, scene)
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
  function apply(car) {
    return hooks.apply((capture) => {
      const materials = new Set()
      car.traverse((o) => {
        if (o.isMesh && o.material.isMeshStandardMaterial) materials.add(o.material)
      })
      for (const mat of materials) {
        const paint = /^Patrol|^Bumper/.test(mat.name)
        const glass = mat.name === 'Solar glass'
        const chrome = /^Grille • bright|^Mirror silver|^Reflector|^Trim •/.test(mat.name)
        if ((!paint && !glass && !chrome) || !capture(mat)) continue
        mat.customProgramCacheKey = () => (glass ? 'tinted' : paint ? 'vinyl' : 'plating')
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.streetReflection = uniform
          shader.fragmentShader =
            'uniform samplerCube streetReflection;\n' +
            shader.fragmentShader.replace(
              '#include <opaque_fragment>',
              `
          vec3 look=normalize(vViewPosition);
          vec3 reflectedDir=inverseTransformDirection(reflect(-look,normal),viewMatrix);
          float angle=1.-clamp(dot(normal,look),0.,1.);
          float fresnel=angle*angle*angle*angle;
          vec3 sharp=textureLod(streetReflection,reflectedDir,${glass ? '0.32' : paint ? '0.88' : '0.60'}).rgb;
          float coat=${glass ? '0.36+0.55*fresnel' : paint ? '(.145+.49*fresnel)*(1.-smoothstep(.32,.55,roughnessFactor))' : 'metalnessFactor*.58*(1.-smoothstep(.29,.64,roughnessFactor))'};
          outgoingLight=mix(outgoingLight,sharp*${glass ? '1.45' : paint ? '1.22' : '1.33'},coat);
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
