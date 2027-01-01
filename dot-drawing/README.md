# Dot Drawing

Give it an image: it becomes a drawing made of fine points. The mouse or a finger brushes them away, and they come softly back. A press makes everything fall to the ground, then the drawing gets up again.

## Use it

```html
<link rel="stylesheet" href="dot-drawing.css">

<button type="button" class="dot-drawing" aria-label="A teapot. Press to make it fall."><img src="teapot.jpg" alt=""></button>

<script type="module">
  import { startDotDrawing } from './dot-drawing.js';

  const drawing = startDotDrawing(document.querySelector('.dot-drawing'));
  // later, to remove everything:
  // drawing.stop();
</script>
```

`teapot.jpg` stands for an image of yours: there is none in this folder. Keep the two `.js` files together: `dot-drawing.js` imports `stipple.js`. The points take the CSS `color` of the button. The example lets a visitor choose or drop an image: copy it from [`index.html`](index.html).

## Which image?

1. **One subject, on a plain or transparent background.** An object, a logo, a silhouette, a drawing. The background goes away by itself, even a wall unevenly lit by a flash, and the subject fills the frame.
2. **Clear shapes and side light.** A face close to the camera works, even in a photo that is too dark: the contrast is set for you. A busy landscape stays recognizable, no more: crop it first.
3. **Few details, and large.** Points are about 1 px apart in the dark areas: small text turns into dust, and a panorama or a ladder is only as fine as its short side.

## Settings

None is needed.

| Option | Default | |
|---|---|---|
| `grain` | 0.8 to 1 px, with the height | Distance between two points in the darkest areas |
| `density` | 1 | How many points: 0.5, half as many, larger; the blacks stay as dark. For a small or slow screen |
| `darkness` | 1 | 0.7: lighter; 1.5: darker |
| `background` | `'auto'` | `'keep'`: never remove a plain background |
| `press` | `true` | `false`: a press does nothing. For a drawing inside a link or a button of yours |
| `ground` | 1.35 | Seconds from the press to the way back |
| `draw` | – | In place of an image: a function that gets a width, a height and how many points are wanted (1: a plain drawing, 2: twice as many), and returns a list of `[x, y]`, or `[x, y, size]` |

The dandelion of the example is drawn that way, by [`dandelion.js`](dandelion.js). You only need that file for the dandelion. The numbers of the motion are at the top of `dot-drawing.js`.

## What it returns

| | |
|---|---|
| `use(image)` | Draws another image: a `File`, a `Blob`, an `<img>` or a canvas. Returns a promise. It rejects with a `reason`: `'unreadable'` (not an image this browser can read) or `'empty'` (one flat color). The former drawing stays |
| `collapse()` | Makes the drawing fall without a press. Resolves once it is whole again |
| `gather(seconds)` | Brings every point home softly, wherever it is |
| `rest()`, `wake()` | Holds everything as it is: nothing is computed nor drawn. Then goes on |
| `stop()` | Leaves the page as it was |

In CSS, `--dot-drawing-ratio` sets the proportions of the frame (16 / 9 by default). The image is never cropped nor stretched.

## Privacy

The image is read in the browser and never leaves the device: this code makes no network request.

## Touch

A finger that slides sideways brushes the points; up and down, it scrolls the page. A tap makes the drawing fall.

## Keyboard, reduced motion, no JavaScript

Enter or Space makes the drawing fall, as a press does. Brushing needs a mouse or a finger. Use a real `<button>` with an `aria-label` that says what is drawn and what a press does. With reduced motion, the drawing is whole, still, and does not fall. Without JavaScript, the image inside the button is shown.

## Limits

- An image address must come from your own domain, or allow cross-origin reading.
- It draws what the browser can read as an image. Another file is refused, with the reason `'unreadable'`. HEIC photos were not tried.
- Images are reduced to 1600 px when they are opened.
- A subject as pale as its background keeps a fine line of points along its edge. On a noisy background, its palest edges may still go with it.
- An uneven background goes away only if it surrounds at least half of the picture in one piece: the sky of a landscape stays.
- Something in the subject that has exactly the color of the background becomes a hole. `background: 'keep'` avoids it.
- Needs WebGL. Without it, the drawing is shown still, without points.
- Chrome keeps 16 WebGL canvases alive at a time. Past that, the oldest one goes blank.

## Tested

Chrome, Firefox and WebKit (the engine of Safari) on a Mac, at phone and desktop widths. Opened on one Android phone too, in Chrome and Firefox, and on one iPhone 13, in Safari on iOS 18, inside a larger page. No dropped image was tried there.
