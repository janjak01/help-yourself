// Photocopier, by Simon Regniault. MIT License.
//
// photocopier.js: a scanner. The original stays on the glass, in its colors.
// A bar goes down over it, and the copy comes out beside it, row after row, at
// the same pace. What moves meanwhile comes out bent. The copy is inked with
// dots, lines or raw toner, always in black and white.
//
// The glass is a plain canvas: the photo or the camera, and nothing else. Two
// textures make the copy: the plate, one gray value per pixel, written once as
// the bar passes; and the sheet, inked from the plate each time it is drawn.
// So the finish can change after the scan.
//
// The camera image goes from the video to these two canvases, and nowhere else.

import { VERTEX, DEVELOP, SHEET } from './shaders.js';
import { openCamera as open } from './camera.js';
import { exposure } from './exposure.js';

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const FINISHES = ['dots', 'lines', 'toner'];
const TALL = 4 / 3;       // height of the sheet for a width of 1
const LARGEST = 2400;     // px, the longest side of an original
const GLASS = -1;         // line: nothing printed yet
const DONE = 2;           // line: everything is
const FADE = 0.35;        // seconds: a print goes away
const BARE = 0.15;        // a photo with its own tone: its white takes no ink at all
const CAMERA = 1.55;      // the light is slower for the camera: time to move

const NARROW = 200;       // px: a sheet under this width gets fewer, larger dots
const ROOM = 0.556;       // dots per px there

// The original slips by itself: how far, in widths, when the bar is at y.
const clamp = (v) => Math.max(0, Math.min(1, v));
const slip = (y) => 0.17 * Math.sin(clamp((y - 0.12) / 0.8) * Math.PI * 2.3) * clamp((y - 0.1) / 0.16);

