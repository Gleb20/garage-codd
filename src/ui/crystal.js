// Узкая область 320² рисуется только при переключении сезона.
// Сворачиваем полярный угол в 1/12 круга. Ветви растут от ствола к краю.
export function crystal(canvas, amount, leaving) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false })
  if (!gl) return
  const program = gl.createProgram()
  function shader(type, source) {
    const part = gl.createShader(type)
    gl.shaderSource(part, source)
    gl.compileShader(part)
    gl.attachShader(program, part)
    gl.deleteShader(part)
  }
  shader(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){gl_Position=vec4(p,0.,1.);}')
  shader(
    gl.FRAGMENT_SHADER,
    `
    precision highp float;
    uniform float t, growth;
    float twig(vec2 p, vec2 a, vec2 dir, float l) {
      vec2 q = p-a;
      return length(q-dir*clamp(dot(q,dir),0.,l));
    }
    void main() {
      vec2 st = gl_FragCoord.xy / 160. - 1.;
      float r = length(st);
      float a = abs(mod(atan(st.x,st.y)+.523599+t*.14,1.047198)-.523599);
      vec2 p = vec2(cos(a),sin(a))*r;
      float v=.21+.68*growth;
      float d = twig(p,vec2(0.),vec2(1.,0.),v)-.013;
      d=min(d,twig(p,vec2(.12,0.),vec2(.5,.866),.12)-.01);
      for(int i=0; i<5; ++i) {
        float x=.22+.121*float(i);
        float l=clamp(1.38*(v-x),0.,min(x*.79,.39-.055*float(i)));
        vec2 axis=vec2(.5,.8660254);
        vec2 root=vec2(x,0.);
        float e=twig(p,root,axis,l)-.009;
        e=min(e,twig(p,root+axis*min(l,.085),vec2(1.,0.),clamp(l-.085,0.,.09))-.007);
        d=min(d,e+max(0.,x-v));
      }
      float flare=pow(max(0.,cos(r*8.-t*3.)),14.);
      float ice=1.-smoothstep(-.004,.008,d);
      float halo=exp(-max(d,0.)*32.)*(.25+.35*flare);
      vec3 color=mix(vec3(.32,.68,1.),vec3(.88,.98,1.),ice)+flare*.22;
      float opacity=clamp(ice+halo,0.,1.);
      gl_FragColor=vec4(color*opacity,opacity);
    }
  `,
  )
  gl.linkProgram(program)
  const points = gl.createBuffer()
  const dispose = () => {
    gl.deleteBuffer(points)
    gl.deleteProgram(program)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose()
    return
  }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, points)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const p = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(p)
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
  const growth = gl.getUniformLocation(program, 'growth')
  const time = gl.getUniformLocation(program, 't')
  let id,
    phase = 0
  const start = performance.now()
  function draw(now) {
    phase += (amount.current * 0.01 - phase) * 0.32
    gl.uniform1f(time, (now - start) / 1000)
    gl.uniform1f(growth, leaving ? 1 - phase : phase)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    canvas.hidden = false
    id = requestAnimationFrame(draw)
  }
  draw(start)
  return () => {
    cancelAnimationFrame(id)
    dispose()
  }
}
