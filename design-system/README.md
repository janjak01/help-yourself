# Design System

Colors, spacing, a twelve-column grid, a type scale, durations and one curve. One file of CSS variables, no JavaScript, no class to learn.

## Use it

```html
<link rel="stylesheet" href="design-system.css">
```

```css
.card {
  padding: var(--space-24);
  color: var(--ink);
  background: var(--pale);
  transition: background var(--duration-quick) var(--ease);
}
```

The grid is a value, not a class:

```css
.grid {
  display: grid;
  grid-template-columns: var(--columns);
  column-gap: var(--gutter);
  padding-inline: var(--margin);
}
```

## Links

The file styles no link. These are the rules that go with it:

- Under the mouse, a title in the display font changes color, and that is all. A small link changes color and gets an underline.
- In a sentence, a link is always underlined: color alone is not enough to find it.
- With the keyboard, every link is underlined, titles included.

The color is `--accent`.

## Change it

Change the palette at the top of the file. Your styles should read the roles (`--ink`, `--ground`, `--pale`, `--gray`, `--accent`), so a dark area only needs `data-ground="dark"`.

To use your own font, change `--font-text` and, for large text, `--font-display`.

## Reduced motion

The durations become zero. Styles that use them need no other rule.

## Limits

- `--gray` on `--pale` is barely above the 4.5:1 contrast that small text needs. If you change one, check the other.
- `data-ground="dark"` sets the variables only. Give the element its `color` and `background`.
- CSS variables cannot be used in `@media` conditions. The two widths, 768 and 1024 px, are written by hand.

The other pieces work without this file.

## Tested

Chrome, Firefox and WebKit (the engine of Safari) on a Mac, at phone and desktop widths. Not tried on a real phone.
