# Halftone

A halftone between images, in three effects:

- **reveal**: an image comes out of the paper, dot by dot;
- **wave**: a line of dots goes up, and another image is behind it. The dots grow without ever touching;
- **full**: the dots grow until everything is black, then another image comes out of the black.

The same dots can also carry a whole page into the next one: see [Between two pages](#between-two-pages).

Dots sit on a square lattice and never move. Only their size changes.

## Use it

```html
<link rel="stylesheet" href="halftone.css">

<div class="halftone">
  <img src="dunes.webp" width="1818" height="1030" alt="…">
  <img src="moon.webp" width="1818" height="1030" alt="…">
</div>

<script type="module">
  import { startHalftone } from './halftone.js';

  const halftone = startHalftone(document.querySelector('.halftone'));   // the first image appears once it is on screen
  // then, when you like:
  // halftone.wave();
  // later, to remove everything:
  // halftone.stop();
</script>
```

One image is enough for the reveal.

## Settings

| Option | Default | |
|---|---|---|
| `pitch` | 7.5 | Distance between two dots, in px |
| `arrive` | `true` | `false`: the first image is simply there |
| `paper` | `false` | `true`: nothing but the paper until you call `appear` |

## What it returns

| | |
|---|---|
| `appear(index)` | The image comes out of the paper. The one already there goes back into it first |
| `wave(index)`, `full(index)` | Another image: the next one if you give no number |
| `show(index)`, `clear()` | An image, or the paper alone, at once |
| `shown` | The rank of the image on the page |
| `rest()`, `wake()` | Holds what plays as it is, then goes on |
| `stop()` | Leaves the page as it was |

The three movements return a promise: `true` at the end, `false` if another one took over. In CSS: `--halftone-ratio`, the `color` of the element for the dots, its `background` for the paper. The durations are at the top of `halftone.js`.

## Between two pages

`pages.js` lays the dots over elements of your page, with no image to read. You give the time, so the same movement can be shown in several places at once.

```js
import { TIME, layDots } from './pages.js';

const dots = layDots(parent, { pitch: 7 });           // position: relative; the pages are its children, one over the other
dots.draw('wave', k, pageOne, pageTwo, '#181818');    // one moment, k from 0 to 1; or 'full'
dots.stop();
```

- `'wave'`: a line of dots goes up, the other page is under it. The dots never touch.
- `'full'`: the dots grow until they hide the page, in the color you give: that of the next page.

`TIME` has the durations of the example, in seconds. The page that waits is `hidden`. With reduced motion, go straight to `k = 1`.

## Keyboard, reduced motion, no JavaScript

There is nothing to operate: bring your own buttons. The dots are hidden from screen readers; only the image on the page is read, with its `alt`. With reduced motion, images change at once. Without JavaScript, the first image is simply there.

## Limits

- Images must come from your own domain, or allow cross-origin reading.
- They fill the frame and are cropped if their proportions differ (`object-fit: cover`).
- Needs WebGL2. Without it, images change at once.

The two images of the example, dunes and a moon, were computed by code. They are under the same license as the rest.

## Tested

Chrome, Firefox and WebKit (the engine of Safari) on a Mac, at phone and desktop widths. Opened on one Android phone too, in Chrome and Firefox, and on one iPhone 13, in Safari on iOS 18, inside a larger page.
