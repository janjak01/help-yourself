// Dot Drawing, by Simon Regniault. MIT License.
//
// stipple.js: from an image to points, the way an engraver would do it.
//
// 1. A plain background is recognized and removed, even unevenly lit (a wall
//    in the light of a flash); transparency is kept.
// 2. The contrast is set from the subject alone, and contours are redrawn.
// 3. Fine dots are laid down: almost touching where the image is dark, almost
//    none where it is light. They push each other apart: no row, no grid.
//
// Nothing leaves the device: no request is made from here.

const KEEP = 1600;           // px: larger images are reduced once, when they are opened
const MOST = [34000, 60000]; // the most points: small elements, large ones (times `many`)
const DARK = 0.87;           // how black the darkest places are

/* ---------- Opening ---------- */

const fail = (reason, message) => Object.assign(new Error(message), { reason });

/** A File, a Blob, an <img> or a canvas, as a canvas of a reasonable size. */
export async function openImage(source) {
  let image = source;
  let address = '';
  if (source instanceof Blob) {
    address = URL.createObjectURL(source);
    image = new Image();
    image.src = address;
  }
  try {
    // (An <img> follows the orientation written by phones, and an SVG inside one cannot run code.)
    if (image instanceof HTMLImageElement) {
      await image.decode();
      await image.decode(); // (After the first one, Safari sometimes still draws an empty picture.)
    }
    const width = image.naturalWidth || image.width || 800;
    const height = image.naturalHeight || image.height || 800;
    const scale = Math.min(1, KEEP / Math.max(width, height)) * (width < 400 && /svg/.test(source.type || '') ? 3 : 1);
    return sheet(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), (ctx, w, h) => ctx.drawImage(image, 0, 0, w, h));
  } catch {
    throw fail('unreadable', 'dot drawing: this file cannot be read as an image');
  } finally {
    if (address) URL.revokeObjectURL(address);
  }
}

const sheet = (width, height, paint) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  paint(ctx, width, height);
  return canvas;
};

/* ---------- From the image to the points ---------- */

/** The points of an image (a canvas) shown in a frame: [x, y, size], in px; size: 1 for a middle gray. */
export function stipple(image, { width, height, grain, many = 1, background, darkness }) {
  const found = lookAt(image, background);
  const { box } = found;

  // The subject, whole and centered in the frame.
  const fit = Math.min(width / box.width, height / box.height);
  const w = box.width * fit;
  const h = box.height * fit;
  const cell = Math.max(1.3 / Math.sqrt(many), Math.sqrt((w * h) / (200000 * many)));       // px: the grays are read this finely
  const cols = Math.max(2, Math.round(w / cell));
  const rows = Math.max(2, Math.round(h / cell));
  const small = sheet(cols, rows, (ctx) => ctx.drawImage(image, box.x, box.y, box.width, box.height, 0, 0, cols, rows));
  const ink = tones(small.getContext('2d').getImageData(0, 0, cols, rows).data, cols, rows, found);
  // From a gray to a number of dots: those that overlap darken less and less, the darkest places need many more.
  let sum = 0;
  for (let k = 0; k < ink.length; k += 1) {
    if (ink[k] && darkness !== 1) ink[k] **= 1 / darkness;
    const v = Math.min(1, ink[k]);
    ink[k] = 0.5 * v + 0.5 * Math.log(1 - DARK * v) / Math.log(1 - DARK);
    sum += ink[k];
  }
  const most = many * MOST[width * height > 250000 ? 1 : 0];
  const gap = Math.max(grain, Math.sqrt((sum * (w / cols) * (h / rows)) / most));   // px between two dots, in the black
  return scatter(ink, cols, rows, gap, [w, h], (width - w) / 2, (height - h) / 2);
}

const light = (p, k) => (0.2126 * p[k] + 0.7152 * p[k + 1] + 0.0722 * p[k + 2]) / 255;
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const far = (p, k, c) => Math.hypot(p[k] - c[0], p[k + 1] - c[1], p[k + 2] - c[2]) / 441.7;   // 0 to 1

/* ---------- The background ---------- */

