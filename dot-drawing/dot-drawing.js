// Dot Drawing, by Simon Regniault. MIT License.
//
// dot-drawing.js: a drawing made of fine points. The mouse or a finger brushes them away and they come softly
// back. A press makes them all fall to the ground, then the drawing gets up again. Another image can take its place:
// the same points go and draw it.
//
// Each point is a small weight on a spring (move, below); the graphics card only draws them.

import { openImage, stipple } from './stipple.js';

// The motion. Seconds, and shares of the height of the drawing.
const GROUND = 1.35;            // from the press to the way back
const REACH = 0.17;             // how wide the brush is
const WEIGHT = 4.2;             // the fall
const HEAP = 0.13;              // how high the heap is
const SPRING = [11, 9];         // the pull of a point toward its place: at least, and by chance on top
const BRAKE = 5.4;

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const PRESS = 8;                // px: past this, a press was a brush

const VERTEX = `
  attribute vec3 aPoint;    // x, y, how much it shows
  attribute float aSize;
  uniform vec2 uSize;
  uniform float uRatio, uTime, uSway;
  varying float vRadius;
  void main() {
    float x = aPoint.x + sin(uTime * 1.1 + aPoint.y / 50.0) * uSway;   // it breathes
    gl_Position = vec4(x / uSize.x * 2.0 - 1.0, 1.0 - aPoint.y / uSize.y * 2.0, 0.0, 1.0);
    vRadius = aSize * aPoint.z * uRatio;
    if (aPoint.z < 0.05) gl_Position = vec4(2.0);
    gl_PointSize = ceil(2.0 * vRadius) + 2.0;
  }`;
const FRAGMENT = `
  precision mediump float;
  uniform vec3 uColor;
  varying float vRadius;
  void main() {
    float far = length(gl_PointCoord - 0.5) * (ceil(2.0 * vRadius) + 2.0);
    gl_FragColor = vec4(uColor, 1.0) * clamp(vRadius + 0.5 - far, 0.0, 1.0);
  }`;

