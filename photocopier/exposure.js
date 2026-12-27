// Photocopier, by Simon Regniault. MIT License.
//
// The light meter: which greys of the original become black and white.

const WIDE = 36;
const HIGH = 48;
let meter = null;

/** The middle of the sheet counts three times. The extremes are ignored. */
export function exposure(picture, [width, height], tall) {
  if (!meter) {
    const canvas = document.createElement('canvas');
    canvas.width = WIDE;
    canvas.height = HIGH;
    meter = canvas.getContext('2d', { willReadFrequently: true });
  }
  const w = Math.min(width, height / tall);
  const h = w * tall;
  meter.drawImage(picture, (width - w) / 2, (height - h) / 2, w, h, 0, 0, WIDE, HIGH);
  const pixels = meter.getImageData(0, 0, WIDE, HIGH).data;
  meter.clearRect(0, 0, WIDE, HIGH);

  const greys = new Float32Array(256);
  let total = 0;
  for (let i = 0; i < WIDE * HIGH; i += 1) {
    const x = (i % WIDE) - WIDE / 2 + 0.5;
    const y = (Math.floor(i / WIDE) - HIGH / 2 + 0.5) / tall;
    const weight = Math.hypot(x, y) < 12.5 ? 3 : 1;
    greys[(54 * pixels[4 * i] + 183 * pixels[4 * i + 1] + 19 * pixels[4 * i + 2]) >> 8] += weight;
    total += weight;
  }
  const grey = (share) => {
    let left = total * share;
    for (let i = 0; i < 256; i += 1) {
      left -= greys[i];
      if (left <= 0) return i;
    }
    return 255;
  };

  // A flat original stays flat: the range never gets narrower than 78.
  const dark = grey(0.055);
  const light = grey(0.95);
  const span = Math.max(78, light - dark);
  const floor = Math.max(-24, Math.min(276 - span, (dark + light - span) / 2));
  return [floor / 255, (floor + span) / 255];
}