// A background unevenly lit is a color that changes slowly: a surface of the first degree, then of the second.
const TERMS = 6;
const terms = (x, y, degree, t) => { t[0] = 1; t[1] = x; t[2] = y; if (degree > 1) { t[3] = x * x; t[4] = x * y; t[5] = y * y; } return t; };
// The surface that passes closest to these cells (their ranks): least squares, the three colors at once.
function surface(p, cols, rows, cells, degree) {
  const n = degree > 1 ? TERMS : 3;
  const m = Array.from({ length: n }, () => new Float64Array(n + 3));
  const t = new Float64Array(TERMS);
  for (const i of cells) {
    terms((i % cols) / cols - 0.5, Math.floor(i / cols) / rows - 0.5, degree, t);
    for (let a = 0; a < n; a += 1) {
      for (let b = 0; b < n; b += 1) m[a][b] += t[a] * t[b];
      for (let c = 0; c < 3; c += 1) m[a][n + c] += t[a] * p[4 * i + c];
    }
  }
  for (let a = 0; a < n; a += 1) {
    m[a][a] += 1e-6 * cells.length;
    for (let b = 0; b < n; b += 1) {
      if (a === b) continue;
      const k = m[b][a] / m[a][a];
      for (let c = a; c < n + 3; c += 1) m[b][c] -= k * m[a][c];
    }
  }
  const of = m.map((row, a) => [0, 1, 2].map((c) => row[n + c] / row[a]));
  return (x, y, to = [0, 0, 0]) => {
    terms(x, y, degree, t);
    for (let c = 0; c < 3; c += 1) { to[c] = 0; for (let a = 0; a < n; a += 1) to[c] += t[a] * of[a][c]; }
    return to;
  };
}

// The edges are not of one color: is it the same wall, lit unevenly? First the plane that most of them share, then the
// surface it becomes as the wall is followed inside the picture. Null if there is none.
function uneven(p, cols, rows, edge, reach) {
  const random = mulberry(3);
  const cells = edge.map((k) => k / 4);
  const here = [0, 0, 0];
  const gap = (at, i) => far(p, 4 * i, at((i % cols) / cols - 0.5, Math.floor(i / cols) / rows - 0.5, here));
  // (A wall changes slowly: a steep surface would go from the wall to the coat.)
  const steep = (at) => { const middle = at(0, 0)[1]; return [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].some(([x, y]) => Math.abs(at(x, y)[1] - middle) > 51); };
  const some = cells.filter((_, k) => k % 3 === 0);
  let [best, most] = [null, 0];
  for (let k = 0; k < 160; k += 1) {
    const at = surface(p, cols, rows, [0, 1, 2].map(() => cells[Math.floor(random() * cells.length)]), 1);
    if (steep(at)) continue;
    let like = 0;
    for (const i of some) if (gap(at, i) < 0.055 * reach) like += 1;
    if (like > most) [best, most] = [at, like];
  }
  if (most < 0.3 * some.length) return null;
  let wall = cells.filter((i) => gap(best, i) < 0.055 * reach);
  const ground = { wall: null, reach, same: 0, from: new Set(wall), cols };
  for (const [degree, wide] of [[1, 0.075], [1, 0.075], [2, 0.07], [2, 0.065], [2, 0.06], [2, 0.055]]) {
    const at = surface(p, cols, rows, wall, degree);
    // (Never much lighter nor darker than what was seen of the wall: under a dark coat, the surface is only a guess.)
    const seen = [0, 1, 2].map((c) => { const all = wall.map((i) => p[4 * i + c]).sort((a, b) => a - b); return [all[Math.floor(0.01 * all.length)] - 12, all[Math.floor(0.99 * all.length)] + 12]; });
    ground.wall = (x, y, to) => { at(x, y, to); for (let c = 0; c < 3; c += 1) to[c] = Math.min(seen[c][1], Math.max(seen[c][0], to[c])); return to; };
    ground.same = wide * reach;
    const mask = subject(p, cols, rows, ground);
    wall = [];
    for (let i = 0; i < mask.length; i += 3) if (!mask[i]) wall.push(i);     // (one in three says enough)
    if (wall.length < 0.03 * mask.length) return null;
  }
  // It must go around at least half of the picture, in one piece: more than the sky of a landscape does.
  const loop = [];
  for (let i = 0; i < cols; i += 1) loop.push(i);
  for (let j = 1; j < rows; j += 1) loop.push(j * cols + cols - 1);
  for (let i = cols - 2; i >= 0; i -= 1) loop.push((rows - 1) * cols + i);
  for (let j = rows - 2; j > 0; j -= 1) loop.push(j * cols);
  let [like, run, holes] = [0, 0, 0];
  for (let k = 0; k < 2 * loop.length; k += 1) {
    if (gap(ground.wall, loop[k % loop.length]) < ground.same) { run += 1 + holes; holes = 0; } else holes += 1;
    if (holes > 0.015 * loop.length) { run = 0; holes = 0; }
    like = Math.max(like, run / loop.length);
  }
  const own = wall.map((i) => gap(ground.wall, i)).sort((a, b) => a - b);
  ground.same = Math.min(0.06 * reach, Math.max(0.02, 3 * own[Math.floor(0.8 * own.length)]));
  const middle = wall.reduce((total, i) => total + light(p, 4 * i), 0) / wall.length;
  return like >= (middle < 0.4 ? 0.85 : 0.5) ? ground : null;
}

