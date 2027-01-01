// Navigation, by Simon Regniault. MIT License.
//
// navigation.js: a few pages in one. One goes from page to page with the pill, or by sliding them with a finger or the
// mouse: the page follows the hand, and the case of the pill follows the page. With `loop`, the first page comes after the
// last one, and the last one before the first: one turns forever, both ways.
//
// Without this file, the links are plain links to sections one under the other.

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const TRAVEL = 8;       // px of scrolling before the pill changes size
const START = 8;        // px before a movement of the hand is a slide, not a press nor a scroll
const TURN = 0.2;       // share of the width past which the page turns
const FLICK = 0.35;     // px per ms: a quick slide turns the page too
const soft = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
const landing = (x) => 1 - (1 - x) ** 3;

const modulo = (x, n) => ((x % n) + n) % n;

export function startNavigation(nav, { loop = false, duration = 700, landingTime = 600, address = true, onMove = () => {}, onChange = () => {} } = {}) {
  const links = [...nav.querySelectorAll('a[href^="#"]')];
  const panels = links.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))));
  if (!links.length || panels.includes(null)) throw new Error('navigation: each link must lead to a section of the page');
  const frame = panels[0].parentElement;
  const last = links.length - 1;
  const count = links.length;
  const round = loop && count > 2;       // (two pages have no other side to come from)

  const life = new AbortController();
  const on = (target, type, fn, options) => target.addEventListener(type, fn, { ...options, signal: life.signal });
  let current = 0;
  let goal = 0;           // the place of the current page: its rank, more or less whole turns in a loop
  let at = 0;             // the place between the pages: 0, 0.4, 1…
  let held = 0;           // how far down the leaving page was read
  let leaving = null;
  let run = 0;

  /* ---------- The pages ---------- */

  const mark = () => links.forEach((link, i) => {
    link.setAttribute('aria-selected', i === current);
    link.tabIndex = i === current ? 0 : -1;
  });
  // Lays the pages at `to`. At rest, only the current one is there.
  const place = (to) => {
    at = to;
    const still = at === goal;
    nav.style.setProperty('--at', round ? modulo(at, count) : at);
    panels.forEach((panel, i) => {
      const far = round ? modulo(i - at + count / 2, count) - count / 2 : i - at;   // from this page to the one seen
      const seen = Math.abs(far) < 1;
      panel.hidden = still ? i !== current : !seen;
      panel.inert = i !== current;
      panel.style.transform = still || !seen ? '' : `translate(${far * 100}%, ${panel === leaving ? -held : 0}px)`;
    });
    if (still) { leaving = null; held = 0; }
    onMove(at);
  };
  const go = (time, curve) => {
    cancelAnimationFrame(run);
    run = 0;
    const from = at;
    if (REDUCED.matches || !time || from === goal) return place(goal);
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, Math.max(0, (now - start) / time));
      run = k < 1 ? requestAnimationFrame(step) : 0;
      place(k < 1 ? from + (goal - from) * curve(k) : goal);
    };
    run = requestAnimationFrame(step);
  };
  // way: in a loop, 1 to arrive from the right, -1 from the left; without it, the shortest.
  const show = (next, { time = duration, curve = soft, way = 0 } = {}) => {
    if (!round) goal = next;
    else {
      const turn = modulo(next - goal, count);
      goal += way < 0 || (!way && turn > count / 2) ? turn - (turn && count) : turn;
    }
    if (next !== current) {
      // Read further down than the top of the pages: the new one starts at its top, the old one is held where it was.
      const read = address ? Math.max(0, -frame.getBoundingClientRect().top) : 0;
      if (read) {
        leaving = panels[current];
        held = read;
        scrollBy({ top: -read, behavior: 'instant' });
      }
      current = next;
      mark();
      onChange(panels[current]);
    }
    go(time, curve);
  };
  // The address keeps the page; Back works. (address: false, for a frame inside a page.)
  const write = (index, how) => { if (address) history[how](null, '', links[index].hash); };
  const follow = (options) => {
    const target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    const index = target ? panels.findIndex((panel) => panel.contains(target)) : 0;
    if (index < 0) return;
    show(index, options);
    if (target && target !== panels[index]) {
      go(0);
      target.scrollIntoView({ behavior: 'instant' });
    }
  };

  /* ---------- The hand ----------
     Up and down stays to the browser (touch-action: pan-y): the page always scrolls. */

  let hand = null;
  on(frame, 'pointerdown', (event) => {
    if (!event.isPrimary || event.button || event.target.closest('a, button, input, select, textarea') || nav.contains(event.target)) return;
    frame.classList.add('is-pressed');
    hand = { id: event.pointerId, x: event.clientX, y: event.clientY, from: at, wide: frame.clientWidth, slides: false, speed: 0, before: event.clientX, when: event.timeStamp };
  });
  on(window, 'pointermove', (event) => {
    if (hand?.id !== event.pointerId) return;
    const [dx, dy] = [event.clientX - hand.x, event.clientY - hand.y];
    if (!hand.slides) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < START) return;
      if (Math.abs(dy) > Math.abs(dx)) { hand = null; frame.classList.remove('is-pressed'); return; }
      hand.slides = true;
      hand.x = event.clientX;
      hand.from = at;
      cancelAnimationFrame(run);
      run = 0;
      frame.setPointerCapture(event.pointerId);
      getSelection()?.removeAllRanges();
      frame.classList.add('is-held');
      return;
    }
    const gone = Math.max(1, event.timeStamp - hand.when);
    hand.speed = 0.6 * (event.clientX - hand.before) / gone + 0.4 * hand.speed;
    hand.before = event.clientX;
    hand.when = event.timeStamp;
    let to = hand.from - dx / hand.wide;
    if (!round && to < 0) to *= 0.25;                      // past the ends, the page resists
    if (!round && to > last) to = last + (to - last) * 0.25;
    if (!REDUCED.matches) place(to === goal ? to + 1e-6 : to);
  });
  const release = (event) => {
    if (hand?.id !== event.pointerId) return;
    const { slides, x, from, wide, speed, when } = hand;
    hand = null;
    frame.classList.remove('is-pressed');
    if (!slides) return;
    frame.classList.remove('is-held');
    const dx = event.clientX - x;
    const quick = event.timeStamp - when < 80 && Math.abs(speed) > FLICK && Math.sign(speed) === Math.sign(dx);
    const turns = event.type === 'pointerup' && (Math.abs(dx) > TURN * wide || quick);
    // From the page where the hand took it (it may have gone past it), one page further, or back to it.
    const base = Math.round(from) - (turns ? Math.sign(dx) : 0);
    const next = round ? modulo(base, count) : Math.min(last, Math.max(0, base));
    if (round) goal = base;
    if (next !== current) write(next, 'pushState');
    show(next, { time: landingTime, curve: landing });
  };
  on(window, 'pointerup', release);
  on(window, 'pointercancel', release);

  /* ---------- The pill ---------- */

  const shrink = (yes) => nav.classList.toggle('is-small', yes);
  const focused = () => !!nav.querySelector(':focus-visible');
  on(nav, 'focusin', () => { if (focused()) shrink(false); });
  on(nav, 'click', (event) => {
    const index = links.indexOf(event.target.closest('a'));
    if (index < 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (index === current) return;
    write(index, 'pushState');
    show(index);
  });
  on(nav, 'keydown', (event) => {
    const next = {
      ArrowRight: current === last ? 0 : current + 1,
      ArrowLeft: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    write(next, 'replaceState');
    show(next, { way: { ArrowRight: 1, ArrowLeft: -1 }[event.key] });
    links[next].focus({ preventScroll: true });
  });
  if (address) on(window, 'popstate', () => follow());

  let turned = scrollY;    // where the last change of direction was noticed
  on(window, 'scroll', () => {
    const moved = scrollY - turned;
    if (scrollY <= TRAVEL) shrink(false);
    else if (Math.abs(moved) < TRAVEL) return;
    else shrink(moved > 0 && !focused());
    turned = scrollY;
  }, { passive: true });

  /* ---------- Start and stop ---------- */

  nav.classList.add('is-running');
  nav.style.setProperty('--count', count);
  nav.classList.toggle('is-round', round);
  frame.classList.add('is-running');
  // The tabs live in a list of their own: a landmark cannot be one.
  const list = document.createElement('div');
  list.className = 'pill-nav__list';
  list.setAttribute('role', 'tablist');
  if (nav.hasAttribute('aria-label')) list.setAttribute('aria-label', nav.getAttribute('aria-label'));
  const contents = [...nav.childNodes];
  list.append(...contents);
  nav.append(list);
  links.forEach((link, i) => {
    link.setAttribute('role', 'tab');
    link.setAttribute('aria-controls', panels[i].id);
    link.draggable = false;
    panels[i].setAttribute('role', 'tabpanel');
    panels[i].setAttribute('aria-label', link.textContent.trim());
    panels[i].tabIndex = 0;
  });
  mark();
  place(0);
  if (address) follow({ time: 0 });

  return {
    /** Lays the pages between two of them, by hand: 0, 0.4, 1… In a loop, any number. The page in use does not change. */
    place(to) { cancelAnimationFrame(run); run = 0; place(to); },
    /** The place now, and the one of the page in use. */
    get at() { return at; },
    get goal() { return goal; },
    /** Back to the page in use, if the pages were laid between two. */
    settle() { if (at !== goal) show(current, { time: landingTime, curve: landing }); },
    /** Goes to a page, by its id. time: ms, that of the pill by default. */
    show(id, { time } = {}) {
      const index = panels.findIndex((panel) => panel.id === id);
      if (index < 0 || index === current) return;
      write(index, 'pushState');
      show(index, { time });
    },
    /** Leaves the page as it was: sections one under the other, plain links. */
    stop() {
      if (life.signal.aborted) return;
      life.abort();
      cancelAnimationFrame(run);
      nav.append(...contents);
      list.remove();
      nav.classList.remove('is-running', 'is-small', 'is-round');
      frame.classList.remove('is-running', 'is-held', 'is-pressed');
      for (const name of ['--at', '--count']) nav.style.removeProperty(name);
      links.forEach((link, i) => {
        for (const name of ['role', 'aria-controls', 'aria-selected', 'tabindex', 'draggable']) link.removeAttribute(name);
        for (const name of ['role', 'aria-label', 'tabindex', 'hidden', 'inert']) panels[i].removeAttribute(name);
        panels[i].style.transform = '';
      });
    },
  };
}
