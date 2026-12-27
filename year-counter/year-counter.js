// Year Counter, by Simon Regniault. MIT License.
//
// year-counter.js: a year that follows the reading.
//
// The band sticks to the top of the text and shows the year of the paragraph
// being read. It changes like a mechanical counter: one jump at a time, and
// only the figures that change are written.

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');

export function startYearCounter(element, { step = 90, longest = 1200, line = 0.1, scroller = null, onChange = null } = {}) {
  const band = element.querySelector('.year-counter__band');
  const year = band.querySelector('.year-counter__year');
  const caption = band.querySelector('.year-counter__caption');
  const items = [...element.querySelectorAll('[data-year]')];
  if (!items.length) throw new Error('year counter: no element with data-year');

  const life = new AbortController();
  const written = { year: year.textContent, caption: caption?.innerHTML };
  const width = Math.max(...items.map((item) => item.dataset.year.length));
  const figures = Array.from({ length: width }, () => document.createElement('span'));
  year.replaceChildren(...figures);

  let shown = null;      // the year on the counter
  let item = null;       // the paragraph being read
  let timer = 0;
  let frame = 0;

  const write = (value) => {
    shown = value;
    [...String(value).padStart(width, '0')].forEach((figure, i) => {
      if (figures[i].textContent !== figure) figures[i].textContent = figure;
    });
  };
  // A year that is only passed through has no caption. Its line is kept, so
  // the band never changes height under the reader.
  const label = (text) => { if (caption) caption.textContent = text || '\u00a0'; };

  const count = (jump) => {
    const target = Number(item.dataset.year);
    const left = target - shown;
    write(Math.abs(left) <= jump ? target : shown + Math.sign(left) * jump);
    label(shown === target && item.dataset.caption);
    onChange?.({ year: year.textContent, caption: caption?.textContent, item });
    timer = shown === target ? 0 : setTimeout(count, step, jump);
  };

  const read = () => {
    frame = 0;
    const view = scroller?.getBoundingClientRect();
    const top = view ? view.top : band.getBoundingClientRect().bottom;
    const mark = top + ((view ? view.bottom : innerHeight) - top) * line;
    const current = items.findLast((one) => one.getBoundingClientRect().top <= mark) || items[0];
    if (current === item) return;
    item?.classList.remove('is-current');
    item = current;
    item.classList.add('is-current');
    clearTimeout(timer);
    const gap = Math.abs(Number(item.dataset.year) - shown);
    // Straight to the year on arrival. A long way takes larger jumps.
    count(shown === null || REDUCED.matches ? Infinity : Math.max(1, Math.ceil(gap * step / longest)));
  };
  const ask = () => { frame ||= requestAnimationFrame(read); };

  (scroller || window).addEventListener('scroll', ask, { passive: true, signal: life.signal });
  addEventListener('resize', ask, { signal: life.signal });
  read();

  return {
    /** Stops everything and leaves the page as it was. */
    stop() {
      if (life.signal.aborted) return;
      life.abort();
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      item?.classList.remove('is-current');
      year.textContent = written.year;
      if (caption) caption.innerHTML = written.caption;
    },
  };
}