// A first look at a small copy: is it cut out, is its background plain, where is the subject?
function lookAt(image, background) {
  const scale = Math.min(1, 240 / Math.max(image.width, image.height));
  const cols = Math.max(2, Math.round(image.width * scale));
  const rows = Math.max(2, Math.round(image.height * scale));
  const p = sheet(cols, rows, (ctx) => ctx.drawImage(image, 0, 0, cols, rows)).getContext('2d').getImageData(0, 0, cols, rows).data;
  const whole = { box: { x: 0, y: 0, width: image.width, height: image.height }, cut: false, ground: null };

  let clear = 0;
  for (let k = 3; k < p.length; k += 4) if (p[k] < 128) clear += 1;
  const cut = clear > 0.01 * cols * rows;
  let ground = null;
  if (!cut) {
    if (background === 'keep') return whole;
    // The color of the edges, if most of them share one.
    const edge = [];
    for (let j = 0; j < rows; j += 1) for (let i = 0; i < cols; i += 1) if (i < 2 || j < 2 || i >= cols - 2 || j >= rows - 2) edge.push(4 * (j * cols + i));
    const middle = [0, 1, 2].map((c) => edge.map((k) => p[k + c]).sort((a, b) => a - b)[edge.length >> 1]);
    // (In a dark photo every color is close to every other: the tolerance follows the contrast.)
    const grays = Float32Array.from({ length: p.length / 4 }, (_, i) => light(p, 4 * i)).sort();
    const contrast = grays[Math.floor(0.98 * grays.length)] - grays[Math.floor(0.02 * grays.length)];
    middle.reach = Math.min(1, Math.max(0.12, contrast / 0.6));
    const near = edge.map((k) => far(p, k, middle)).filter((d) => d < 0.09 * middle.reach).sort((a, b) => a - b);
    const plain = near.length >= (light(middle, 0) < 0.4 ? 0.85 : 0.62) * edge.length;
    // What still counts as the background: as much as it varies by itself, no more. On a clean white sheet, an almost
    // white edge belongs to the subject.
    if (plain) middle.same = Math.min(0.07 * middle.reach, Math.max(0.011, 2.5 * near[Math.floor(0.85 * near.length)]));
    ground = plain ? middle : uneven(p, cols, rows, edge, middle.reach);
    if (!ground) return whole;
  }
  const mask = subject(p, cols, rows, ground);
  let [left, top, right, bottom, kept] = [cols, rows, -1, -1, 0];
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      if (mask[j * cols + i] < 0.5) continue;
      left = Math.min(left, i); right = Math.max(right, i); top = Math.min(top, j); bottom = Math.max(bottom, j);
      kept += 1;
    }
  }
  if (!kept) return whole;
  const room = 0.02 * Math.max(right - left, bottom - top) + 1.5;
  const x = Math.max(0, left - room) / scale;
  const y = Math.max(0, top - room) / scale;
  const box = { x, y, width: Math.min(image.width, (right + 1 + room) / scale) - x, height: Math.min(image.height, (bottom + 1 + room) / scale) - y };
  return { cut, ground, box, part: [x / image.width, y / image.height, box.width / image.width, box.height / image.height] };
}

