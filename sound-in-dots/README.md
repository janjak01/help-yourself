# Sound in Dots

Give it a sound, it draws it live in dots, then stands it up as a column. A voice, some music, a noise: any sound will do. At rest, it is a disc of points that breathes. Once the sound has been heard, each height of the column is a moment of it: touch one to hear it again, or turn the column.

## Use it

```html
<link rel="stylesheet" href="sound-in-dots.css">

<div class="sound-in-dots"><audio src="machine-room.m4a" controls preload="none"></audio></div>
<button type="button" id="listen">Listen</button>

<script type="module">
  import { startSoundInDots } from './sound-in-dots.js';

  const button = document.querySelector('#listen');
  const drawing = startSoundInDots(document.querySelector('.sound-in-dots'), {
    label: 'A disc of dots that follows the sound.',
    onState(state) { button.textContent = state === 'playing' ? 'Pause' : 'Listen'; },
  });
  button.onclick = () => (drawing.state === 'playing' ? drawing.pause() : drawing.play());
  // later, to remove everything:
  // drawing.stop();
</script>
```

Keep the three `.js` files together. The points take the CSS `color` of the frame: black on a light page, pale on a dark one. The example lets a visitor choose or drop a sound: copy it from [`index.html`](index.html).

## Settings

None is needed.

| Option | Default | |
|---|---|---|
| `sound` | the `<audio>` in the frame | The address of the sound. Fetched at the first `play()`, never before |
| `pace` | 0.2 | Seconds from one pose of the drawing to the next. 0.4 suits a voice that reads slowly |
| `ink` | from the color of the points | `'dark'` or `'pale'`: see “Two inks” |
| `points` | `'dark'`: 10500 or 18500; `'pale'`: 9000 or 15000 | Points of the disc, with the width of the frame |
| `spin` | 0.35 | How fast the column turns, in radians a second. 0: it waits for a hand |
| `label` | – | What a screen reader says of the drawing. Without it, the drawing is hidden from it |
| `onState` | – | Called with `'loading'`, `'playing'`, `'paused'`, `'ended'` or `'ready'`, and each time the column stands or folds |

In CSS, `--sound-in-dots-ratio` sets the proportions of the frame (16 / 9 by default).

## What it returns

| | |
|---|---|
| `play()`, `pause()` | Plays, from the start or from where it was paused. Call `play()` from a click: browsers ask for one |
| `seek(seconds)` | Plays from that moment |
| `use(file)` | Takes another sound: a `File` or a `Blob`. Nothing plays by itself. Returns a promise. It rejects with the `reason` `'unreadable'`, and the former sound stays |
| `rest()`, `wake()` | Holds the drawing: nothing is computed. The sound goes on. Then draws again |
| `state`, `time`, `seconds` | What it is doing, where it is, how long the sound is |
| `standing` | `true` once the column is up |
| `stop()` | Stops everything and leaves the page as it was |

## How it draws

The low tones of the sound, and the same tones a quarter turn later, make a point that turns around a center: near it when the sound is soft, far from it when it is loud. That happens hundreds of times a second, too fast to follow. So the drawing takes one pose every fifth of a second, each chosen where the curve looks most like the pose before it, and the points glide from pose to pose, in time with the sound.

## Two inks

The same points look thinner in black on a light page than in white on a dark one. So the drawing has two sets of numbers: the dark ink has more points, larger and darker, with a smaller one in the middle and a slightly denser column. It picks the set by itself, from the CSS `color` of the points: dark points get the dark ink, pale points the other. It looks again when the visitor's system goes from light to dark. If your own button changes the color, call `stop()`, then start again. `ink` forces a set: only useful for a color in between, such as a mid gray.

## Privacy

A sound given by a visitor is read in the browser and never leaves the device: the only network request is for the sound that you chose.

## Keyboard, reduced motion, no JavaScript

Once the column stands, it is a slider: the arrow keys play it five seconds sooner or later, Home and End go to its ends, Space pauses. With reduced motion, nothing turns nor breathes: a still column shows the moment that is heard. Without WebGL 2, the disc stays still and the sound plays all the same. Without JavaScript, the player inside the frame is shown.

## Limits

- Only the first five minutes of a longer sound are played and drawn, and 60 MB of a file are read at most.
- What is far above 2400 Hz hardly shows: the drawing follows the body of a sound, not its hiss.
- It plays what the browser can read. Another file is refused, with the reason `'unreadable'`; so is a silent one.
- An address must come from your own domain, or allow cross-origin reading.
- The drawing begins a moment after the sound the first time: it is computed on the device.
- Chrome keeps 16 WebGL canvases alive at a time. Past that, the oldest one goes blank.

## Tested

Chrome, Firefox and WebKit (the engine of Safari) on a Mac, at phone and desktop widths. Opened on one Android phone too, in Chrome and Firefox, and on one iPhone 13, in Safari on iOS 18, inside a larger page. No dropped sound was tried there.

## Credit

Music: Edvard Grieg, *In the Hall of the Mountain King*, 1875, public domain. This version: every machine is synthesized in code, no recording. MIT, like the rest.