export function startDotDrawing(element, { draw, grain = 0, density = 1, darkness = 1, background = 'auto', press = true, ground = GROUND } = {}) {
  const picture = element.querySelector('img');
  const life = new AbortController();
  const on = (target, type, fn, options) => target.addEventListener(type, fn, { ...options, signal: life.signal });
  const canvas = document.createElement('canvas');
  canvas.className = 'dot-drawing__points';
  canvas.setAttribute('aria-hidden', 'true');
  element.append(canvas);
  element.classList.add('is-running');
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: true });

  let image = draw || null;   // what is drawn: a function that gives points, or a canvas
  let asked = 0;              // the last image asked for wins
  let size = null;            // width, height, ratio
  let color = [0, 0, 0];
  let near = false;
  let frame = 0;
  let last = 0;
  let time = 0;
  let mode = 'form';          // 'form': to its place; 'fall': to the ground
  let since = 0;              // seconds in this mode
  let calm = true;            // every point is at rest
  let held = false;           // rest() was called: nothing is computed nor drawn
  let home = null;            // gather(): where the points left from, and how long they take
  let whole = null;           // tells who waits that the drawing is whole again
  const hand = { x: 0, y: 0, lastX: 0, lastY: 0, over: false };

  /* ---------- The points ---------- */

  let count = 0;       // points in memory: as many as the richest of the images shown
  let drawn = 0;       // those of the image shown now
  let homes = null;    // their places
  let p = null;        // x, y, how much it shows: what the graphics card reads
  let v = null;        // speeds
  let chance = null;   // two numbers of one's own
  // The finer the points, the closer they are: the blacks stay as dense.
  const thin = 1 / Math.sqrt(2 * density);
  const fine = () => Math.min(1, Math.max(0, (size.height - 213) / 293));   // 0 in a small frame, 1 in a large one

  const read = () => {
    const { width, height } = size;
    const list = typeof image === 'function' ? image(width, height, 2 * density)
      : stipple(image, { width, height, grain: grain || (1.16 + 0.24 * fine()) * thin, many: 2 * density, darkness, background });
    // In a random order: when an image has more points than another, they come and go everywhere at once.
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };

  // New places for the points: [x, y], and a size if they do not all have the same. moved: they travel there; otherwise they are there at once.
  const settle = (list, moved) => {
    drawn = list.length;
    const n = Math.max(drawn, moved ? count : 0);
    const before = { p, v, chance, count };
    if (n !== count || !p) {
      count = n;
      p = new Float32Array(3 * n);
      v = new Float32Array(2 * n);
      chance = new Float32Array(2 * n).map(() => Math.random());
    }
    homes = new Float32Array(2 * n);
    for (let i = 0; i < n; i += 1) {
      const [x, y] = list[i % drawn];
      homes[2 * i] = x;
      homes[2 * i + 1] = y;
      if (!moved || !before.count) {
        p.set([x, y, i < drawn ? 1 : 0], 3 * i);
        v.fill(0, 2 * i, 2 * i + 2);
      } else if (p !== before.p) {      // (more points than before: the new ones start from the old ones, unseen)
        const k = i % before.count;
        p.set([before.p[3 * k], before.p[3 * k + 1], i < before.count ? before.p[3 * k + 2] : 0], 3 * i);
        if (i < before.count) { v.set(before.v.subarray(2 * k, 2 * k + 2), 2 * i); chance.set(before.chance.subarray(2 * k, 2 * k + 2), 2 * i); }
      }
    }
    if (gl) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[1]);
      const radius = (0.5 + 0.16 * fine()) * thin;
      gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: n }, (_, i) => radius * (list[i % drawn][2] ?? 1) * (0.8 + 0.4 * chance[2 * i + 1])), gl.STATIC_DRAW);
    }
    enter('form');
    calm = !moved;
    load();
  };

  const enter = (next) => { mode = next; since = 0; calm = false; };
  const tell = () => { const done = whole; whole = null; done?.(); };
  const waited = () => { tell(); return new Promise((done) => { whole = done; }); };

  const move = (dt) => {
    const { width, height } = size;
    const reach = height * REACH;
    const ux = hand.over ? (hand.x - hand.lastX) / dt : 0;
    const uy = hand.over ? (hand.y - hand.lastY) / dt : 0;
    hand.lastX = hand.x;
    hand.lastY = hand.y;
    const speed = Math.hypot(ux, uy);
    const brushes = speed > 20;
    if (calm && !brushes) return;
    if (mode === 'home') {
      const k = Math.min(1, since / home.time);
      const e = 1 - (1 - k) ** 3;
      for (let i = 0; i < count; i += 1) {
        const [a, b] = [2 * i, 3 * i];
        p[b] = home.p[b] + (homes[a] - home.p[b]) * e;
        p[b + 1] = home.p[b + 1] + (homes[a + 1] - home.p[b + 1]) * e;
        p[b + 2] = home.p[b + 2] + ((i < drawn ? 1 : 0) - home.p[b + 2]) * e;
      }
      if (k === 1) { v.fill(0); mode = 'form'; calm = true; tell(); }
      load();
      return;
    }
    let energy = 0;
    for (let i = 0; i < count; i += 1) {
      const [a, b] = [2 * i, 3 * i];
      const late = chance[a];
      const own = chance[a + 1];
      const [hx, hy] = [homes[a], homes[a + 1]];
      if (mode === 'fall') {
        // The lowest first, each a little early or late, down to a heap.
        if (since <= late * 0.35 + (1 - hy / height) * 0.35) continue;
        const x = width / 2 + (hx - width / 2) * 1.02;
        const floor = height - 2 - own ** 1.7 * height * HEAP * Math.exp(-((x - width * 0.47) ** 2) / (width * width * 0.05));
        v[a + 1] += height * WEIGHT * dt;
        v[a] = v[a] * 0.985 + (Math.random() - 0.5) * height * 0.25 * dt;
        p[b] += v[a] * dt;
        p[b + 1] += v[a + 1] * dt;
        if (p[b + 1] > floor) { p[b + 1] = floor; v[a] = v[a + 1] = 0; }
        continue;
      }
      if (since < late * 0.45) continue;
      const pull = SPRING[0] + late * SPRING[1];
      v[a] += ((hx - p[b]) * pull - v[a] * BRAKE) * dt;
      v[a + 1] += ((hy - p[b + 1]) * pull - v[a + 1] * BRAKE) * dt;
      if (brushes) {
        const [dx, dy] = [p[b] - hand.x, p[b + 1] - hand.y];
        const far = Math.hypot(dx, dy);
        if (far < reach) {
          const push = (1 - far / reach) * dt * 9 * (0.4 + own);
          v[a] += (ux * 0.9 + dx / (far + 1) * speed * 0.45) * push;
          v[a + 1] += (uy * 0.9 + dy / (far + 1) * speed * 0.45 - speed * 0.35 * late) * push;
        }
      }
      p[b] += v[a] * dt;
      p[b + 1] += v[a + 1] * dt;
      const wanted = i < drawn ? 1 : 0;
      p[b + 2] += (wanted - p[b + 2]) * Math.min(1, dt * 4);
      energy += Math.abs(v[a]) + Math.abs(v[a + 1]) + Math.abs(wanted - p[b + 2]);
    }
    calm = mode === 'form' && since > 1 && energy < 0.02 * count;
    if (calm) tell();
    load();
  };

  /* ---------- The graphics card ---------- */

  let at = {};
  let buffers = [];
  const setUp = () => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`dot drawing: ${gl.getProgramInfoLog(program)}`);
    gl.useProgram(program);
    at = Object.fromEntries(['uSize', 'uRatio', 'uTime', 'uSway', 'uColor'].map((name) => [name, gl.getUniformLocation(program, name)]));
    buffers = ['aPoint', 'aSize'].map((name, i) => {
      const buffer = gl.createBuffer();
      const place = gl.getAttribLocation(program, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, i ? 1 : 3, gl.FLOAT, false, 0, 0);
      return buffer;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };
  const load = () => {
    if (!gl) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, p, gl.DYNAMIC_DRAW);
  };
  const render = () => {
    if (!gl) return still();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(at.uSize, size.width, size.height);
    gl.uniform1f(at.uRatio, size.ratio);
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uSway, REDUCED.matches ? 0 : 0.35);
    gl.uniform3f(at.uColor, ...color);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, count);
  };
  // No WebGL: the same points, still.
  const still = () => {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(size.ratio, 0, 0, size.ratio, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.fillStyle = getComputedStyle(canvas).color;
    for (let i = 0; i < drawn; i += 1) ctx.fillRect(homes[2 * i] - 0.5 * thin, homes[2 * i + 1] - 0.5 * thin, 1.1 * thin, 1.1 * thin);
  };

  const measure = () => {
    const width = element.clientWidth;
    const height = element.clientHeight;
    if (!width || !height) return false;
    const ratio = Math.min(2, devicePixelRatio || 1);
    size = { width, height, ratio };
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    color = rgb(getComputedStyle(canvas).color);
    return true;
  };
  const build = () => {
    if (!image || gl?.isContextLost() || !measure()) return;
    settle(read(), false);
    render();
    wake();
  };

  /* ---------- Time ---------- */

  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(1 / 30, Math.max(0.001, (now - last) / 1000));
    last = now;
    time += dt;
    since += dt;
    if (mode === 'fall' && since >= ground) enter('form');
    move(dt);
    render();
  };
  // Nothing runs off screen, in a hidden tab, or with reduced motion.
  const wake = () => {
    const go = near && !held && gl && count && !document.hidden && !REDUCED.matches && !gl.isContextLost();
    if (go && !frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else if (!go && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
  const collapse = () => {
    if (mode === 'fall' || !frame) return Promise.resolve();
    enter('fall');
    return waited();
  };
  const gather = (time = 0.4) => {
    if (calm || !p || !frame) return Promise.resolve();
    home = { p: p.slice(), time };
    enter('home');
    return waited();
  };

  const use = async (source) => {
    asked += 1;
    const mine = asked;
    const opened = await openImage(source);
    if (mine !== asked || life.signal.aborted) return;
    const before = image;
    image = opened;
    if (!size && !measure()) return;
    const list = read();
    if (!list.length) {
      image = before;
      throw Object.assign(new Error('dot drawing: nothing to draw in this image'), { reason: 'empty' });
    }
    if (gl?.isContextLost()) return;
    settle(list, count > 0 && !!gl && !REDUCED.matches);
    render();
    wake();
  };

  /* ---------- The hand ---------- */

  const follow = (event, enters) => {
    const box = canvas.getBoundingClientRect();
    hand.x = event.clientX - box.left;
    hand.y = event.clientY - box.top;
    if (enters || !hand.over) { hand.lastX = hand.x; hand.lastY = hand.y; }
    hand.over = true;
  };
  let down = null;
  on(element, 'pointerdown', (event) => { down = [event.clientX, event.clientY]; follow(event, true); });
  on(element, 'pointermove', (event) => follow(event));
  for (const type of ['pointerleave', 'pointercancel']) on(element, type, () => { hand.over = false; });
  if (press) {
    on(element, 'click', (event) => {
      const brushed = down && event.detail && Math.hypot(event.clientX - down[0], event.clientY - down[1]) > PRESS;
      down = null;
      if (!brushed) collapse();
    });
  }

  const seen = new IntersectionObserver(([entry]) => { near = entry.isIntersecting; wake(); });
  const resized = new ResizeObserver(() => {
    if (!size || size.width !== element.clientWidth || size.height !== element.clientHeight) build();
  });
  const recolor = () => { if (size && gl) { color = rgb(getComputedStyle(canvas).color); render(); } };
  on(document, 'visibilitychange', wake);
  on(REDUCED, 'change', () => { build(); wake(); });
  on(matchMedia('(prefers-color-scheme: dark)'), 'change', recolor);
  on(canvas, 'webglcontextlost', (event) => { event.preventDefault(); wake(); });
  on(canvas, 'webglcontextrestored', () => { setUp(); build(); });

  if (gl) setUp();
  resized.observe(element);   // (its first call places the points)
  seen.observe(element);
  if (!draw && picture) use(picture).catch((error) => { console.warn(error.message); element.classList.remove('is-running'); });

  return {
    /** Makes the drawing fall, as a press does. Resolves once it is whole again. */
    collapse,
    /** Wherever its points are, brings them home softly, in so many seconds. Resolves once there. */
    gather,
    /** Holds everything as it is: nothing is computed nor drawn until wake(). */
    rest() { held = true; wake(); },
    wake() { held = false; wake(); },
    /** Draws another image: a File, a Blob, an <img> or a canvas. Rejects with a `reason`: 'unreadable' or 'empty'. */
    use,
    /** Stops everything and leaves the page as it was. */
    stop() {
      if (life.signal.aborted) return;
      life.abort();
      cancelAnimationFrame(frame);
      tell();
      seen.disconnect();
      resized.disconnect();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      element.classList.remove('is-running');
    },
  };
}

// Any CSS color, as three numbers between 0 and 1.
function rgb(color) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.fillStyle = color;
  // Written back as #rrggbb. Reading a pixel is for the other colors only: some browsers answer with noise.
  const hex = /^#(..)(..)(..)$/.exec(ctx.fillStyle);
  if (hex) return hex.slice(1).map((value) => parseInt(value, 16) / 255);
  ctx.fillRect(0, 0, 1, 1);
  return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((value) => value / 255);
}