// 1 on the subject, 0 on the background. A plain background is flooded from the
// edges: it may change slowly (a soft shadow), it stops at a contour. part: what these cells show of the whole image.
function subject(p, cols, rows, ground, part = [0, 0, 1, 1]) {
  const mask = Float32Array.from({ length: cols * rows }, (_, i) => p[4 * i + 3] / 255);
  if (!ground) return mask;
  const { reach, same } = ground;
  const { wall } = ground;
  const here = [0, 0, 0];
  const [left, top, wide, high] = part;
  const away = (i) => far(p, 4 * i, wall ? wall(left + ((i % cols) / cols) * wide - 0.5, top + (Math.floor(i / cols) / rows) * high - 0.5, here) : ground);
  // Nothing sharp around this place, in any direction: a shadow, not a contour (which may be faint, or run along).
  const least = Math.max(0.004, 0.2 * same) * Math.min(1, 222 / Math.max(cols, rows));
  const calm = (i) => [i % cols ? i - 1 : i, i % cols < cols - 1 ? i + 1 : i, i >= cols ? i - cols : i, i < cols * (rows - 1) ? i + cols : i]
    .every((k) => far(p, 4 * i, [p[4 * k], p[4 * k + 1], p[4 * k + 2]]) < least);
  const queue = [];
  const take = (i, from) => {
    if (!mask[i] || (from < 0 && part[2] === 1 && cols === ground.cols && !ground.from.has(i))) return;
    const d = away(i);
    const soft = from >= 0 && d < (wall ? 1.6 * same : 0.3 * reach) && calm(i);
    if (d < same || soft) {
      mask[i] = 0;
      queue.push(i);
    }
  };
  for (let i = 0; i < cols; i += 1) { take(i, -1); take((rows - 1) * cols + i, -1); }
  for (let j = 0; j < rows; j += 1) { take(j * cols, -1); take(j * cols + cols - 1, -1); }
  while (queue.length) {
    const i = queue.pop();
    if (i % cols) take(i - 1, i);
    if (i % cols < cols - 1) take(i + 1, i);
    if (i >= cols) take(i - cols, i);
    if (i < cols * (rows - 1)) take(i + cols, i);
  }
  // The same color inside the subject: the hole of a letter, the gap of a ladder.
  if (wall) dust(mask, cols, rows);        // (in front of an uneven wall, nothing inside: a face often has its gray)
  else for (let i = 0; i < mask.length; i += 1) if (mask[i]) mask[i] = smooth(0.35 * same, same, away(i));
  return mask;
}

// What is left of the wall: a crack, a stain, a corner. Islands far smaller than the subject go.
function dust(mask, cols, rows) {
  const seen = new Uint8Array(mask.length);
  const islands = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (seen[start] || !mask[start]) continue;
    const island = [start];
    seen[start] = 1;
    for (let k = 0; k < island.length; k += 1) {
      const i = island[k];
      for (const j of [i % cols ? i - 1 : i, i % cols < cols - 1 ? i + 1 : i, i - cols, i + cols]) {
        if (j >= 0 && j < mask.length && mask[j] && !seen[j]) { seen[j] = 1; island.push(j); }
      }
    }
    islands.push(island);
  }
  const most = islands.reduce((big, one) => Math.max(big, one.length), 0);
  for (const island of islands) if (island.length < 0.03 * most) for (const i of island) mask[i] = 0;
}

