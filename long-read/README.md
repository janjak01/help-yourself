# Long Read

What a long text needs around it:

- **contents**: a column beside the text on a wide screen, a bar with the current chapter that unfolds on a phone;
- **progress**: a thin line that fills as one reads;
- **a bookmark**: a reader who comes back is told where they were (“You were at “Chapter three”. Continue reading →”), and can go on from there, or close the note.

## Use it

```html
<link rel="stylesheet" href="long-read.css">

<div class="long-read">
  <nav class="long-read__nav" aria-label="Chapters">
    <ol>
      <li><a href="#one">Chapter one</a></li>
      <li><a href="#two">Chapter two</a></li>
    </ol>
  </nav>
  <article class="long-read__text">
    <section id="one">…</section>
    <section id="two">…</section>
  </article>
</div>

<script type="module">
  import { startLongRead } from './long-read.js';

  const reading = startLongRead(document.querySelector('.long-read'));
  // later, to remove everything:
  // reading.stop();
</script>
```

You write one list of links. The script uses it for both layouts.

## Settings

| Option | Default | |
|---|---|---|
| `key` | from the address and the `id` of the element | Where the bookmark is kept in `localStorage` |
| `days` | 30 | How long the bookmark lasts |
| `line` | 0.35 | The reading line, from the top (0) to the bottom (1) of the screen |
| `scroller` | the window | The element that scrolls, if the text has its own box |
| `go(chapter)` | at once | How to travel to a chapter, if you have your own animated scroll |
| `address` | `true` | `false`: the chapters do not go into the address of the page |
| `labels` | English | `contents`, `resume` (with `{title}`), `link`, `close` |

`forget()` erases the bookmark. In CSS: `--long-read-top` if a header already sticks to the top, `--long-read-ground` for the color behind the bar.

## Keyboard, reduced motion, no JavaScript

Plain links, a real button with `aria-expanded`, `aria-current` on the chapter being read. Escape closes the list. With reduced motion, the list opens at once. Without JavaScript, the list and the text are both there.

## Limits

- The bookmark remembers the chapter, not the line. It appears from the second chapter on, and is forgotten at the end of the text.
- It stays in the reader's browser and is never sent. Say so in your privacy page if you have one.
- Several texts on one page: give each `.long-read` its own `id`.
- `position: sticky` needs every parent to have a visible overflow.

## Tested

Chrome, Firefox and WebKit (the engine of Safari) on a Mac, at phone and desktop widths. Opened on one Android phone too, in Chrome and Firefox, and on one iPhone 13, in Safari on iOS 18, inside a larger page.
