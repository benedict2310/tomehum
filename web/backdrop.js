// Lamplight in a dark room, as behind the Mac app. It stays dim where the text is.

const SOURCE = `#version 300 es
precision highp float;
uniform vec2 size; uniform float time, level, pull;
out vec4 shade;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float drift(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float smoke(vec2 p) { return .55 * drift(p) + .3 * drift(p * 2.1 + 7.) + .15 * drift(p * 4.3 + 19.); }
void main() {
  vec2 uv = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size, p = uv * size / size.y;
  float t = time * .018;
  vec3 color = mix(vec3(.020, .019, .022), vec3(.011, .011, .013), uv.y);
  float haze = smoke(p * 1.5 + vec2(t, -t * .6) + 1.2 * smoke(p * 1.1 - t * .5));
  float lamp = exp(-3.52 * dot(uv - vec2(.12, -.05), uv - vec2(.12, -.05)));
  color += vec3(.017, .012, .009) * lamp * (.6 + .4 * haze) + vec3(.003, .004, .006) * (1. - lamp) * haze;
  float foot = level * exp(-(1. - uv.y) * 6.5);
  color += vec3(.026, .015, .010) * foot * (.6 + .5 * smoke(vec2(p.x * 1.8 - t * 3., t * 5.)));
  color += pull * vec3(.10, .045, .02) * exp(-5. * dot(uv - .5, uv - .5));
  for (int i = 0; i < 14; i++) {
    float n = float(i), r = fract(sin(n * 12.99 + 1.3) * 437.58), s = fract(sin(n * 78.23 + 4.1) * 437.58);
    vec2 at = fract(vec2(r + .13 * sin(time * .035 * (1. + s) + n), s - time * .035 * (.12 + .2 * r)));
    float shown = (.5 + .5 * sin(time * .3 + n * 2.4)) * sin(at.y * 3.14159) * (.03 + .12 * exp(-2.5 * dot(at, at)));
    float d = length((uv - at) * size / size.y) * 700. / (3. + 3. * r);
    color += vec3(.95, .74, .50) * shown * exp(-d * d * 1.6);
  }
  shade = vec4(pow(color, vec3(1. / 2.2)) + (hash(gl_FragCoord.xy) - .5) / 255., 1);
}`;

/** Draws on `canvas` for as long as the page is seen. `mood` says how loud the voice is and whether a file hovers. */
export function light(canvas, mood) {
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }'], [gl.FRAGMENT_SHADER, SOURCE]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  const [size, time, level, pull] = ['size', 'time', 'level', 'pull'].map((n) => gl.getUniformLocation(program, n));
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let last = 0;
  let loud = 0;
  let over = 0;
  const draw = (now) => {
    requestAnimationFrame(draw);
    // It drifts slowly, so 30 frames a second are plenty.
    if (now - last < 32) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    const [w, h] = [Math.ceil(innerWidth / 2), Math.ceil(innerHeight / 2)];
    const fresh = canvas.width !== w || canvas.height !== h;
    if (still.matches && !fresh && last) return;
    last = now;
    if (fresh) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(size, w, h);
    }
    const want = still.matches ? { level: 0, over: 0 } : mood();
    loud += (want.level - loud) * (1 - Math.exp(-(want.level > loud ? 9 : 2.5) * dt));
    over += (want.over - over) * (1 - Math.exp(-9 * dt));
    gl.uniform1f(time, still.matches ? 0 : now / 1000);
    gl.uniform1f(level, loud);
    gl.uniform1f(pull, over);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    document.documentElement.style.setProperty('--level', loud.toFixed(3));
  };
  requestAnimationFrame(draw);
}