// How much ink each cell needs, from 0 to 1.
function tones(p, cols, rows, { cut, ground, part }) {
  const n = cols * rows;
  const mask = subject(p, cols, rows, ground, part);
  const L = Float32Array.from({ length: n }, (_, i) => light(p, 4 * i));
  const inside = [];
  for (let i = 0; i < n; i += 1) if (mask[i] > 0.6) inside.push(L[i]);
  if (!inside.length) return new Float32Array(n);
  inside.sort((a, b) => a - b);
  const at = (q) => inside[Math.min(inside.length - 1, Math.floor(q * inside.length))];
  const free = cut || !!ground;
  // Flat shapes in a few colors (a logo, a poster) keep their own grays; a photo is stretched.
  const bins = new Array(25).fill(0);
  for (const v of inside) bins[Math.round(24 * v)] += 1;
  const few = bins.sort((a, b) => b - a).slice(0, 5).reduce((a, b) => a + b, 0) > 0.88 * inside.length;
  const [low, high] = [at(0.02), few ? Math.max(at(0.98), free ? 1 : 0) : at(free ? 0.98 : 0.9)];   // (a clear sky stays white)

  if (!free && high - low < 0.03) return new Float32Array(n);   // (a blank picture)

  // One flat color, whatever it is: a logo, a silhouette. Full ink.
  if (free && at(0.9) - at(0.1) < 0.1) return mask.map((m) => 0.94 * m);

  // Mostly light flat shapes, cut out or on a dark ground: white must become ink.
  let flat = 0;
  for (const v of inside) if (Math.abs(v - at(0.5)) < 0.06) flat += 1;
  const negative = free && at(0.5) > 0.7 && flat > 0.6 * inside.length && (cut || (!ground.wall && light(ground, 0) < 0.4));

  const range = Math.max(0.08, high - low);
  let T = L.map((v, i) => { const t = clamp((v - low) / range); return 1 + mask[i] * ((negative ? 1 - t : t) - 1); });

  // Local contrast: each area is compared with what surrounds it.
  const size = Math.max(cols, rows);
  const around = blur(T, cols, rows, Math.round(size * 0.07), mask);
  T = T.map((v, i) => clamp(v + 0.45 * (v - around[i])));

  // The exposure: brought to the same mean gray, for a dark photo as for a light one.
  let sum = 0;
  let weight = 0;
  for (let i = 0; i < n; i += 1) { sum += mask[i] * (1 - T[i]); weight += mask[i]; }
  const mean = Math.min(0.97, Math.max(0.03, sum / weight));
  const gamma = Math.min(2.6, Math.max(0.6, Math.log(0.36) / Math.log(mean)));

  // Contours: a thin line on the dark side of each edge.
  const near = blur(T, cols, rows, 1);
  const wide = blur(T, cols, rows, Math.max(2, Math.round(size / 160)));
  const lines = T.map((v, i) => smooth(0.035, 0.16, wide[i] - 0.5 * (near[i] + v)));
  // (A busy picture has contours everywhere: they are held back, the grays speak.)
  const busy = lines.reduce((total, v) => total + v, 0) / weight;
  const strength = free ? 0.8 : 0.8 * Math.min(1, 0.05 / Math.max(0.001, busy));
  // Where the edge of the subject is as light as what surrounds it, nothing would say where it ends: a fine line of dots.
  const full = free ? blur(mask, cols, rows, Math.max(1, Math.round(size / 260))) : null;
  const rim = (i) => 0.42 * mask[i] * smooth(0.12, 0.42, 1 - full[i]);
  return T.map((v, i) => {
    const gray = (1 - v) ** gamma;
    let tone = 0.65 * gray + 0.35 * smooth(0.02, 1.02, gray);
    tone *= smooth(0.02, 0.1, tone);
    let ink = tone + (1 - tone) * strength * lines[i];
    if (free) return Math.max(ink, 0.05, rim(i)) * mask[i];
    // A whole picture has no hard border: its dots thin out near the edges.
    const x = i % cols;
    const y = (i - x) / cols;
    const border = Math.min(x + 0.5, cols - x - 0.5, y + 0.5, rows - y - 0.5) / Math.min(cols, rows);
    ink *= smooth(0, 0.07, border);
    return ink;
  });
}

// Two passes of a box blur: close to a Gaussian. With `mask`, only the subject counts.
function blur(values, cols, rows, radius, mask) {
  const pass = (from, across) => {
    const to = new Float32Array(from.length);
    const [length, lines, next, jump] = across ? [cols, rows, 1, cols] : [rows, cols, cols, 1];
    for (let line = 0; line < lines; line += 1) {
      let sum = 0;
      const get = (i) => from[line * jump + Math.min(length - 1, Math.max(0, i)) * next];
      for (let i = -radius; i <= radius; i += 1) sum += get(i);
      for (let i = 0; i < length; i += 1) {
        to[line * jump + i * next] = sum / (2 * radius + 1);
        sum += get(i + radius + 1) - get(i - radius);
      }
    }
    return to;
  };
  const four = (v) => pass(pass(pass(pass(v, true), false), true), false);
  if (!mask) return four(values);
  const weight = four(mask);
  return four(values.map((v, i) => v * mask[i])).map((v, i) => (weight[i] > 0.001 ? v / weight[i] : values[i]));
}

