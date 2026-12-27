// Long Read, by Simon Regniault. MIT License.
//
// long-read.js: contents, progress and a bookmark for a long text.
//
// One list of links, written in the page, serves twice: a column beside the
// text on a wide screen, a bar with the current chapter on a narrow one.

const LABELS = {
  contents: 'Contents, current chapter:',
  resume: 'You were at “{title}”.',
  link: 'Continue reading →',
  close: 'Close',
};
const DAY = 86400000;
const clamp = (v) => Math.min(1, Math.max(0, v));

export function startLongRead(element, { key = `long-read:${location.pathname}:${element.id}`, days = 30, line = 0.35, scroller = null, address = true, go = null, labels = {} } = {}) {
  const words = { ...LABELS, ...labels };
  const nav = element.querySelector('.long-read__nav');
  const list = nav.querySelector('ol, ul');
  const article = element.querySelector('.long-read__text');
  const chapters = [...list.querySelectorAll('a[href^="#"]')]
    .map((link) => ({ link, target: document.getElementById(decodeURIComponent(link.hash.slice(1))) }))
    .filter((chapter) => chapter.target);
  if (!chapters.length) throw new Error('long read: no link to a chapter');

  const life = new AbortController();
  const on = (target, type, fn, options) => target.addEventListener(type, fn, { ...options, signal: life.signal });
  const titleOf = (chapter) => chapter.link.textContent.trim();

  /* ---------- The bar of the narrow screen ---------- */

  const bar = document.createElement('button');
  bar.type = 'button';
  bar.className = 'long-read__bar';
  bar.innerHTML = '<span class="long-read__hidden"></span> <span class="long-read__current"></span><span class="long-read__arrow" aria-hidden="true">↓</span>';
  bar.firstChild.textContent = words.contents;
  const ownId = !list.id;
  if (ownId) list.id = `long-read-${Math.random().toString(36).slice(2, 8)}`;
  bar.setAttribute('aria-controls', list.id);
  nav.prepend(bar);
  nav.classList.add('is-enhanced');

  const open = (yes) => {
    bar.setAttribute('aria-expanded', String(yes));
    nav.classList.toggle('is-open', yes);
  };
  const isOpen = () => nav.classList.contains('is-open');
  open(false);
  on(bar, 'click', () => open(!isOpen()));
  on(list, 'click', (event) => {
    const chapter = chapters.find((one) => one.link === event.target.closest('a'));
    if (!chapter) return;
    open(false);
    if (address || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    reach(chapter);
  });
  on(document, 'pointerdown', (event) => { if (isOpen() && !nav.contains(event.target)) open(false); });
  on(nav, 'keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen()) return;
    open(false);
    bar.focus();
  });

  /* ---------- The chapter being read, the progress, the bookmark ---------- */

  let current = null;
  let chosen = null;   // the last chapter asked for
  let frame = 0;
  const read = () => {
    frame = 0;
    const box = article.getBoundingClientRect();
    const view = scroller ? scroller.getBoundingClientRect() : { top: 0, height: innerHeight };
    const way = scroller ? scroller.scrollHeight - scroller.clientHeight : box.height - innerHeight;
    const progress = way > 0 ? clamp((scroller ? scroller.scrollTop : -box.top) / way) : 1;
    element.style.setProperty('--long-read', progress.toFixed(4));

    const mark = view.height * line;
    const top = (chapter) => chapter.target.getBoundingClientRect().top - view.top;
    // A chapter just chosen, resting at its stop, is the one being read, even
    // when it is so short that the next one has passed the line too.
    const stop = (chapter) => parseFloat(getComputedStyle(chapter.target).scrollMarginTop) || 0;
    const found = chapters.find((one) => (address ? one.link.hash === location.hash : one === chosen) && Math.abs(top(one) - stop(one)) < 2)
      || (progress === 1 && way > 0 ? chapters.at(-1) : chapters.findLast((one) => top(one) <= mark))
      || chapters[0];

    if (found !== current) {
      current?.link.removeAttribute('aria-current');
      current = found;
      current.link.setAttribute('aria-current', 'location');
      bar.querySelector('.long-read__current').textContent = titleOf(current);
    }
    if (progress === 1) keep(null);
    else if (chapters.indexOf(current) > 0) keep(current.target.id);
  };
  const ask = () => { frame ||= requestAnimationFrame(read); };

  // One entry in this browser, never sent. Private windows may refuse it.
  let kept;
  const keep = (id) => {
    if (id === kept) return;
    kept = id;
    try {
      if (id) localStorage.setItem(key, JSON.stringify({ id, at: Date.now() }));
      else localStorage.removeItem(key);
    } catch { /* no bookmark, then */ }
  };
  const bookmark = () => {
    try {
      const { id, at } = JSON.parse(localStorage.getItem(key)) || {};
      return Date.now() - at < days * DAY ? chapters.find((chapter) => chapter.target.id === id) : null;
    } catch { return null; }
  };

  // To a chapter, at once or by the way you give (go).
  const reach = (chapter) => {
    chosen = chapter;
    if (go) go(chapter.target);
    else chapter.target.scrollIntoView();
    ask();
  };

  /* ---------- "You were at…" ---------- */

  let note = null;
  const offer = (chapter) => {
    note = document.createElement('aside');
    note.className = 'long-read__resume';
    const [before, after = ''] = words.resume.split('{title}');
    const text = document.createElement('p');
    const link = document.createElement('a');
    link.href = chapter.link.hash;
    link.textContent = words.link;
    text.append(before, titleOf(chapter), after, document.createElement('br'), link);
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', words.close);
    note.append(text, close);
    const heading = article.querySelector('h1');
    if (heading) heading.after(note);
    else article.prepend(note);

    // The focus follows the reader: to the chapter, or to the text.
    const leave = (target) => {
      note.remove();
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
    };
    on(close, 'click', () => leave(article));
    on(link, 'click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      leave(chapter.target);
      if (address) history.pushState(history.state, '', chapter.link.hash);
      reach(chapter);
    });
  };

  const place = bookmark();
  // Not when the address or the browser already brings the reader into the text.
  const atTop = scroller ? scroller.scrollTop < 8 : article.getBoundingClientRect().top > -8;
  if (place && !(address && location.hash) && atTop) offer(place);

  on(scroller || window, 'scroll', ask, { passive: true });
  on(window, 'resize', ask);
  read();

  return {
    /** Forgets the bookmark of this text. */
    forget() { kept = undefined; keep(null); },
    /** Stops everything and leaves the page as it was. The bookmark stays. */
    stop() {
      if (life.signal.aborted) return;
      life.abort();
      cancelAnimationFrame(frame);
      note?.remove();
      bar.remove();
      nav.classList.remove('is-enhanced', 'is-open');
      if (ownId) list.removeAttribute('id');
      current?.link.removeAttribute('aria-current');
      element.style.removeProperty('--long-read');
      if (!element.getAttribute('style')) element.removeAttribute('style');
    },
  };
}
