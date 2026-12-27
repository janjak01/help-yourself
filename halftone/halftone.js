// Halftone, by Simon Regniault. MIT License.
//
// halftone.js: a halftone between images. Round dots on a square lattice: a dot never moves, only its size changes.
//
//   appear   the image comes out of the paper, dot by dot;
//   wave     a line of dots goes up and leaves the other image behind it. They grow without ever touching;
//   full     the dots grow until everything is black, then the other image comes out of the black.
//
// The graphics card draws, and only while something moves: at rest, the page shows the images themselves.

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const TIME = { appear: 1.5, leave: 0.4, wave: 1.4, full: 1.5 };   // seconds
const EFFECTS = ['appear', 'wave', 'full'];

const VERTEX = '#version 300 es\nvoid main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }';
const FRAGMENT = `#version 300 es
  precision highp float;
  uniform sampler2D uFrom, uTo;
  uniform vec2 uFromFit, uToFit;   // the part of each image that shows (object-fit: cover)
  uniform vec2 uSize;              // px of the page
  uniform float uRatio, uPitch, uK;
  uniform int uEffect;
  uniform vec3 uInk;
  out vec4 color;

  // The radius of a dot, in pitches. y: the height of its centre, from 0 (top) to 1.
  float dotAt(float y) {
    if (uEffect == 0) return clamp(uK * 2.0 - (1.0 - y), 0.0, 1.0) * 0.74;
    if (uEffect == 1) {
      float d = abs(y - 1.25 + uK * 1.5) / 0.24;
      return d < 1.0 ? 0.47 * pow(1.0 - d, 0.6) : 0.0;
    }
    float f = (uK < 0.5 ? uK : 1.0 - uK) / 0.42;
    if (uK > 0.44 && uK < 0.56) return 0.76;
    return clamp(f * 1.9 - (uK < 0.5 ? 1.0 - y : y) * 0.9, 0.0, 1.0) * 0.76;
  }
  void main() {
    vec2 at = vec2(gl_FragCoord.x, uSize.y * uRatio - gl_FragCoord.y) / uRatio;
    float ink = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 centre = (floor(at / uPitch) + vec2(i, j) + 0.5) * uPitch;
      float r = dotAt(centre.y / uSize.y) * uPitch;
      if (r > 0.08) ink = max(ink, clamp(0.5 + (r - distance(at, centre)) * uRatio, 0.0, 1.0));
    }
    vec2 uv = at / uSize - 0.5;
    vec3 from = texture(uFrom, uv * uFromFit + 0.5).rgb;
    vec3 to = texture(uTo, uv * uToFit + 0.5).rgb;
    if (uEffect == 0) { color = vec4(to, 1.0) * ink; return; }
    bool there = uEffect == 1 ? at.y / uSize.y >= 1.25 - uK * 1.5 : uK >= 0.5;
    color = vec4(mix(there ? to : from, uInk, ink), 1.0);
  }`;

