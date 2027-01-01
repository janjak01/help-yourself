# Photocopier

A scanner. The original, a photo or the camera, stays on the glass in its own colors. A bar goes down over it, and the copy comes out beside it, row after row, at the same pace. Move the original, or your face, while it passes: the copy comes out bent. The copy is always in black and white, in dots, lines or raw toner, and can be saved as an image.

## Use it

```html
<link rel="stylesheet" href="photocopier.css">

<div class="copier">
  <div class="copier__glass"></div>
  <div class="copier__sheet"></div>
</div>
<button type="button" id="camera">Use the camera</button>
<button type="button" id="scan">Scan</button>

<script type="module">
  import { startCopier } from './photocopier.js';

  const copier = startCopier(document.querySelector('.copier'));

  const photo = new Image();
  photo.src = 'portrait.webp';
  await photo.decode();
  await copier.useImage(photo);

  camera.onclick = () => copier.openCamera().catch((error) => console.log(error.reason));
  scan.onclick = async () => {
    const printed = await copier.scan();
    if (printed) console.log(await copier.toBlob());
  };
  // later, to turn the camera off and remove everything:
  // copier.stop();
</script>
```

`scan()` needs an original: a photo, as here, or the camera. `copier__glass` holds the original, `copier__sheet` the copy. Put them where you like inside the element. The glass may be wider than a sheet: the original stays in its middle, and its padding is the air around it. Without a glass, only the copy shows: call `print()`, then `reprint()`.

Keep the `.js` files together: the module imports `camera.js`, `exposure.js` and `shaders.js`. `portrait.webp` (and its small copy) is only the example.

A photo fills the sheet, straight. To choose the contrast of its print (here: a wall almost white, a clear skin, hair truly black, crisper lines):

```js
await copier.useImage(photo, { exact: true, tone: [0.72, 0.8, 0.17, 0.6] });
```

## Settings

| Option | Default | |
|---|---|---|
| `width` | 1600 | Width of the print, in px. The sheet is 3:4 |
| `duration` | 2.6 | How long the bar takes, in seconds. Half as long again for the camera |
| `finish` | `'dots'` | Or `'lines'`, `'toner'` |
| `dots` | 144 | How many dots across the copy |
| `small` | – | Under 200 px wide, the copy on the page gets fewer dots and wider lines by itself; the saved file does not change. `true` or `false` decides for it, with your own `dots` |
| `label` | English text | What a screen reader says about the glass |
| `onState` | – | Called with `'empty'`, `'ready'`, `'scanning'` or `'printed'`, and a reason when the original is lost |

## What it returns

| | |
|---|---|
| `useImage(image, options)` | Puts an `<img>`, a canvas or a `File` on the glass. Its contrast is set for you, unless `exact` is `true`. `scale`: its size (1 fills the sheet). `turn`: its angle, in radians. `tone`: the contrast of the print, `[white, gamma, black, crisp]`: the gray that prints white, without a single dot; a gamma, under 1 to lighten; the gray that prints black; how much the lines come forward. Grays go from 0 to 1 |
| `openCamera()` | Asks for the camera. Rejects with a `reason`: `'denied'`, `'missing'` or `'unavailable'` |
| `scan({ finish, sway })` | The bar passes over the original, where it was put, and its copy comes out: another scan starts from the same place. `finish`: the finish of this copy and of the next ones. With `sway`, the original slips by itself until a hand takes it. Resolves to `true` once printed |
| `print()` | Makes the copy at once, without the bar |
| `reprint(name)` | The same copy in another finish, row after row: the original is not read again. Resolves like `scan()` |
| `move(dx, dy, turn)` | Moves the original by code, in widths of the sheet and in radians |
| `nudge({ far, time })` | The original slides a little and comes back, once |
| `setFinish(name)` | Changes the finish, even after the scan |
| `toBlob(type, quality)` | The print, as a file. PNG by default |
| `reset()` | Back to the glass, with the original straight |
| `rest()`, `wake()` | Holds everything as it is, a scan included, then goes on |
| `stop()` | Leaves the page as it was |

The original moves with the mouse (the hand is open over it, closed while it holds it), a finger or the arrow keys. With Shift, the arrow keys turn it.

## The camera

- On the glass, the image of the camera is in color, like a photo. The copy beside it is in black and white, and it is what `toBlob()` gives.
- Nothing is sent anywhere: this code makes no network request. The image goes from the camera to the two canvases, in the memory of the device.
- Call `openCamera()` from a click, never on load.
- The camera goes off when the copy is done. Its last image stays on the glass until another original or `stop()`: it can be moved and copied like a photo.
- It also goes off when the tab is hidden, when the glass leaves the screen, and on `stop()`. For another try, call `openCamera()` again.
- Browsers only give the camera to pages on `https` or `localhost`.

## Keyboard, reduced motion

Once the glass has the focus, the arrow keys move the original, and with Shift they turn it. You bring the buttons, so use real ones, and show the state in an element with `role="status"`. Say when the copy is done (`onState`, `'printed'`). With reduced motion, the copy is made at once, without the moving bar.

## Credit

Imaginary portrait, generated with ChatGPT.

## Limits

- Needs WebGL2. Without it, `startCopier` throws an error: catch it and hide the feature.
- An image must come from your own domain, or allow cross-origin reading.
- On a touch screen, a vertical swipe on the glass scrolls the page: the original follows the finger from side to side.

## Tested

Chrome, Firefox and WebKit (the engine of Safari) on a Mac, at phone and desktop widths. Opened on one Android phone too, in Chrome and Firefox, and on one iPhone 13, in Safari on iOS 18, inside a larger page, without the camera. The camera was tried with the test image that Chrome can stand in for one, not with a real camera.
