# Year Counter

A year that sticks to the top of a story and follows the reading. It counts like a mechanical counter, one jump at a time, forwards or backwards.

## Use it

```html
<link rel="stylesheet" href="year-counter.css">

<section class="year-counter">
  <div class="year-counter__band" aria-hidden="true">
    <span class="year-counter__year">1900</span>
    <span class="year-counter__caption">A date</span>
  </div>
  <p data-year="1900" data-caption="A date">1900. …</p>
  <p data-year="1925" data-caption="Another date">1925. …</p>
</section>

<script type="module">
  import { startYearCounter } from './year-counter.js';

  const counter = startYearCounter(document.querySelector('.year-counter'));
  // later, to remove everything:
  counter.stop();
</script>
```

Put `data-year` on any element, in the order of the page. `data-caption` is optional, and so is the caption line.

## Settings

| Option | Default | |
|---|---|---|
| `step` | 90 | Time between two jumps, in ms |
| `longest` | 1200 | About the longest count, in ms. A long way takes larger jumps |
| `line` | 0.1 | Where the reading line is, between the band (0) and the bottom of the screen (1) |
| `scroller` | the window | The element that scrolls, if the text has its own box |
| `onChange` | – | Called each time something is written, with `{ year, caption, item }` |

The element being read has the class `is-current`.

In CSS: `--year-counter-top` if a header already sticks to the top, `--year-counter-ground` for the colour behind the year.

## Keyboard, reduced motion, no JavaScript

There is nothing to operate: the counter follows the scroll, however one scrolls. The band is decoration, hidden from screen readers. **Your text must say the year itself.** With reduced motion, the counter goes straight to the year. Without JavaScript, the band keeps the year you wrote in it.

## Limits

- Years are positive whole numbers.
- A short last paragraph may never reach the reading line. Leave some room after it, or raise `line`.
- `position: sticky` needs every parent to have a visible overflow.

## Tested

Chrome on a Mac, at phone and desktop widths. Not tried in Safari, in Firefox, or on a real phone.
