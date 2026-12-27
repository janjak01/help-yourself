// Navigation, by Simon Regniault. MIT License.
//
// cube.js: an object that turns with the pages. A hollowed cube with a sphere in it, in three materials: points,
// contour lines, sections. Optional: navigation.js works without it.
//
// Nothing is loaded, nothing is modelled: the form is one formula (FORM), read by the graphics card.
//   1. the scan: for each pixel, a ray meets the form; its place, its depth, its normal;
//   2. the material: lines and edges are found in the scan; the points lie on the form and hide behind it.
// One drawing serves every view of a page. Nothing is drawn while nothing turns.

export const MATERIALS = ['points', 'contours', 'sections'];
const TURN = 90;            // degrees from one page to the next
const STEP = 1.5;           // degrees: the drawing changes by steps this small
const SIDE = 660;           // px: the drawing
const SCAN = 2 * SIDE;      // px: the scan, twice as fine, then averaged
const POINTS = 520000;      // points on the whole form; the lit ones only are drawn
const DARKEST = 0.8;        // the share of the points that shows in the darkest places
const WIDTH = 1.92 / 9;     // half of what the camera sees, at a distance of 1
const [YAW, PITCH] = [-30, 24];

// The form: a cube with round edges, minus a large ball, plus a small one.
const [EDGE, HOLLOW, BALL] = [0.07, 1.27, 0.66];
const FORM = `
  float form(vec3 p) {
    vec3 q = abs(p) - ${(1 - EDGE).toFixed(2)};
    float cube = length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - ${EDGE};
    float l = length(p);
    return min(max(cube, ${HOLLOW} - l), l - ${BALL});
  }
  vec3 normal(vec3 p) {
    vec2 e = vec2(0.0015, 0.0);
    return normalize(vec3(form(p + e.xyy) - form(p - e.xyy), form(p + e.yxy) - form(p - e.yxy), form(p + e.yyx) - form(p - e.yyx)));
  }`;
