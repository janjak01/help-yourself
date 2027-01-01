# Navigation

A few pages in one. One goes from page to page with the pill, or by sliding: the page follows the finger or the mouse, and the white case of the pill follows the page. On a phone the pill sits at the bottom, shrinks while one reads down and grows back when one scrolls up.

With it, if you like, a hollow cube that turns a quarter each time the page changes, in a different material on each page: points, contour lines on black, sections. The edge of the page cuts it in two.

## Use it

```html
<link rel="stylesheet" href="navigation.css">

<nav class="pill-nav" aria-label="Pages">
  <a href="#one">One</a>
  <a href="#two">Two</a>
  <a href="#three">Three</a>
</nav>
<main class="pill-pages">
  <section id="one">…</section>
  <section id="two">…</section>
  <section id="three">…</section>
</main>

<script type="module">
  import { startNavigation } from './navigation.js';

  const navigation = startNavigation(document.querySelector('.pill-nav'));
  // later, to remove everything:
  // navigation.stop();
</script>
```

The sections must be side by side in the same parent. For pages that fill the window, that parent should be as wide as it.

## Settings

| Option | Default | |
|---|---|---|
| `loop` | `false` | `true`: after the last page comes the first, and the other way round, with no end (three pages or more) |
| `duration` | 700 | From one page to another with the pill, in ms |
| `landingTime` | 600 | The end of a slide, once the finger is up |
| `address` | `true` | Each page has its own address (`#two`), and Back works. `false` for a small frame inside a page |
| `onMove` | – | Called at every step with the place between the pages: 0, 0.4, 1… In a loop, the count goes on: 3, 4, or below 0 |
| `onChange` | – | Called with the section that arrives |

`show(id, { time })` goes to a page by code; `place(to)` lays the pages between two of them, `settle()` brings them back. Over the pages the mouse is an open hand, closed while it pulls. In CSS: `--pill-height`, `--pill-width`, `--pill-ground`, `--pill-case`, `--pill-ring`, `--pill-hover`, `--pill-quiet`, `--pill-time`.

## The cube

`navigation.js` works without it. To add it, put a square over the pages and tell it where their edges are: copy the few lines of [`index.html`](index.html).

```js
import { startCube } from './cube.js';
const cube = startCube(element);                    // throws an error if the browser cannot draw it (WebGL2): catch it, and go on without the cube
cube.turn(0.4, [[-1, 0.3], [0.3, 1.6], [1.6, 3]]);  // the place, and for each page its left and right edges in the square
cube.stop();
```

There is no model and no image to load: the form is one formula, at the top of `cube.js`. Change it, and the three materials follow. It is only drawn while it turns. Its points are found a few thousandths of a second at a time: they come out little by little, and the page does not wait for them.

## Keyboard, reduced motion, no JavaScript

The links become tabs: one stop with Tab, then the arrow keys, Home and End. The sliding is never the only way. With reduced motion, pages change at once. Without JavaScript, the links lead to the sections, one under the other.

## Limits

- Made for two to four short names. They all get the width of the longest one, and must fit side by side on a phone.
- A page always opens at its top: positions are not remembered.
- Up and down, the finger scrolls as usual. Something that already slides sideways inside a page (a map, a gallery) will be fought over.
- The cube is drawn in black on light pages and in off-white on the second one, which is meant to be dark.

## Tested

Chrome, Firefox and WebKit (the engine of Safari) on a Mac, at phone and desktop widths. Opened on one Android phone too, in Chrome and Firefox, and on one iPhone 13, in Safari on iOS 18, inside a larger page.
