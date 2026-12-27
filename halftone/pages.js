// Halftone, by Simon Regniault. MIT License.
//
// pages.js: the halftone between two pages. The dots are laid over them, on a canvas; under the dots, one page takes
// the place of the other.
//
//   wave   a line of dots goes up and leaves the other page behind it. They grow without ever touching;
//   full   the dots grow until they hide everything, in the colour of the next page, which is then there.
//
// The same page can be shown in several places at once (a computer and a phone): draw(k) lays one moment of the
// movement, k from 0 to 1, and keeps no time of its own.

const clamp = (v) => Math.min(1, Math.max(0, v));
const CLOSED = 0.76;        // the radius, in pitches, that leaves no paper between the dots
const BAND = 0.24;          // the height of the wave, in heights of the page, on each side of its middle

export const TIME = { wave: 1.5, full: 1.1 };      // seconds

/** Where the middle of the wave is, from the top (0) to the foot (1) of the page. */
const crest = (k) => 1 + BAND - k * (1 + 2 * BAND);

const RADIUS = {
  wave(k, y) {
    const d = Math.abs(y - crest(k)) / BAND;
    return d < 1 ? 0.47 * (1 - d) ** 0.6 : 0;
  },
  full: (k, y) => clamp(k * 1.9 - (1 - y) * 0.9) * CLOSED,
};

/**
 * Lays dots over the pages of `element` (its children; position: relative). Returns { draw, clear, stop }.
 * pitch: px between two dots.
 */
export function layDots(element, { pitch = 7 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'halftone-pages__dots';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  element.append(canvas);
  const ctx = canvas.getContext('2d');

  /**
   * One moment of an effect between two pages (elements). from and to: both visible under the dots during a wave, `to`
   * only in the part already crossed. ink: the colour of the dots.
   */
  const draw = (effect, k, from, to, ink) => {
    const [width, height] = [element.clientWidth, element.clientHeight];
    if (!width) return;
    if (k <= 0 || k >= 1) { clear(); from.hidden = k >= 1; to.hidden = k < 1; return; }
    const ratio = Math.min(2, devicePixelRatio || 1);
    const size = [Math.round(width * ratio), Math.round(height * ratio)];
    if (canvas.width !== size[0] || canvas.height !== size[1]) [canvas.width, canvas.height] = size;
    canvas.hidden = false;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = ink;
    ctx.beginPath();
    for (let y = pitch / 2; y < height + pitch; y += pitch) {
      const r = RADIUS[effect](k, y / height) * pitch;
      if (r < 0.1) continue;
      for (let x = pitch / 2; x < width + pitch; x += pitch) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 2 * Math.PI); }
    }
    ctx.fill();
    from.hidden = false;
    to.hidden = effect !== 'wave';
    if (effect !== 'wave') return;
    // The other page, in the part the wave has crossed.
    to.style.zIndex = '1';
    to.style.clipPath = `inset(${(100 * clamp(crest(k))).toFixed(2)}% 0 0 0)`;
    last = to;
  };
  let last = null;
  const clear = () => {
    canvas.hidden = true;
    if (last) last.style.clipPath = last.style.zIndex = '';
    last = null;
  };
  return { draw, clear, stop() { clear(); canvas.remove(); } };
}