// The dots. First as many as each place needs: the number still owed is handed to the next cells (error diffusion, in
// alternate directions). Then each dot pushes away those that are too close for the gray of the place: the rows of the
// cells go, what is left is an even grain, without any direction.
function scatter(ink, cols, rows, gap, [w, h], left, top) {
  const random = mulberry(7);
  const step = 0.78 * gap;
  const [across, down] = [Math.max(2, Math.round(w / step)), Math.max(2, Math.round(h / step))];
  const [sx, sy] = [cols / w, rows / h];
  // The gray anywhere, between the cells where it is known.
  const at = (x, y) => {
    const [u, v] = [Math.min(cols - 1.001, Math.max(0, x * sx - 0.5)), Math.min(rows - 1.001, Math.max(0, y * sy - 0.5))];
    const [i, j] = [u | 0, v | 0];
    const [a, b, k] = [u - i, v - j, j * cols + i];
    return (ink[k] * (1 - a) + ink[k + 1] * a) * (1 - b) + (ink[k + cols] * (1 - a) + ink[k + cols + 1] * a) * b;
  };
  const share = (step * step) / (gap * gap);       // of the cells, filled in the black
  const [X, Y, V] = [[], [], []];
  let row = new Float32Array(across + 2);
  let below = new Float32Array(across + 2);
  for (let j = 0; j < down; j += 1) {
    const way = j % 2 ? -1 : 1;
    for (let c = 0; c < across; c += 1) {
      const i = way > 0 ? c : across - 1 - c;
      const gray = at((i + 0.5) * step, (j + 0.5) * step);
      const some = gray > 0.004;
      const owed = gray * share + row[i + 1];
      const put = some && owed > 0.5 + (1 - 0.5 * gray) * (random() - 0.5) ? 1 : 0;
      const error = some ? owed - put : 0;
      row[i + 1 + way] += error * 0.4375;
      below[i + 1 - way] += error * 0.1875;
      below[i + 1] += error * 0.3125;
      below[i + 1 + way] += error * 0.0625;
      if (!put) continue;
      X.push((i + random()) * step);
      Y.push((j + random()) * step);
      V.push(gray);
    }
    [row, below] = [below, row.fill(0)];
  }

  // The dots of each square of 3 gaps, as chains: a dot looks at its neighbors only.
  const n = X.length;
  const side = 3 * gap;
  const [wide, high] = [Math.ceil(w / side) + 1, Math.ceil(h / side) + 1];
  const next = new Int32Array(n);
  for (let pass = 0; pass < 4; pass += 1) {
    const first = new Int32Array(wide * high).fill(-1);
    const square = (i) => Math.min(high - 1, Math.max(0, (Y[i] / side) | 0)) * wide + Math.min(wide - 1, Math.max(0, (X[i] / side) | 0));
    for (let i = 0; i < n; i += 1) { const k = square(i); next[i] = first[k]; first[k] = i; }
    for (let i = 0; i < n; i += 1) {
      const room = Math.min(side, (1.02 * gap) / Math.sqrt(Math.max(0.05, V[i])));
      const [qx, qy] = [(X[i] / side) | 0, (Y[i] / side) | 0];
      let [mx, my] = [0, 0];
      for (let b = Math.max(0, qy - 1); b <= Math.min(high - 1, qy + 1); b += 1) {
        for (let a = Math.max(0, qx - 1); a <= Math.min(wide - 1, qx + 1); a += 1) {
          for (let k = first[b * wide + a]; k >= 0; k = next[k]) {
            const [dx, dy] = [X[i] - X[k], Y[i] - Y[k]];
            const d2 = dx * dx + dy * dy;
            if (k === i || d2 >= room * room) continue;
            const d = Math.sqrt(d2) + 1e-6;
            const push = (0.32 * (room - d)) / d;
            mx += dx * push;
            my += dy * push;
          }
        }
      }
      const long = Math.hypot(mx, my);
      const most = long > 0.5 * gap ? (0.5 * gap) / long : 1;
      const [x, y] = [X[i] + mx * most, Y[i] + my * most];
      if (x < 0 || y < 0 || x > w || y > h || at(x, y) < 0.6 * V[i]) continue;      // (a contour stays sharp)
      X[i] = x;
      Y[i] = y;
    }
  }
  return X.map((x, i) => [left + x, top + Y[i], 0.8 + 0.42 * Math.sqrt(V[i])]);
}

/** A small seeded random generator: the same image always gives the same points. */
export function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
