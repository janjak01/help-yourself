# Help yourself

Six small things I made for my own website, the design system that holds them together, and a petty developer. Take what you like.

| | |
|---|---|
| <img src="images/halftone.webp" width="240" alt="Dunes that turn into a moon through a wave of dots"> | **[Halftone](halftone/)**<br>Images that come out of the paper in dots, and dots that carry one page into the next. |
| <img src="images/dot-drawing.webp" width="240" alt="A dandelion gone to seed, drawn with fine points"> | **[Dot Drawing](dot-drawing/)**<br>Give it an image, it draws it in points. Brush them away, or make everything fall. |
| <img src="images/photocopier.webp" width="240" alt="A portrait, and beside it its bent copy in black dots"> | **[Photocopier](photocopier/)**<br>Move the original while the light passes, and the copy comes out bent. |
| <img src="images/navigation.webp" width="240" alt="A white page and a dark one side by side, with a cube cut in two by their edge"> | **[Navigation](navigation/)**<br>Pages side by side, changed with a pill or by sliding them. The cube is optional. |
| <img src="images/long-read.webp" width="240" alt="A list of chapters beside a text, and a note that offers to go on reading"> | **[Long Read](long-read/)**<br>Contents, progress and a bookmark, for a text that takes a while. |
| <img src="images/sound-in-dots.webp" width="240" alt="A cloud of fine points stood up as a column, with one ring darker than the others"> | **[Sound in Dots](sound-in-dots/)**<br>Give it a sound, it draws it live in dots, then stands it up as a column. |
| <img src="images/design-system.webp" width="240" alt="Swatches of ink, white, grays and plum, on light and on dark"> | **[Design System](design-system/)**<br>Colors, spacing, grid, type and motion, in one CSS file. |
| <img src="images/petty-developer.webp" width="240" alt="A face made of a few black lines, wearing sunglasses"> | **[The Petty Developer](petty-developer/)**<br>A skill for Claude and ChatGPT. He makes fun of your website, proves it, then tells you what to ask your AI. |

## Try them

There is nothing to install and nothing to build. The petty developer explains himself in his own folder. For the rest, from this folder:

```sh
python3 -m http.server
```

Then open `http://localhost:8000/halftone/`, or any other folder. Opening the files directly does not work: browsers only load JavaScript modules from a server.

## Put one in a page

Copy its folder into your site. Each one stands alone. Then a stylesheet, a little HTML, and one call:

```html
<link rel="stylesheet" href="halftone/halftone.css">

<div class="halftone">
  <img src="halftone/dunes.webp" width="1818" height="1030" alt="Dunes under a clear sky">
</div>

<script type="module">
  import { startHalftone } from './halftone/halftone.js';

  const halftone = startHalftone(document.querySelector('.halftone'));
</script>
```

The five others start the same way: a `start…` function takes an element and returns a few commands. `stop()` is always one of them, and leaves the page as it was. The README of each folder has the rest: the settings, the keyboard, reduced motion, the limits. Its example is written for a page inside that folder: anywhere else, put the name of the folder in front of every file, as above.

## What you can do with it

Almost anything: use it, change it, sell what you make with it. The license is [MIT](LICENSE). It only asks you to keep the copyright notice with the code, and it comes without any warranty.

If you'd like to leave a tip, slip my name in somewhere: it'll make my day.

Simon Regniault

Made with the help of Claude and ChatGPT.

The music in [Sound in Dots](sound-in-dots/): Edvard Grieg, *In the Hall of the Mountain King*, 1875, public domain. This version: every machine is synthesized in code, no recording. MIT, like the rest.
