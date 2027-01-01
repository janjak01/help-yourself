// Sound in Dots, by Simon Regniault. MIT License.
//
// trace.js: from a sound file to its drawing. The low tones of the sound, and the same a quarter turn later: together
// they are a point that turns around a center, near it when the sound is soft. The filters run in the audio engine of the
// browser; the rest goes by short steps, and the page stays smooth.

const HEAVY = 60e6;             // bytes read at most
const WHOLE = 25e6;             // a file that cannot be cut is read whole up to this many bytes
const DECODED = [16000, 44100]; // Hz: the low rate keeps the memory of a phone; some browsers refuse it
const BAND = [40, 80, 1500, 2400];   // Hz: rising between the first two, falling between the last two
const HALF = 0.04;              // seconds: half the length of the filter
const GRID = 4;                 // Hz: the step at which the filter is built
const SOFTEN = 0.76;            // brings soft and loud closer
const LOUD = 0.0045;            // the share of the sound that reaches the rim
const EDGE = 0.8;               // from there on, what is louder comes closer to the rim, and never lies on it
const SILENT = 1e-6;
const STEP = 6000;              // points between two looks at the clock
const TURN = 4;                 // ms before the page gets its turn

const smooth = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const patient = () => {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < TURN) return;
    await new Promise((done) => { setTimeout(done); });
    since = performance.now();
  };
};
const refuse = (words, reason = 'unreadable') => Object.assign(new Error(`sound in dots: ${words}`), { reason });
const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;

const decode = async (blob) => {
  for (const rate of DECODED) {
    try {
      return await new Offline(1, 1, rate).decodeAudioData(await blob.arrayBuffer());
    } catch { /* the next rate, then the caller */ }
  }
  return null;
};
// A long file is cut before it is decoded: an hour of music would fill the memory of a phone.
const open = async (blob, seconds, longest) => {
  const part = Number.isFinite(seconds) && seconds > longest ? (blob.size * longest) / seconds + 1e6 : blob.size;
  const most = Math.min(HEAVY, part);
  let buffer = await decode(blob.slice(0, most, blob.type));
  if (!buffer && most < blob.size && blob.size <= WHOLE) buffer = await decode(blob);
  if (!buffer) throw refuse('this file cannot be read as a sound');
  return buffer;
};

// Two filters: the band, and the band a quarter turn later.
const filters = async (rate, pause) => {
  const half = Math.round(HALF * rate);
  const even = new Float32Array(2 * half + 1);
  const odd = new Float32Array(2 * half + 1);
  for (let f = GRID; f < BAND[3]; f += GRID) {
    const gain = (2 * GRID * smooth(BAND[0], BAND[1], f) * (1 - smooth(BAND[2], BAND[3], f))) / rate;
    const turn = (2 * Math.PI * f) / rate;
    for (let n = 0; n <= half; n += 1) {
      even[half + n] += gain * Math.cos(turn * n);
      odd[half + n] += gain * Math.sin(turn * n);
    }
    await pause();
  }
  for (let n = 0; n <= half; n += 1) {
    const edge = 1 - smooth(0.75, 1, n / half);
    even[half + n] *= edge;
    odd[half + n] *= edge;
    even[half - n] = even[half + n];
    odd[half - n] = -odd[half + n];
  }
  return { half, even, odd };
};

const filtered = async (buffer, length, pause) => {
  const rate = buffer.sampleRate;
  const { half, even, odd } = await filters(rate, pause);
  const context = new Offline(2, length + half, rate);
  const source = new AudioBufferSourceNode(context, { buffer });
  const merger = new ChannelMergerNode(context, { numberOfInputs: 2 });
  [even, odd].forEach((kernel, side) => {
    const impulse = context.createBuffer(1, kernel.length, rate);
    impulse.copyToChannel(kernel, 0);
    source.connect(new ConvolverNode(context, { disableNormalization: true, buffer: impulse })).connect(merger, 0, side);
  });
  merger.connect(context.destination);
  source.start();
  const out = await context.startRendering();
  return { half, x: out.getChannelData(0), y: out.getChannelData(1) };
};

// A sound vibrates hundreds of times a second, far too fast to follow. So the drawing takes one pose every `pace` seconds,
// each chosen where the curve looks most like the pose before it.
const WIDE = 320;
const posesOf = async (points, length, { rate, pace, seconds }, pause) => {
  const poses = [0];
  const reach = Math.min(72, Math.floor((pace * rate) / 3));
  let before = 0;
  for (let t = pace; t < seconds + pace * 3; t += pace) {
    const middle = Math.round(t * rate);
    let at = middle;
    let best = -Infinity;
    if (middle + reach < length && middle - reach > WIDE && before > WIDE) {
      for (let shift = -reach; shift <= reach; shift += 1) {
        let likeness = 0;
        for (let i = 0; i < WIDE; i += 2) {
          const a = (before - i) * 2;
          const b = (middle + shift - i) * 2;
          likeness += points[a] * points[b] + points[a + 1] * points[b + 1];
        }
        if (likeness > best) {
          best = likeness;
          at = middle + shift;
        }
      }
    }
    poses.push(at / rate);
    before = at;
    await pause();
  }
  return poses;
};

/** blob: the file; rate: points a second; pace: seconds from one pose to the next; longest: seconds, the rest is left out;
    seconds: its length, if it is known. Resolves to { points, length, seconds, poses, pace }: points holds pairs of
    whole numbers, in full lines of 1024. Rejects with a `reason`: 'unreadable'. */
export async function traceSound(blob, { rate, pace, longest, seconds: told }) {
  const pause = patient();
  const buffer = await open(blob, told, longest);
  const seconds = Math.min(longest, buffer.duration);
  const { half, x, y } = await filtered(buffer, Math.ceil(seconds * buffer.sampleRate), pause);
  const length = Math.floor(seconds * rate);
  const ratio = buffer.sampleRate / rate;
  const pairs = new Float32Array(length * 2);
  const heights = new Float32Array(Math.ceil(length / 8));
  for (let i = 0; i < length; i += 1) {
    const place = i * ratio + half;
    const n = Math.floor(place);
    const next = Math.min(x.length - 1, n + 1);
    pairs[2 * i] = x[n] + (x[next] - x[n]) * (place - n);
    pairs[2 * i + 1] = y[n] + (y[next] - y[n]) * (place - n);
    if (i % 8 === 0) heights[i / 8] = Math.hypot(pairs[2 * i], pairs[2 * i + 1]);
    if (i % STEP === 0) await pause();
  }
  heights.sort();
  const loud = heights[Math.floor(heights.length * (1 - LOUD))] || 0;
  if (!(loud > SILENT)) throw refuse('this file is silent');
  const points = new Int16Array(Math.ceil(length / 1024) * 1024 * 2);
  for (let i = 0; i < length; i += 1) {
    const r = Math.hypot(pairs[2 * i], pairs[2 * i + 1]);
    const far = (r / loud) ** SOFTEN;
    const gain = r ? (32767 * (far < EDGE ? far : 1 - (1 - EDGE) * Math.exp((EDGE - far) / (1 - EDGE)))) / r : 0;
    points[2 * i] = pairs[2 * i] * gain;
    points[2 * i + 1] = pairs[2 * i + 1] * gain;
    if (i % STEP === 0) await pause();
  }
  return { points, length, seconds, poses: await posesOf(points, length, { rate, pace, seconds }, pause), pace };
}
