// Sound in Dots, by Simon Regniault. MIT License.
//
// sound-in-dots.js: a disc of points that breathes. One listens: it closes, the sound comes out of it and draws itself,
// live. At the end everything stands up as a column, one height per moment: a touch plays that moment again, a hand turns
// the column. The sound is fetched, then drawn, on the device.

import { INKS, makeCloud, RATE, THINNEST } from './cloud.js';

// What draws a sound comes with the first one: the disc at rest does without it.
const LONGEST = 300;            // seconds: the rest of a longer sound is neither played nor drawn
const traceSound = async (blob, options) => (await import('./trace.js')).traceSound(blob, { rate: RATE, longest: LONGEST, ...options });

// The motion. Seconds, unless said.
const BREATH = { period: 6.5, depth: 0.035, light: 0.08 };
const SPEAK = 0.55;             // from the disc to the sound
const HUSH = 1.1;               // and back
const JUMP = 0.25;              // the drawing withdraws before another moment
const STAND = 1.7;              // the column rises, or folds
const SPIN = 0.35;              // radians a second
const DRAG = 0.0011;            // radians a px, at each frame
const TAP = 9;                  // px: past this, the hand turns the column
const KEY = 5;                  // from one arrow key to the next
const COLUMN = { height: 0.7, lift: 0.03, radius: 0.34, radiusOfWidth: 0.44, tilt: 0.24 };   // shares of the frame
const SLOW = { frames: 40, time: 0.022, least: 0.4 };   // past this time a frame, fewer points are drawn

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const toward = (value, goal, most) => value + clamp(goal - value, -most, most);
const minutes = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function startSoundInDots(element, { sound, pace = 0.2, spin = SPIN, points, ink, label = '', onState } = {}) {
  const inside = element.querySelector('audio');
  let source = sound || inside?.currentSrc || inside?.src;   // an address, or the file given by use()
  const life = new AbortController();
  const on = (target, type, fn, options) => target.addEventListener(type, fn, { ...options, signal: life.signal });
  const canvas = document.createElement('canvas');
  canvas.className = 'sound-in-dots__points';
  element.append(canvas);
  element.classList.add('is-running');
  const wide = element.clientWidth >= 600;
  let cloud = null;
  try {
    cloud = makeCloud(canvas);
  } catch (error) {
    console.warn(error.message);
  }

  let audio = null;        // the player, from the first listen on
  let ready = null;        // the same, before its sound is there
  let address = '';        // what it plays
  let trace = null;        // the drawing of the sound
  let next = null;         // the one of another sound, until the column is folded
  let state = 'ready';
  let coming = null;       // the sound being fetched
  let wanted = false;      // it plays as soon as it is there
  let asked = 0;           // the last file given wins
  let up = false;          // the sound has been heard: the column stands
  let size = null;
  let near = false;
  let held = false;
  let frame = 0;
  let last = 0;
  let drag = null;
  let turn = 0;
  let still = -1;          // seconds since the sound last moved
  let heard = -1;
  let frames = 0;
  let spent = 0;
  const seen = {
    time: 0, breath: 1, light: 1, live: 0, stand: 0, spin: 0.4, now: 0, share: 1, thin: 1, poses: [0, 0, 0, 0], weights: [0, 1, 0, 0], trace: null,
  };

  const seconds = () => trace?.seconds ?? (Number.isFinite(audio?.duration) ? Math.min(LONGEST, audio.duration) : 0);
  const playing = () => !!audio && !audio.paused && !audio.ended;

  /* ---------- What one hears ---------- */

  const tell = (now) => {
    if (now === state) return;
    state = now;
    onState?.(state);
  };
  // The drawing is an image; once the column stands, it is a slider.
  const name = () => {
    const slider = up && !life.signal.aborted;
    canvas.setAttribute('role', slider ? 'slider' : 'img');
    if (label) canvas.setAttribute('aria-label', label);
    else canvas.setAttribute('aria-hidden', 'true');
    canvas.classList.toggle('is-column', slider);
    if (slider) {
      canvas.tabIndex = 0;
      canvas.setAttribute('aria-orientation', 'vertical');
      canvas.setAttribute('aria-valuemin', 0);
      canvas.setAttribute('aria-valuemax', Math.round(seconds()));
      canvas.setAttribute('aria-valuenow', Math.round(audio.currentTime));
      canvas.setAttribute('aria-valuetext', `${minutes(audio.currentTime)} / ${minutes(seconds())}`);
    } else for (const one of ['tabindex', 'aria-orientation', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext']) canvas.removeAttribute(one);
  };
  const raise = (yes) => {
    if (up === (yes && !!trace && !!cloud)) return;
    up = !up;
    name();
    onState?.(state);
  };
  const finish = () => {
    if (!audio.ended) audio.pause();
    raise(true);
    tell('ended');
    render();
  };
  const setAudio = (blob) => {
    audio ??= ready ?? new Audio();
    URL.revokeObjectURL(address);
    address = URL.createObjectURL(blob);
    audio.src = address;
  };
  const watch = () => {
    on(audio, 'play', () => { if (REDUCED.matches) raise(true); tell('playing'); wake(); });
    on(audio, 'pause', () => { if (!audio.ended && state === 'playing') tell('paused'); });
    on(audio, 'ended', finish);
    on(audio, 'timeupdate', () => {
      if (trace && playing() && audio.duration > trace.seconds + 0.5 && audio.currentTime >= trace.seconds) finish();
      if (up) name();
      if (REDUCED.matches) render();
    });
    on(audio, 'seeked', () => { if (REDUCED.matches) render(); });
  };
  const draw = (made) => {
    next = made;
    if (REDUCED.matches || !frame) change();
    if (state === 'ended' || (REDUCED.matches && playing())) raise(true);
    render();
  };
  const change = () => {
    [trace, next] = [next, null];
    cloud?.load(trace);
    seen.trace = trace && { length: trace.length, seconds: trace.seconds };
    if (trace) trace.points = null;      // the graphics card has them
  };
  const fetched = () => (coming ??= (async () => {
    const answer = await fetch(source, { signal: life.signal });
    if (!answer.ok) throw new Error(`sound in dots: ${answer.status} for ${source}`);
    return answer.blob();
  })().catch((error) => { coming = null; throw error; }));

  const begin = async () => {
    try {
      if (state === 'ended') { raise(REDUCED.matches); audio.currentTime = 0; }
      await audio.play();
    } catch {
      if (!life.signal.aborted && !playing()) tell('ready');     // the browser wants another click
    }
  };
  /** Plays, from the start or from where it was paused. The first time, fetches the sound. */
  const play = async () => {
    if (life.signal.aborted || !source) return;
    if (audio) { await begin(); return; }
    // Made inside the click: Safari refuses to play one that is made after the download.
    if (!ready) { ready = new Audio(); ready.load(); }
    wanted = true;
    tell('loading');
    const mine = asked;
    try {
      const blob = await fetched();
      if (life.signal.aborted || mine !== asked) return;
      if (!audio) {
        setAudio(blob);
        watch();
        if (cloud) traceSound(blob, { pace }).then((made) => { if (mine === asked && !life.signal.aborted) draw(made); }, (error) => console.warn(error.message));
      }
      if (wanted) await begin();
    } catch (error) {
      if (life.signal.aborted) return;
      console.warn(error.message);
      tell('ready');
    }
  };
  const pause = () => {
    wanted = false;
    if (playing()) audio.pause();
    else if (state === 'loading') tell('ready');
  };
  const seek = (to) => {
    if (!audio || !seconds()) return;
    audio.currentTime = clamp(to, 0, seconds() - 0.1);
    if (state === 'ended') tell('paused');
    audio.play().catch(() => {});
  };

  const lengthOf = (blob) => new Promise((done, fail) => {
    const probe = new Audio();
    const url = URL.createObjectURL(blob);
    const end = (act) => () => { clearTimeout(late); probe.removeAttribute('src'); URL.revokeObjectURL(url); act(); };
    const refuse = end(() => fail(Object.assign(new Error('sound in dots: this file cannot be read as a sound'), { reason: 'unreadable' })));
    const late = setTimeout(refuse, 10000);
    probe.onloadedmetadata = () => { const long = probe.duration; end(() => done(long))(); };
    probe.onerror = refuse;
    probe.preload = 'metadata';
    probe.src = url;
  });
  /** Another sound: a File or a Blob. Nothing plays by itself. Rejects with a `reason`, and the former sound stays. */
  const use = async (blob) => {
    asked += 1;
    const mine = asked;
    if (/^(?!audio\/)\w+\//.test(blob.type) && blob.type !== 'application/ogg') throw Object.assign(new Error('sound in dots: this file is not a sound'), { reason: 'unreadable' });
    const long = await lengthOf(blob);
    const made = await traceSound(blob, { pace, seconds: long });
    if (mine !== asked || life.signal.aborted) return;
    pause();
    source = blob;
    const first = !audio;
    setAudio(blob);
    if (first) watch();
    raise(false);
    tell('ready');
    draw(made);
  };

  /* ---------- What one sees ---------- */

  const measure = () => {
    const [width, height] = [element.clientWidth, element.clientHeight];
    if (!width || !height) return false;
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const radius = Math.max(20, (Math.min(width, height) / 2 - 13) / 1.07);
    const high = COLUMN.height * height;
    const color = rgb(getComputedStyle(canvas).color);
    const chosen = INKS[ink] ? ink : inkOf(color);
    size = {
      width, height, ratio, radius, color, ink: chosen, count: points ?? INKS[chosen].points[Number(wide)], few: width < 600, center: [width / 2, height / 2],
      reach: Math.min(1.25 * radius, Math.min(width, height) / 2.4),
      column: { height: high, radius: Math.min(COLUMN.radius * height, COLUMN.radiusOfWidth * width), top: (height - high) / 2 - COLUMN.lift * height },
    };
    return true;
  };
  // Four poses of the sound around this instant, and how much each one counts.
  const pose = () => {
    const { poses } = trace;
    const key = (j) => poses[clamp(j, 0, poses.length - 1)];
    let i = clamp(Math.floor(seen.now / trace.pace) + 1, 0, poses.length - 2);
    while (i > 0 && poses[i] > seen.now) i -= 1;
    const x = clamp((seen.now - key(i)) / (key(i + 1) - key(i)));
    seen.poses = [key(i - 1), key(i), key(i + 1), key(i + 2)];
    seen.weights = [(-(x ** 3) + 2 * x ** 2 - x) / 2, (3 * x ** 3 - 5 * x ** 2 + 2) / 2, (-3 * x ** 3 + 4 * x ** 2 + x) / 2, (x ** 3 - x ** 2) / 2];
  };
  const render = () => {
    if (!size || life.signal.aborted) return;
    if (!cloud) { flat(); return; }
    if (cloud.lost) return;
    if (REDUCED.matches) {
      // One still drawing: the disc, or the column with the moment that is heard.
      Object.assign(seen, { time: 0, breath: 1, light: 1, spin: 0.4, stand: Number(up), live: Number(up && playing()), now: audio?.currentTime ?? 0 });
    } else if (trace) pose();
    cloud.draw(size, seen);
  };
  // Without WebGL 2: the disc alone, still. The sound can be heard all the same.
  const flat = () => {
    const pen = canvas.getContext('2d');
    if (!pen) return;
    pen.setTransform(size.ratio, 0, 0, size.ratio, 0, 0);
    pen.clearRect(0, 0, size.width, size.height);
    pen.fillStyle = getComputedStyle(canvas).color;
    for (let i = 0; i < size.count; i += 1) {
      const ring = Math.sqrt((i + 0.5) / size.count);
      pen.globalAlpha = 0.65 * (1 - ring);
      pen.fillRect(size.center[0] + Math.cos(i * 2.39996323) * ring * size.radius, size.center[1] + Math.sin(i * 2.39996323) * ring * size.radius, 1.2, 1.2);
    }
  };

  // The clock of the drawing is that of the screen, kept on the sound. It waits when the sound waits.
  const follow = (passed, dt) => {
    const speaking = playing();
    let live = speaking && !!trace && !next;
    let time = speaking ? SPEAK : HUSH;
    if (speaking) {
      const real = audio.currentTime;
      still = real === heard ? still + passed : 0;
      heard = real;
      if (still < 0.05) seen.now += passed;
      const gap = real - seen.now;
      if (Math.abs(gap) < 0.09) seen.now += gap * 0.08;
      else if (seen.live > 0 && seen.stand < 0.6) [live, time] = [false, JUMP];
      else seen.now = real;
    }
    seen.live = toward(seen.live, Number(live), dt / time);
    seen.stand = toward(seen.stand, Number(up && !next), dt / STAND);
    if (next && !seen.stand && !seen.live) change();
    if (!drag) seen.spin += dt * spin;
    seen.spin += turn;
    turn *= 0.92;
  };
  const lighten = (passed) => {
    frames += 1;
    spent += passed;
    if (frames < SLOW.frames) return;
    if (spent / frames > SLOW.time) {
      if (seen.stand > 0) seen.thin = Math.min(THINNEST, seen.thin + 1);
      else seen.share = Math.max(SLOW.least, seen.share * 0.75);
    }
    [frames, spent] = [0, 0];
  };
  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    const passed = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.05, passed);
    last = now;
    seen.time += dt;
    const breath = Math.sin((seen.time * 2 * Math.PI) / BREATH.period);
    seen.breath = 1 + BREATH.depth * breath;
    seen.light = 1 + BREATH.light * breath;
    follow(passed, dt);
    lighten(passed);
    render();
  };
  // Nothing is drawn off screen, in a hidden tab, or once it is held; the sound goes on.
  const wake = () => {
    const go = near && !held && cloud && !cloud.lost && !document.hidden && !REDUCED.matches && !life.signal.aborted;
    if (go && !frame) {
      last = performance.now();
      [frames, spent] = [0, 0];
      frame = requestAnimationFrame(tick);
    } else if (!go && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    if (REDUCED.matches) render();
  };

  /* ---------- The hand, on the column ---------- */

  const place = (event) => {
    const box = canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  const onColumn = (event) => {
    if (!up || !size) return false;
    const [x, y] = place(event);
    const { radius, height, top } = size.column;
    const edge = radius * COLUMN.tilt;
    return Math.abs(x - size.center[0]) <= radius && y >= top - edge && y <= top + height + edge;
  };
  on(canvas, 'pointerdown', (event) => {
    if (!event.isPrimary || event.button || !onColumn(event)) return;
    drag = { x: event.clientX, from: [event.clientX, event.clientY] };
    canvas.setPointerCapture(event.pointerId);
  });
  on(canvas, 'pointermove', (event) => {
    if (event.pointerType === 'mouse') canvas.classList.toggle('is-over', onColumn(event));
    if (!drag || REDUCED.matches) return;
    turn += (event.clientX - drag.x) * DRAG;
    drag.x = event.clientX;
  });
  on(canvas, 'pointercancel', () => { drag = null; });
  on(canvas, 'pointerup', (event) => {
    const from = drag?.from;
    drag = null;
    if (!from || !up || Math.hypot(event.clientX - from[0], event.clientY - from[1]) >= TAP) return;
    seek(clamp((place(event)[1] - size.column.top) / size.column.height) * seconds());
  });
  on(canvas, 'keydown', (event) => {
    if (!up || event.metaKey || event.ctrlKey || event.altKey) return;
    const now = audio.currentTime;
    const to = { ArrowRight: now + KEY, ArrowDown: now + KEY, ArrowLeft: now - KEY, ArrowUp: now - KEY, Home: 0, End: seconds() - KEY }[event.key];
    if (to !== undefined) seek(to);
    else if (event.key !== ' ' && event.key !== 'Enter') return;
    else if (playing()) pause();
    else if (state === 'ended') seek(0);
    else play();
    event.preventDefault();
  });

  /* ---------- The page ---------- */

  const noticed = new IntersectionObserver((entries) => { near = entries.at(-1).isIntersecting; wake(); });
  const resized = new ResizeObserver(() => { if (measure()) render(); });
  const recolor = () => { if (measure()) render(); };
  on(document, 'visibilitychange', wake);
  on(REDUCED, 'change', () => { raise(state === 'ended' || (REDUCED.matches && playing())); wake(); recolor(); });
  on(matchMedia('(prefers-color-scheme: dark)'), 'change', recolor);
  on(canvas, 'webglcontextlost', (event) => { event.preventDefault(); wake(); });
  on(canvas, 'webglcontextrestored', () => {
    // The points of the sound went with the card: the disc is back, and the sound can be drawn again.
    cloud.setUp();
    [trace, seen.trace, seen.live, seen.stand] = [null, null, 0, 0];
    raise(false);
    if (source instanceof Blob || coming) Promise.resolve(source instanceof Blob ? source : coming).then((blob) => traceSound(blob, { pace })).then(draw, () => {});
    wake();
  });
  name();
  resized.observe(element);   // (its first call draws)
  noticed.observe(element);

  return {
    play,
    pause,
    /** Plays from this moment, in seconds. */
    seek,
    use,
    /** Holds the drawing: nothing is computed until wake(). The sound goes on. */
    rest() { held = true; wake(); },
    wake() { held = false; wake(); },
    /** 'ready', 'loading', 'playing', 'paused' or 'ended'. */
    get state() { return state; },
    /** The column stands: a touch plays a moment again. */
    get standing() { return up; },
    get time() { return audio?.currentTime ?? 0; },
    get seconds() { return seconds(); },
    /** Stops everything and leaves the page as it was. */
    stop() {
      if (life.signal.aborted) return;
      if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
      life.abort();
      cancelAnimationFrame(frame);
      URL.revokeObjectURL(address);
      noticed.disconnect();
      resized.disconnect();
      cloud?.stop();
      canvas.remove();
      element.classList.remove('is-running');
    },
  };
}

// Any CSS color, as three numbers between 0 and 1.
function rgb(color) {
  const pen = document.createElement('canvas').getContext('2d');
  pen.fillStyle = color;
  // Written back as #rrggbb. Reading a pixel is for the other colors only: some browsers answer with noise.
  const hex = /^#(..)(..)(..)$/.exec(pen.fillStyle);
  if (hex) return hex.slice(1).map((value) => parseInt(value, 16) / 255);
  pen.fillRect(0, 0, 1, 1);
  return [...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((value) => value / 255);
}

// Dark points mean a light page.
const inkOf = ([red, green, blue]) => (0.2126 * red + 0.7152 * green + 0.0722 * blue < 0.5 ? 'dark' : 'pale');