const form = (x, y, z) => {
  const [a, b, c] = [Math.abs(x) - 1 + EDGE, Math.abs(y) - 1 + EDGE, Math.abs(z) - 1 + EDGE];
  const l = Math.sqrt(x * x + y * y + z * z);
  const [d, e, f] = [Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)];
  const cube = Math.sqrt(d * d + e * e + f * f) + Math.min(Math.max(a, b, c), 0) - EDGE;
  return Math.min(Math.max(cube, HOLLOW - l), l - BALL);
};

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const FULL = `${HEAD}void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
const SCANNER = `${HEAD}
  uniform mat3 uBack;                    // from the camera to the object
  layout(location = 0) out vec4 place;   // x, y, z on the object, depth (0: nothing there)
  layout(location = 1) out vec4 side;    // the normal
  ${FORM}
  void main() {
    vec2 uv = gl_FragCoord.xy / ${SCAN}.0 * 2.0 - 1.0;
    vec3 from = uBack * vec3(0.0, 0.0, 9.0);
    vec3 way = uBack * normalize(vec3(uv * ${WIDTH * 9}, -9.0));
    float t = 6.8;
    bool met = false;
    for (int i = 0; i < 140; i++) {
      float d = form(from + way * t);
      if (d < 0.0004) { met = true; break; }
      t += d * 0.95;
      if (t > 11.3) break;
    }
    vec3 p = from + way * t;
    place = met ? vec4(p, t) : vec4(0.0);
    side = met ? vec4(normal(p), 1.0) : vec4(0.0);
  }`;
const LINES = `${HEAD}
  uniform sampler2D uPlace, uSide;
  uniform mat3 uBack;
  uniform int uMaterial;
  out vec4 color;
  const ivec2 LAST = ivec2(${SCAN - 1});
  vec4 place(ivec2 at) { return texelFetch(uPlace, clamp(at, ivec2(0), LAST), 0); }
  vec4 side(ivec2 at) { return texelFetch(uSide, clamp(at, ivec2(0), LAST), 0); }

  bool isEdge(ivec2 at) {
    // An outline: the depth jumps.
    float near = 1e3, far = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      float t = place(at + ivec2(i, j)).w;
      if (t == 0.0) t = 12.0;
      near = min(near, t); far = max(far, t);
    }
    if (far - near > 0.16) return true;
    // A crease: the normal turns.
    vec4 n = side(at);
    if (n.w == 0.0) return false;
    for (int k = 1; k <= 2; k++) {
      vec4 a = side(at - ivec2(k, 0)), b = side(at + ivec2(0, k));
      if (a.w > 0.0 && dot(a.xyz, n.xyz) < 0.8) return true;
      if (b.w > 0.0 && dot(b.xyz, n.xyz) < 0.8) return true;
    }
    return false;
  }
  // Lines at every whole value of u, w pixels wide on each side.
  float cuts(float u, float left, float right, float down, float up, float w) {
    float slope = length(vec2(right - left, up - down) * 0.5);
    return slope < 0.35 ? clamp(w + 0.5 - abs(u - round(u)) / max(slope, 1e-5), 0.0, 1.0) : 0.0;
  }
  float ink(ivec2 at) {
    bool edges = isEdge(at) || isEdge(at - ivec2(1, 0)) || isEdge(at + ivec2(0, 1)) || isEdge(at + ivec2(-1, 1));
    float edge = edges ? 1.0 : 0.0;
    vec4 p = place(at);
    float lines = 0.0;
    if (p.w > 0.0) {
      vec3 l = place(at - ivec2(1, 0)).xyz, r = place(at + ivec2(1, 0)).xyz, d = place(at - ivec2(0, 1)).xyz, u = place(at + ivec2(0, 1)).xyz;
      vec3 n = side(at).xyz;
      if (uMaterial == 1) {
        const vec3 up = vec3(0.30, 1.0, 0.18) / 0.052;
        float lit = clamp(dot(n * uBack, normalize(vec3(-0.55, 0.62, 0.56))), 0.0, 1.0);
        lines = cuts(dot(p.xyz, up), dot(l, up), dot(r, up), dot(d, up), dot(u, up), 1.35) * (0.27 + 0.73 * pow(lit, 1.1));
      } else for (int i = 0; i < 3; i++) if (abs(n[i]) < 0.985) {
        const float s = 0.1426;
        lines = max(lines, 0.75 * cuts(p[i] / s - 0.5, l[i] / s, r[i] / s, d[i] / s, u[i] / s, 1.0));
      }
    }
    return max(lines, uMaterial == 1 ? 0.55 * edge : edge);
  }
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy) * 2;
    float a = 0.25 * (ink(at) + ink(at + ivec2(1, 0)) + ink(at + ivec2(0, 1)) + ink(at + ivec2(1, 1)));
    color = vec4(uMaterial == 1 ? vec3(0.902, 0.902, 0.882) : vec3(0.094), 1.0) * a;
  }`;
const POINT = `${HEAD}
  in vec4 aPoint;        // its place on the form, and its rank: the lowest show first
  uniform sampler2D uPlace;
  uniform mat3 uBack;
  ${FORM}
  void main() {
    vec3 p = aPoint.xyz * uBack;
    float deep = 9.0 - p.z;
    vec2 at = p.xy / deep / ${WIDTH};
    float met = texelFetch(uPlace, ivec2((at * 0.5 + 0.5) * ${SCAN}.0), 0).w;
    float lit = clamp(dot(normal(aPoint.xyz) * uBack, normalize(vec3(-0.55, 0.62, 0.56))), 0.0, 1.0);
    float l = length(aPoint.xyz);
    float dark = clamp(0.86 - 0.92 * pow(lit, 0.8) + (l > 1.2 && l < 1.3 ? 0.22 : 0.0), 0.035, 0.8);
    bool seen = met > 0.0 && length(vec3(p.xy, deep)) < met + 0.03 && aPoint.w < dark;
    gl_Position = seen ? vec4(at, 0.0, 1.0) : vec4(2.0, 2.0, 0.0, 1.0);
    gl_PointSize = 3.0;
  }`;
const GRAIN = `${HEAD}
  out vec4 color;
  void main() { color = vec4(vec3(0.094), 1.0) * clamp(1.075 - length(gl_PointCoord - 0.5) * 3.0, 0.0, 1.0); }`;

/** The points of the form, spread evenly over it, in a random order. Found once for the page, a few thousandths of a
    second at a time: the page never waits for them, the cube comes out of the paper as they are found. */
const cloud = { points: null, found: 0, next: null };
function sow(budget) {
  const kept = Math.round(POINTS * DARKEST);
  if (!cloud.points) {
    cloud.points = new Float32Array(4 * kept);
    let seed = 2;
    cloud.next = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const { points, next } = cloud;
  const end = performance.now() + budget;
  let k = cloud.found;
  for (let tries = 0; k < kept; tries += 1) {
    if (tries % 256 === 0 && performance.now() > end) break;
    let [x, y, z] = [2.1 * next() - 1.05, 2.1 * next() - 1.05, 2.1 * next() - 1.05];
    let d = form(x, y, z);
    if (Math.abs(d) > 0.03) continue;
    for (let pass = 0; pass < 3; pass += 1) {   // brought onto the surface
      const [a, b, c] = [form(x + 0.002, y, z) - form(x - 0.002, y, z), form(x, y + 0.002, z) - form(x, y - 0.002, z), form(x, y, z + 0.002) - form(x, y, z - 0.002)];
      const long = Math.hypot(a, b, c) + 1e-9;
      x -= d * a / long; y -= d * b / long; z -= d * c / long;
      d = form(x, y, z);
    }
    if (Math.abs(d) > 0.003) continue;
    // The rank is drawn, not counted: a cloud half found already has all its greys, only lighter.
    points.set([x, y, z, DARKEST * next()], 4 * k);
    k += 1;
  }
  cloud.found = k;
  return k === kept;
}

let shared = null;
function studio() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('cube: this browser cannot draw it');
  const program = (vertex, fragment) => {
    const made = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
    }
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(`cube: ${gl.getProgramInfoLog(made)}`);
    return new Proxy({ made }, { get: (kept, name) => (kept[name] ??= gl.getUniformLocation(made, name)) });
  };
  const [scan, lines, points] = [program(FULL, SCANNER), program(FULL, LINES), program(POINT, GRAIN)];
  const sheet = () => {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, SCAN, SCAN);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return made;
  };
  const sheets = [sheet(), sheet()];
  const frame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  sheets.forEach((made, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, made, 0));
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  sheets.forEach((made, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, made); });
  const none = gl.createVertexArray();
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let sown = null;       // the points, in the memory of the card
  let held = 0;          // how many of them
  const dust = () => {
    if (!sown) {
      sown = gl.createVertexArray();
      gl.bindVertexArray(sown);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, cloud.points.byteLength, gl.STATIC_DRAW);
      const place = gl.getAttribLocation(points.made, 'aPoint');
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, 4, gl.FLOAT, false, 0, 0);
      dust.buffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, dust.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 16 * held, cloud.points, 4 * held, 4 * (cloud.found - held));
    held = cloud.found;
  };
  // While points are being found, those who show the cube are told to draw it again.
  const watchers = new Set();
  // (Not at each frame: every drawing costs, a tenth more points is the least one can see.)
  let work = 0;
  let last = 0;
  const grow = () => {
    const all = sow(5);
    work = all || !watchers.size ? 0 : requestAnimationFrame(grow);
    if (!all && cloud.found < 1.1 * last + 4000) return;
    last = cloud.found;
    drawn = '';
    watchers.forEach((again) => again());
  };

  let scanned = null;
  let back = null;
  let drawn = '';
  return {
    canvas,
    watch(again) { watchers.add(again); if (!work && cloud.found < POINTS * DARKEST - 1) work = requestAnimationFrame(grow); },
    unwatch(again) { watchers.delete(again); },
    hold(yes) {
      cancelAnimationFrame(work);
      work = !yes && watchers.size && cloud.found < POINTS * DARKEST - 1 ? requestAnimationFrame(grow) : 0;
    },
    get lost() { return gl.isContextLost(); },
    /** The cube at a step of its turn, in a material: the canvas above. */
    draw(step, material) {
      if (drawn === `${step} ${material}`) return;
      drawn = `${step} ${material}`;
      gl.disable(gl.BLEND);
      if (scanned !== step) {
        scanned = step;
        const [yaw, pitch] = [(YAW - STEP * step) * Math.PI / 180, PITCH * Math.PI / 180];
        const [c, s, C, S] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
        back = [c, 0, s, s * S, C, -c * S, -s * C, S, c * C];   // column by column
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        gl.viewport(0, 0, SCAN, SCAN);
        gl.bindVertexArray(none);
        gl.useProgram(scan.made);
        gl.uniformMatrix3fv(scan.uBack, false, back);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, SIDE, SIDE);
      const p = material ? lines : points;
      gl.useProgram(p.made);
      gl.uniform1i(p.uPlace, 0);
      gl.uniformMatrix3fv(p.uBack, false, back);
      if (material) {
        gl.uniform1i(p.uSide, 1);
        gl.uniform1i(p.uMaterial, material);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!cloud.found) return;
        if (held < cloud.found) dust();
        gl.bindVertexArray(sown);
        gl.enable(gl.BLEND);
        gl.drawArrays(gl.POINTS, 0, held);
        gl.bindVertexArray(none);
      }
    },
    close: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

/**
 * Puts the cube in `element` (a square, laid over the pages). turn(at, spans) shows it at the place `at` between the
 * pages (0, 0.4, 1…; any number, for pages in a loop: a quarter turn for each). `spans`: for each page, where its left and right edges cut the square, from 0 to 1.
 */
export function startCube(element) {
  if (!shared || shared.lost) shared = { ...studio(), users: 0 };
  const mine = shared;
  mine.users += 1;
  const canvas = document.createElement('canvas');
  canvas.className = 'cube__drawing';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = canvas.height = SIDE;
  element.append(canvas);
  const ctx = canvas.getContext('2d');
  let shown = '';
  let asked = null;
  const again = () => { if (asked && asked[1].some(([left, right], i) => i % MATERIALS.length === 0 && right > 0 && left < 1)) { shown = ''; turn(...asked); } };
  const turn = (at, spans) => {
      asked = [at, spans];
      const step = Math.round(at * TURN / STEP);
      const parts = spans.map(([left, right], i) => [i, Math.max(0, left) * SIDE, Math.min(1, right) * SIDE]).filter(([, left, right]) => right > left);
      const now = `${step} ${parts}`;
      if (now === shown) return;
      shown = now;
      ctx.clearRect(0, 0, SIDE, SIDE);
      for (const [i, left, right] of parts) {
        mine.draw(step, i % MATERIALS.length);
        ctx.drawImage(mine.canvas, left, 0, right - left, SIDE, left, 0, right - left, SIDE);
      }
  };
  mine.watch(again);
  return {
    turn,
    /** While the points are still being found: waits, or goes on. */
    rest: () => mine.hold(true),
    wake: () => mine.hold(false),
    stop() {
      canvas.remove();
      mine.unwatch(again);
      mine.users -= 1;
      if (mine.users) return;
      mine.close();
      if (shared === mine) shared = null;
    },
  };
}
