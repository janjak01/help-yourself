// Dot Drawing, by Simon Regniault. MIT License.
//
// dandelion.js: the drawing of the example. A clock of 150 seeds, a stem, and five seeds already gone. No image: the
// points are placed one by one. Any function that gives a list of [x, y] for a width and a height will do.

import { mulberry } from './stipple.js';

// many: 1, the plain drawing; 2, twice as many points, closer and finer.
export function dandelion(width, height, many = 1) {
  const random = mulberry(7);
  const points = [];
  const step = Math.min(2.35, Math.max(1.95, 2.05 + (height - 213) / 977)) / Math.sqrt(many);   // px between two points
  const hairs = Math.round(13 * Math.sqrt(many));
  const radius = height * 0.335;
  const [cx, cy] = [width * 0.47, height * 0.4];

  // Fine points show the least regularity: each hair starts a little further, and shakes more, or the fans draw rings.
  const fine = many > 1;
  const shake = fine ? 0.8 : 0.35;
  const line = (x0, y0, x1, y1, gap) => {
    const late = fine ? random() : 0;
    const n = Math.max(1, Math.floor(Math.hypot(x1 - x0, y1 - y0) / gap));
    for (let i = 0; i <= n; i += 1) points.push([x0 + (x1 - x0) * (i + late) / n + (random() - 0.5) * shake, y0 + (y1 - y0) * (i + late) / n + (random() - 0.5) * shake]);
  };
  // A seed: its thread, and a fan of hairs (thirteen in the plain drawing).
  const seed = (x0, y0, x1, y1, gap) => {
    line(x0, y0, x1, y1, gap * 1.5);
    const way = Math.atan2(y1 - y0, x1 - x0);
    for (let i = 0; i < hairs; i += 1) {
      const a = way + ((i + (fine ? random() - 0.5 : 0)) / (hairs - 1) - 0.5) * 2.5;
      const long = radius * 0.2 * (0.8 + 0.3 * random());
      line(x1, y1, x1 + Math.cos(a) * long, y1 + Math.sin(a) * long, gap);
    }
  };

  // The clock: seeds spread evenly on a ball; some have left on the right. Those behind are lighter.
  for (let i = 0; i < 150; i += 1) {
    const z = 1 - 2 * (i + 0.5) / 150;
    const flat = Math.sqrt(1 - z * z);
    const [x, y] = [flat * Math.cos(i * 2.39996), flat * Math.sin(i * 2.39996)];
    if (x > 0.45 && y < 0.1 && random() < 0.55) continue;
    seed(cx + x * radius * 0.1, cy + y * radius * 0.1, cx + x * radius * 0.8, cy + y * radius * 0.8, step * (1.9 - 0.45 * (z + 1)));
  }
  // The heart.
  for (let i = 0; i < height * 2.2 * many; i += 1) {
    const a = random() * 2 * Math.PI;
    const far = Math.sqrt(random()) * radius * 0.12;
    points.push([cx + Math.cos(a) * far, cy + Math.sin(a) * far]);
  }
  // The stem.
  for (let y = cy + radius * 0.1; y < height * 0.985; y += step * 0.2 / Math.sqrt(many)) {
    const k = (y - cy) / (height - cy);
    points.push([cx - Math.sin(k * 2.2) * height * 0.05 + (random() - 0.5) * height * 0.011, y]);
  }
  // The five that fly away, closer in a narrow frame. (A small plain drawing lets the last ones leave it.)
  const room = fine || width / height < 1.3 ? Math.min(1, (width - cx - radius * (fine ? 0.8 : 0.62)) / (height * 0.69)) : 1;
  for (const [x, y, a] of [[0.3, -0.33, 0.3], [0.52, -0.2, 0.5], [0.66, -0.36, 0.2], [0.86, -0.27, 0.45], [0.45, 0.05, 0.6]]) {
    const [px, py] = [cx + radius * 0.55 + x * height * 0.8 * room, cy + y * height * 0.8];
    seed(px - Math.cos(a) * radius * 0.36, py + Math.sin(a + 0.5) * radius * 0.36, px, py, step);
  }
  return points;
}