export function startHalftone(element, { pitch = 7.5, arrive = true, paper = false } = {}) {
  const images = [...element.querySelectorAll('img')];
  if (!images.length) throw new Error('halftone: no image');
  const life = new AbortController();
  const canvas = document.createElement('canvas');
  canvas.className = 'halftone__dots';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true });
  element.append(canvas);
  element.classList.add('is-running');

  let shown = -1;        // the image on the page; -1: the paper
  let run = 0;           // the movement in progress
  let frame = 0;
  let finish = null;     // ends it at once
  let clock = null;      // what plays: { start, step }; rest() stops it, wake() starts it again where it was
  let rested = 0;        // when rest() was called
  let gpu = null;

  const show = (index) => {
    shown = index;
    images.forEach((image, i) => image.classList.toggle('is-shown', i === index));
  };

  /* ---------- The graphics card ---------- */

  const setUp = () => {
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`halftone: ${gl.getProgramInfoLog(program)}`);
    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    const at = Object.fromEntries(['uFrom', 'uTo', 'uFromFit', 'uToFit', 'uSize', 'uRatio', 'uPitch', 'uK', 'uEffect', 'uInk'].map((name) => [name, gl.getUniformLocation(program, name)]));
    gpu = { at, textures: [] };
  };
  const textureOf = (index) => {
    if (gpu.textures[index]) return gpu.textures[index];
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, images[index]);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return (gpu.textures[index] = made);
  };
  const lay = (effect, from, to) => {
    const { at } = gpu;
    const [width, height] = [element.clientWidth, element.clientHeight];
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const pair = [from, to].map(textureOf);   // (made first: making one uses the first place of the card)
    [[from, 'uFrom'], [to, 'uTo']].forEach(([index, name], unit) => {
      const image = images[index];
      const wide = image.naturalWidth / image.naturalHeight / (width / height);
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, pair[unit]);
      gl.uniform1i(at[name], unit);
      gl.uniform2f(at[`${name}Fit`], Math.min(1, 1 / wide), Math.min(1, wide));
      gl.activeTexture(gl.TEXTURE0);
    });
    gl.uniform2f(at.uSize, width, canvas.height / ratio);
    gl.uniform1f(at.uRatio, ratio);
    gl.uniform1f(at.uPitch, pitch);
    gl.uniform1i(at.uEffect, EFFECTS.indexOf(effect));
    gl.uniform3f(at.uInk, ...(getComputedStyle(canvas).color.match(/[\d.]+/g) || [24, 24, 24]).slice(0, 3).map((v) => v / 255));
  };
  const paint = (k) => {
    gl.uniform1f(gpu.at.uK, k);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /* ---------- The movements ---------- */

  const end = (index) => {
    cancelAnimationFrame(frame);
    finish = clock = null;
    canvas.hidden = true;
    show(index);
  };
  // Plays k from 0 to 1 (or back), then leaves `last` on the page. Resolves to false if something else took over.
  const play = (effect, from, to, last, back = false) => new Promise((done) => {
    lay(effect, from, to);
    paint(back ? 1 : 0);
    canvas.hidden = false;
    if (effect === 'appear') show(-1);          // the paper shows between the dots
    const time = TIME[back ? 'leave' : effect] * 1000;
    const own = clock = { start: performance.now(), step: null };
    finish = () => { end(last); done(true); };
    const mine = run;
    const step = (now) => {
      if (mine !== run) return done(false);
      if (gl.isContextLost()) return finish();
      const k = Math.min(1, Math.max(0, (now - own.start) / time));
      if (k === 1) return finish();
      paint(back ? 1 - k : k);
      frame = requestAnimationFrame(step);
    };
    own.step = step;
    if (rested) rested = own.start; else frame = requestAnimationFrame(step);
  });
  const go = async (effect, to = effect === 'appear' ? Math.max(0, shown) : (shown + 1) % images.length) => {
    finish?.();
    run += 1;
    const mine = run;
    await Promise.all([shown, to].filter((i) => i >= 0).map((i) => images[i].decode().catch(() => {})));
    if (mine !== run || life.signal.aborted) return false;
    if (!images[to].naturalWidth) { end(shown); return false; }
    if (!gl || gl.isContextLost() || REDUCED.matches || !element.clientWidth) { end(to); return true; }
    if (effect === 'appear' && shown >= 0) {
      await play('appear', shown, shown, -1, true);
      if (mine !== run) return false;
    }
    return play(shown < 0 ? 'appear' : effect, Math.max(0, shown), to, to);
  };

  if (gl) setUp();
  canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); finish?.(); }, { signal: life.signal });
  canvas.addEventListener('webglcontextrestored', setUp, { signal: life.signal });
  show((arrive || paper) && !REDUCED.matches ? -1 : 0);
  // The first image comes out of the paper once it is on screen; what plays out of the screen ends at once.
  const seen = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) finish?.();
    else if (arrive && !paper && shown < 0 && !finish) { arrive = false; go('appear', 0); }
  }, { threshold: 0.2 });
  seen.observe(element);
  const resized = new ResizeObserver(() => finish?.());
  resized.observe(element);

  return {
    /** An image comes out of the paper. The one already there goes back into it first. */
    appear: (index) => { arrive = false; return go('appear', index); },
    /** A wave of dots brings another image: the next one by default. */
    wave: (index) => { arrive = false; return go('wave', index); },
    /** Everything goes black, then another image. */
    full: (index) => { arrive = false; return go('full', index); },
    /** Nothing but the paper, at once. */
    clear() { arrive = false; run += 1; end(-1); },
    /** An image, at once. */
    show(index) { arrive = false; run += 1; end(index); },
    /** Holds what plays as it is: nothing is drawn until wake(). */
    rest() { if (!rested) rested = performance.now(); cancelAnimationFrame(frame); },
    wake() {
      if (rested && clock) { clock.start += performance.now() - rested; frame = requestAnimationFrame(clock.step); }
      rested = 0;
    },
    /** The image on the page, by its rank. */
    get shown() { return shown; },
    /** Stops everything and leaves the page as it was. */
    stop() {
      if (life.signal.aborted) return;
      life.abort();
      run += 1;
      cancelAnimationFrame(frame);
      seen.disconnect();
      resized.disconnect();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      images.forEach((image) => image.classList.remove('is-shown'));
      element.classList.remove('is-running');
    },
  };
}