export function startCopier(element, { width = 1600, duration = 2.6, finish = 'dots', dots = 144, small, label = 'Glass of the scanner. The arrow keys move the original, with Shift they turn it.', onState = () => {} } = {}) {
  const life = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: life.signal });
  const plateSize = [width, Math.round(width * TALL)];

  // The places written in the page: without a glass, only the copy shows.
  const place = (name) => element.querySelector(`.copier__${name}`);
  const sheet = document.createElement('canvas');
  sheet.setAttribute('aria-hidden', 'true');
  const gl = sheet.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('copier: WebGL2 is not available');
  // Bare paper until the first copy: an opaque canvas starts black.
  gl.clearColor(0.98, 0.98, 0.98, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  place('sheet').append(sheet);
  const glass = place('glass');
  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d', { alpha: true });
  const bar = document.createElement('i');
  if (glass) {
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', label);
    bar.className = 'copier__bar';
    bar.hidden = true;
    glass.append(canvas, bar);
  }

  let state = 'empty';
  let source = null;      // { picture, size, mirror, camera, exact, scale, turn, tone }
  let range = null;       // the darkest and lightest grays of the original
  let measured = 0;
  let pose = [0, 0, 0];   // x and y in widths of the sheet, angle in radians
  let laid = pose;        // where it was put, by code or by the hand: every scan starts from there
  let before = pose;      // the pose one frame ago
  let line = GLASS;       // where the light is, from 0 (top) to 1
  let speed = duration;   // seconds, this time
  let slips = false;      // the sheet slips during this scan
  let hint = null;        // a small slide there and back, by itself: { from, start, far, time }
  let box = null;         // the sheet on the glass: { left, top, width, height, ratio }, in px of the page
  let laidOut = '';       // what the glass shows now: drawn again only when it changes
  let bare = 0;           // how clean the white of this print is
  let keep = 0;           // how much of the print before still shows
  let was = finish;       // and its finish
  let again = false;      // the light passes over a print, only to change its ink
  let near = true;        // on screen
  let resting = false;    // rest() was called: nothing is drawn
  let finished = null;    // resolves the promise of scan()
  let request = 0;        // a later original always wins
  let frame = 0;
  let last = 0;
  let gpu = null;

  const say = (next, reason) => {
    state = next;
    element.dataset.state = next;
    onState(next, reason);
  };

  /* ---------- The graphics card ---------- */

  const program = (fragment) => {
    const made = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
    }
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`copier: ${gl.getProgramInfoLog(made)}`);
    return new Proxy({ made }, { get: (kept, name) => (kept[name] ??= gl.getUniformLocation(made, name)) });
  };
  const texture = () => {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return made;
  };
  // A picture one can draw into.
  const surface = (format, size) => {
    const made = { texture: texture(), frame: gl.createFramebuffer(), size };
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, ...size);
    gl.bindFramebuffer(gl.FRAMEBUFFER, made.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made.texture, 0);
    return made;
  };
  const release = (made) => {
    gl.deleteTexture(made?.texture);
    gl.deleteFramebuffer(made?.frame ?? null);
  };

  const setUp = () => {
    gpu = { develop: program(DEVELOP), sheet: program(SHEET), plate: surface(gl.R8, plateSize), original: null };
    gl.bindVertexArray(gl.createVertexArray());
  };

  const upload = () => {
    gpu.original ??= texture();
    gl.bindTexture(gl.TEXTURE_2D, gpu.original);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source.picture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, source.camera ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
    if (!source.camera) gl.generateMipmap(gl.TEXTURE_2D);
  };

  // The original into the plate, in gray: all of it, or only the rows the bar
  // has just crossed. Inside those rows, the pose slides from one frame to the
  // next: a bend, not a staircase.
  const develop = (top, bottom, from) => {
    const { develop: p, plate } = gpu;
    bare = source.tone ? BARE : 0;
    const [w, h] = plate.size;
    const first = Math.round(top * h);
    const end = Math.round(bottom * h);
    if (end <= first) return;
    const [across, down] = crop();
    gl.useProgram(p.made);
    gl.bindFramebuffer(gl.FRAMEBUFFER, plate.frame);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, h - end, w, end - first);
    gl.bindTexture(gl.TEXTURE_2D, gpu.original);
    gl.uniform2f(p.uCrop, across, down);
    gl.uniform2f(p.uRange, ...range);
    gl.uniform2f(p.uRows, top, bottom);
    gl.uniform3f(p.uFrom, ...from);
    gl.uniform3f(p.uTo, ...pose);
    gl.uniform1f(p.uMirror, source.mirror ? -1 : 1);
    gl.uniform1f(p.uScale, source.scale || 1);
    const [white = 1, gamma = 1, black = 0, crisp = 0] = source.tone || [];
    gl.uniform4f(p.uTone, white, gamma, black, crisp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  };
  // The part of the original that fills a sheet of 3:4.
  const crop = () => {
    const wide = source.size[0] / source.size[1] * TALL;
    return [Math.min(1, 1 / wide), Math.min(1, wide)];
  };

  // The sheet, inked down to the line; below it, bare paper.
  const ink = (target, [w, h], reach, tiny = false) => {
    const { sheet: p } = gpu;
    gl.useProgram(p.made);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, w, h);
    gl.bindTexture(gl.TEXTURE_2D, gpu.plate.texture);
    gl.uniform2f(p.uSize, w, h);
    gl.uniform1i(p.uFinish, FINISHES.indexOf(finish));
    gl.uniform1i(p.uBefore, FINISHES.indexOf(was));
    gl.uniform1f(p.uDots, tiny && small === undefined ? Math.round(ROOM * sheet.clientWidth) : dots);
    gl.uniform1i(p.uSmall, tiny ? 1 : 0);
    gl.uniform1f(p.uBare, bare);
    gl.uniform1f(p.uKeep, keep);
    gl.uniform1f(p.uLine, reach);
    gl.uniform1i(p.uGlow, glass ? 0 : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /* ---------- The glass ---------- */

  // The sheet is the largest 3:4 in the glass, inside its padding, in the middle.
  const layGlass = () => {
    if (!glass) return;
    const [w, h] = [glass.clientWidth, glass.clientHeight];
    const style = getComputedStyle(glass);
    const air = parseFloat(style.paddingTop) || 0;
    const width = Math.max(0, Math.min(w - 2 * air, (h - 2 * air) / TALL));
    const ratio = Math.min(2, devicePixelRatio || 1);
    box = { left: (w - width) / 2, top: (h - width * TALL) / 2, width, height: width * TALL, ratio };
    const size = [Math.round(w * ratio), Math.round(h * ratio)];
    if (canvas.width !== size[0] || canvas.height !== size[1]) { [canvas.width, canvas.height] = size; laidOut = ''; }
  };
  // The original, in its colors, where it was put.
  const lay = () => {
    if (!glass || !box?.width) return;
    const now = source ? `${request} ${pose.join(' ')} ${box.left} ${box.width}` : 'nothing';
    if (now === laidOut && !source?.camera) return;
    laidOut = now;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    if (!source) return;
    const [w, h] = source.size;
    const [across, down] = crop();
    const unit = box.width * box.ratio;
    pen.translate((box.left + box.width * (0.5 + pose[0])) * box.ratio, (box.top + box.height / 2 + box.width * pose[1]) * box.ratio);
    pen.rotate(pose[2]);
    pen.scale((source.mirror ? -1 : 1) * (source.scale || 1) * unit, (source.scale || 1) * unit);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(source.picture, w * (1 - across) / 2, h * (1 - down) / 2, w * across, h * down, -0.5, -TALL / 2, 1, TALL);
  };
  const lightAt = () => {
    if (!glass) return;
    bar.hidden = !(state === 'scanning' && box);
    if (!bar.hidden) bar.style.transform = `translateY(${box.top + line * box.height}px)`;
  };

  const render = () => {
    lay();
    lightAt();
    if (gl.isContextLost()) return;
    const shown = sheet.clientWidth;
    const w = shown * 2;      // twice the size on the page, on every screen: under that, fine dots make a moiré
    if (!w) return;
    if (sheet.width !== w) { sheet.width = w; sheet.height = Math.round(w * TALL); }
    ink(null, [sheet.width, sheet.height], line, small ?? shown < NARROW);
  };

  /* ---------- Time ---------- */

  const ask = () => {
    if (frame || life.signal.aborted || !near || resting) return;
    frame = requestAnimationFrame(tick);
  };
  const tick = (now) => {
    frame = 0;
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    if (gl.isContextLost()) return;
    if (source?.camera && now - measured > 120) measure(now);
    if (source?.camera && state === 'scanning') upload();
    if (!again) keep = REDUCED.matches ? 0 : Math.max(0, keep - dt / FADE);
    if (hint) {
      const k = Math.min(1, (now - hint.start) / hint.time);
      const gone = Math.sin(Math.PI * k) ** 2;
      pose = [hint.from[0] + hint.far * gone, hint.from[1], hint.from[2] + 0.5 * hint.far * gone];
      if (k === 1) hint = null;
    }
    if (state === 'scanning') advance(REDUCED.matches ? 1 : line + dt / speed);
    before = pose;
    render();
    point();
    if (source?.camera || state === 'scanning' || keep || hint) ask();
  };
  const measure = (now) => {
    measured = now;
    if (source.exact) { range = [0, 0]; return; }   // its own grays
    const next = exposure(source.picture, source.size, TALL);
    // The camera adjusts softly, or the picture would flicker.
    range = range ? range.map((v, i) => 0.82 * v + 0.18 * next[i]) : next;
  };
  const advance = (to) => {
    const next = Math.min(1, to);
    if (again && next < 1) { line = next; return; }
    if (again) { again = false; keep = 0; }
    else sweep(next);
    line = next;
    if (line < 1) return;
    line = DONE;
    if (source?.camera) freeze();   // printed: the camera goes off at once
    say('printed');
    finished?.(true);
    finished = null;
  };
  // The rows the light has just crossed, down to `next`.
  const sweep = (next) => {
    if (slips && !REDUCED.matches) pose = [pose[0] + slip(next) - slip(line), pose[1], pose[2]];
    develop(line, next, before);
  };

  /* ---------- The original ---------- */

  // The camera goes off; its last image stays on the glass, as a photo would.
  const freeze = () => {
    const { camera, picture, size } = source;
    const still = document.createElement('canvas');
    [still.width, still.height] = size;
    still.getContext('2d').drawImage(picture, 0, 0);
    source = { picture: still, size, mirror: true };
    upload();
    camera.close();
    laidOut = '';
  };
  // Takes the original off the glass, and turns the camera off.
  const forget = () => {
    request += 1;
    hint = null;
    source?.camera?.close();
    source = null;
    range = null;
    gl.deleteTexture(gpu.original);
    gpu.original = null;
  };
  const cancel = (old = finish) => {
    if (state === 'printed') { keep = 1; was = old; last = performance.now(); }   // the print fades away
    line = GLASS;
    again = false;
    finished?.(false);
    finished = null;
  };
  const put = (next) => {
    source = next;
    laidOut = '';
    pose = laid = before = [0, 0, next.turn || 0];
    hint = null;
    upload();
    measure(0);
    say('ready');
    ask();
  };
  const empty = (reason) => {
    cancel();
    forget();
    say('empty', reason);
    ask();
  };

  const useImage = async (image, { exact = false, scale = 1, turn = 0, tone = null } = {}) => {
    cancel();
    forget();
    const mine = request;
    const picture = image instanceof Blob ? await createImageBitmap(image) : image;
    if (mine !== request || life.signal.aborted) return;
    const w = picture.naturalWidth || picture.width;
    const h = picture.naturalHeight || picture.height;
    const reduce = Math.min(1, LARGEST / Math.max(w, h));
    const copy = document.createElement('canvas');
    copy.width = Math.round(w * reduce);
    copy.height = Math.round(h * reduce);
    const ctx = copy.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, copy.width, copy.height);
    ctx.drawImage(picture, 0, 0, copy.width, copy.height);
    put({ picture: copy, size: [copy.width, copy.height], exact, scale, turn, tone });
  };

  const openCamera = async () => {
    cancel();
    forget();
    say('empty');
    ask();
    const mine = request;
    const camera = await open((reason) => { if (source?.camera === camera) empty(reason); });
    if (mine !== request || life.signal.aborted) return camera.close();
    put({ picture: camera.video, size: [camera.video.videoWidth, camera.video.videoHeight], mirror: true, camera });
  };

  const scan = ({ sway = false, finish: next = finish } = {}) => {
    if (!source || state === 'scanning') return Promise.resolve(false);
    known(next);
    const old = finish;
    finish = next;
    if (state === 'printed') cancel(old);
    speed = source.camera ? duration * CAMERA : duration;
    slips = sway;
    hint = null;
    line = 0;
    pose = before = laid;
    last = performance.now();
    say('scanning');
    ask();
    return new Promise((resolve) => { finished = resolve; });
  };

  const print = () => {
    if (!source || (source.camera && !range)) return false;
    cancel();
    [keep, line, slips, hint, before] = [0, 0, false, null, pose];
    advance(1);
    ask();
    return true;
  };

  const reprint = (name) => {
    if (state !== 'printed') return Promise.resolve(false);
    [was, finish, again, keep, line, speed] = [finish, name, true, 1, 0, duration];
    last = performance.now();
    say('scanning');
    ask();
    return new Promise((resolve) => { finished = resolve; });
  };

  const move = (dx, dy, turn = 0) => {
    if (!movable()) return;
    hint = null;
    pose = [
      Math.max(-1, Math.min(1, pose[0] + dx)),
      Math.max(-1, Math.min(1, pose[1] + dy)),
      pose[2] + turn,
    ];
    laid = pose;
    ask();
  };

  // Shows once that the original can be moved: it slides a little, and comes back.
  const nudge = ({ far = 0.07, time = 1400 } = {}) => {
    if (state === 'scanning' || !source || source.camera || held || REDUCED.matches) return;
    hint = { from: pose, start: performance.now(), far, time };
    ask();
  };

  const known = (name) => { if (!FINISHES.includes(name)) throw new Error(`copier: no finish called ${name}`); };

  /* ---------- The hand ----------
     Open over what can be moved, closed while it holds it, nowhere else. */

  let held = null;
  let mouse = null;       // where the mouse is, in px of the screen
  const movable = () => !!source && !source.camera;
  // A point of the screen, from the middle of the original, in widths of the sheet.
  const onSheet = (px, py) => {
    const from = canvas.getBoundingClientRect();
    return [(px - from.left - box.left) / box.width - 0.5 - pose[0], (py - from.top - box.top) / box.width - TALL / 2 - pose[1]];
  };
  // Is this point of the screen on the original?
  const over = ([px, py]) => {
    const [x, y] = onSheet(px, py);
    const [c, s] = [Math.cos(pose[2]), Math.sin(pose[2])];
    const half = (source.scale || 1) / 2;
    return Math.abs(c * x + s * y) <= half && Math.abs(c * y - s * x) <= half * TALL;
  };
  const point = () => {
    canvas.style.cursor = held && movable() ? 'grabbing' : mouse && movable() && over(mouse) ? 'grab' : '';
  };
  on(canvas, 'pointermove', (event) => { if (event.pointerType === 'mouse') { mouse = [event.clientX, event.clientY]; point(); } });
  on(canvas, 'pointerleave', () => { mouse = null; point(); });
  on(canvas, 'pointerdown', (event) => {
    if (event.button || held || !movable()) return;
    if (event.pointerType === 'mouse' && !over([event.clientX, event.clientY])) return;
    hint = null;
    held = { id: event.pointerId, x: event.clientX, y: event.clientY };
    slips = false;   // the hand decides
    canvas.setPointerCapture(event.pointerId);
    point();
  });
  on(canvas, 'pointermove', (event) => {
    if (held?.id !== event.pointerId) return;
    const dx = (event.clientX - held.x) / box.width;
    const dy = (event.clientY - held.y) / box.width;
    // Held away from its middle, a sheet of paper also turns.
    const [x, y] = onSheet(held.x, held.y);
    move(dx, dy, (x * dy - y * dx) / (x * x + y * y + 0.3));
    held = { id: held.id, x: event.clientX, y: event.clientY };
  });
  for (const type of ['pointerup', 'pointercancel']) on(canvas, type, () => { held = null; point(); });
  on(canvas, 'keydown', (event) => {
    const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [0, 0];
    if (!x && !y) return;
    event.preventDefault();
    slips = false;
    if (event.shiftKey) move(0, 0, 0.04 * (x || y));
    else move(0.02 * x, 0.02 * y);
  });

  // A camera never stays on behind another tab.
  on(document, 'visibilitychange', () => { if (document.hidden && source?.camera) empty('hidden'); });
  on(sheet, 'webglcontextlost', (event) => event.preventDefault());
  on(sheet, 'webglcontextrestored', () => {
    setUp();   // (the print is lost with the memory of the card)
    if (!source) return empty('lost');
    cancel();
    put(source);
  });
  // Nothing runs off screen, and the camera goes off.
  const seen = new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    if (near) { last = performance.now(); ask(); return; }
    cancelAnimationFrame(frame);
    frame = 0;
    if (source?.camera) empty('away');
  });
  const shown = glass || sheet;
  seen.observe(shown);
  const resized = new ResizeObserver(() => { layGlass(); ask(); });
  for (const one of [glass, sheet.parentElement]) if (one) resized.observe(one);
  layGlass();

  setUp();
  say('empty');

  return {
    /** Puts an image on the glass: an <img>, a canvas, an ImageBitmap or a File. exact: keep its grays as they are.
        scale and turn: its size (1 fills the sheet) and its angle.
        tone: [the gray that prints white, a gamma, the gray that prints black, how crisp the lines are]. */
    useImage,
    /** Asks for the camera. Rejects with an error whose `reason` is 'denied', 'missing' or 'unavailable'. */
    openCamera,
    /** Moves the original: dx and dy in widths of the sheet, turn in radians. */
    move,
    /** Shows that the original can be moved: it slides a little and comes back, once. far: in widths of the sheet; time: ms. */
    nudge,
    /** The bar passes over the original, where it was put, and its copy comes out. finish: another finish, from this copy on.
        sway: the original slips by itself, until a hand takes it. Resolves to true once printed, to false if interrupted. */
    scan,
    /** Makes the copy at once, without the bar. False if there is nothing on the glass. */
    print,
    /** The same copy in another finish, row after row: nothing is read again. Resolves like scan(). */
    reprint(name) { known(name); return reprint(name); },
    /** 'dots', 'lines' or 'toner', at any time. */
    setFinish(name) {
      known(name);
      finish = name;
      ask();
    },
    /** Holds everything as it is, a scan included: nothing is drawn until wake(). */
    rest() { resting = true; cancelAnimationFrame(frame); frame = 0; },
    wake() { resting = false; last = performance.now(); ask(); },
    /** Takes the print away and puts the original back straight. */
    reset() {
      cancel();
      if (source) put(source);
      else empty();
    },
    /** The print, as an image file. Null if there is none. */
    async toBlob(type = 'image/png', quality) {
      if (state !== 'printed') return null;
      const [w, h] = plateSize;
      const paper = surface(gl.RGBA8, plateSize);
      ink(paper.frame, plateSize, DONE);
      const image = new ImageData(w, h);
      const row = 4 * w;
      const pixels = new Uint8Array(row * h);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      release(paper);
      for (let y = 0; y < h; y += 1) image.data.set(pixels.subarray((h - 1 - y) * row, (h - y) * row), y * row);
      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      out.getContext('2d').putImageData(image, 0, 0);
      return new Promise((resolve) => out.toBlob(resolve, type, quality));
    },
    /** Turns the camera off, stops everything and leaves the page as it was. */
    stop() {
      if (life.signal.aborted) return;
      life.abort();
      cancel();
      forget();
      cancelAnimationFrame(frame);
      resized.disconnect();
      seen.disconnect();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      for (const one of [sheet, canvas, bar]) one.remove();
      delete element.dataset.state;
    },
  };
}
