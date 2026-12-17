import { site, slides as slideData } from './slides.js';

const root = document.documentElement;
const topbar = document.querySelector('#topbar');
const skip = document.querySelector('#skip');
const slidesEl = document.querySelector('#slides');
const track = slidesEl;
const dots = document.querySelector('#dots');
const prev = document.querySelector('#prev');
const next = document.querySelector('#next');
const toggle = document.querySelector('#toggle');
const progress = document.querySelector('#progress');
const counter = document.querySelector('#counter');
const hint = document.querySelector('#hint');

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const AUTOPLAY_MS = 9000;
const SWIPE_MIN = 48;

let lang = localStorage.getItem('world-faces:lang') === 'en' ? 'en' : 'es';
let slides = [];
let ui = site.ui[lang];
let slideEls = [];
let dotEls = [];
let index = 0;
let paused = reduced.matches;
let timer = 0;
let hovered = false;
let pointerStart = null;
let wheelLock = 0;

function escape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function brandMarkup() {
  const nav = [
    { label: ui.open, href: site.appUrl, primary: true },
    { label: ui.github, href: site.githubUrl },
    { label: ui.coffee, href: site.coffeeUrl },
  ]
    .map(
      (item) => `<a${item.primary ? ' class="is-primary"' : ''} href="${escape(item.href)}" target="_blank" rel="noreferrer">${escape(item.label)}</a>`,
    )
    .join('');
  return `
    <a class="brand" href="./" aria-label="${escape(site.name)}, ${escape(ui.brandHome)}">
      <span class="brand__mark" aria-hidden="true"><img src="../favicon.svg" alt="" width="38" height="38"></span>
      <span class="brand__name">${escape(site.name)}</span>
      ${site.tag ? `<span class="brand__tag">${escape(site.tag)}</span>` : ''}
    </a>
    <nav class="topbar__nav" aria-label="${escape(ui.navLabel)}">${nav}</nav>
    <button id="lang" class="lang-toggle" type="button" aria-label="${escape(ui.language)}" title="${escape(ui.language)}">
      ${lang.toUpperCase()}
    </button>
  `;
}

function slideMarkup(slide, position) {
  const chips = (slide.chips ?? [])
    .map((chip) => {
      if (typeof chip === 'string') return `<li>${escape(chip)}</li>`;
      return `<li><a href="${escape(chip.href)}" target="_blank" rel="noreferrer">${escape(chip.label)}</a></li>`;
    })
    .join('');
  const cta = slide.cta
    ? `<a class="cta" href="${escape(site.appUrl)}" target="_blank" rel="noreferrer">
         ${escape(slide.cta)}
         <span aria-hidden="true">↗</span>
       </a>`
    : '';
  return `
    <section
      class="slide slide--${escape(slide.kind)}"
      id="slide-${escape(slide.id)}"
      data-id="${escape(slide.id)}"
      aria-hidden="${position === 0 ? 'false' : 'true'}"
      style="--accent: ${escape(slide.accent)}; --image: url('${escape(slide.image)}'); --zoom: ${slide.zoom ?? 1}; --focus: ${escape(slide.focus ?? 'center')}"
    >
      <div class="slide__backdrop" aria-hidden="true"></div>
      <div class="slide__inner">
        <div class="slide__copy">
          <p class="eyebrow">
            <span class="eyebrow__index">${String(position + 1).padStart(2, '0')}</span>
            ${escape(slide.eyebrow)}
          </p>
          <h1 class="question">${escape(slide.question)}</h1>
          <p class="answer">${escape(slide.answer)}</p>
          <ul class="chips" aria-label="${escape(ui.chipsLabel)}">${chips}</ul>
          <p class="place">${escape(slide.place)} · ${escape(slide.content)}</p>
          ${cta}
        </div>
        <figure class="shot">
          <div class="shot__chrome" aria-hidden="true">
            <span></span><span></span><span></span>
            <em>${escape(site.name)}</em>
          </div>
          <img
            src="${escape(slide.image)}"
            alt="${escape(slide.imageAlt)}"
            ${position === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}
            decoding="async"
          />
          <figcaption>${escape(slide.place)} · ${escape(ui.result)} ${escape(site.name)}</figcaption>
        </figure>
      </div>
    </section>
  `;
}

function schedule() {
  window.clearTimeout(timer);
  if (paused || hovered) return;
  timer = window.setTimeout(() => go(index + 1), AUTOPLAY_MS);
}

function restartProgress() {
  progress.classList.remove('is-running');
  void progress.offsetWidth;
  progress.style.setProperty('--duration', `${AUTOPLAY_MS}ms`);
  progress.classList.add('is-running');
}

function setPaused(value) {
  paused = value;
  toggle.classList.toggle('is-paused', paused);
  toggle.setAttribute('aria-label', paused ? ui.resume : ui.pause);
  toggle.innerHTML = paused
    ? '<span aria-hidden="true">▶</span> ' + escape(ui.resume)
    : '<span aria-hidden="true">❚❚</span> ' + escape(ui.pause);
  if (paused) {
    progress.classList.remove('is-running');
    window.clearTimeout(timer);
  } else {
    restartProgress();
    schedule();
  }
}

function render(next, pushHash = true) {
  index = (next + slides.length) % slides.length;
  const slide = slides[index];
  root.style.setProperty('--accent', slide.accent);
  slideEls.forEach((element, position) => {
    const active = position === index;
    element.classList.toggle('is-active', active);
    element.setAttribute('aria-hidden', active ? 'false' : 'true');
  });
  dotEls.forEach((element, position) => {
    const active = position === index;
    element.classList.toggle('is-active', active);
    element.setAttribute('aria-current', active ? 'step' : 'false');
  });
  counter.textContent = `${String(index + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;
  document.title = `${slide.question} · ${site.name}`;
  if (pushHash && window.location.hash !== `#${slide.id}`) {
    history.replaceState(null, '', `#${slide.id}`);
  }
  preload(index + 1);
  restartProgress();
  schedule();
}

function go(next, pushHash = true) {
  render(next, pushHash);
}

function step(delta) {
  go(index + delta);
}

function preload(position) {
  const slide = slides[position];
  if (!slide) return;
  const image = new Image();
  image.src = slide.image;
}

function isInteractive(target) {
  return target instanceof Element && Boolean(target.closest('a, button, input, textarea, select'));
}

function build() {
  const currentId = slides[index]?.id;
  ui = site.ui[lang];
  slides = slideData.map((slide) => ({ ...slide, ...slide[lang] }));
  document.documentElement.lang = lang;
  localStorage.setItem('world-faces:lang', lang);

  topbar.innerHTML = brandMarkup();
  slidesEl.innerHTML = slides.map(slideMarkup).join('');
  slideEls = [...slidesEl.querySelectorAll('.slide')];

  dots.innerHTML = '';
  dotEls = slides.map((slide, position) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dot';
    button.setAttribute('aria-label', `${ui.slideLabel} ${position + 1}: ${slide.question}`);
    button.setAttribute('aria-current', 'false');
    button.addEventListener('click', () => go(position, true));
    dots.append(button);
    return button;
  });

  skip.textContent = ui.skip;
  hint.textContent = ui.hint;
  slidesEl.setAttribute('aria-label', ui.slidesLabel);
  dots.setAttribute('aria-label', ui.dotsLabel);
  prev.setAttribute('aria-label', ui.prev);
  next.setAttribute('aria-label', ui.next);

  topbar.querySelector('#lang')?.addEventListener('click', () => {
    lang = lang === 'es' ? 'en' : 'es';
    build();
  });

  const currentPosition = currentId
    ? slides.findIndex((slide) => slide.id === currentId)
    : -1;
  if (currentPosition >= 0) index = currentPosition;

  setPaused(paused);
  render(index, false);
}

prev.addEventListener('click', () => step(-1));
next.addEventListener('click', () => step(1));
toggle.addEventListener('click', () => setPaused(!paused));

window.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    step(-1);
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    step(1);
  } else if (event.key === ' ' || event.key === 'Spacebar') {
    if (isInteractive(event.target)) return;
    event.preventDefault();
    setPaused(!paused);
  } else if (event.key === 'Home') {
    event.preventDefault();
    go(0);
  } else if (event.key === 'End') {
    event.preventDefault();
    go(slides.length - 1);
  }
});

track.addEventListener('pointerenter', () => {
  hovered = true;
  window.clearTimeout(timer);
});
track.addEventListener('pointerleave', () => {
  hovered = false;
  schedule();
});

track.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (isInteractive(event.target)) return;
  pointerStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
  track.setPointerCapture?.(event.pointerId);
});

track.addEventListener('pointerup', (event) => {
  if (!pointerStart || pointerStart.id !== event.pointerId) return;
  const dx = event.clientX - pointerStart.x;
  const dy = event.clientY - pointerStart.y;
  pointerStart = null;
  if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 1.2) return;
  step(dx < 0 ? 1 : -1);
});

track.addEventListener('pointercancel', () => {
  pointerStart = null;
});

track.addEventListener(
  'wheel',
  (event) => {
    if (Math.abs(event.deltaX) < Math.abs(event.deltaY) * 1.2) return;
    if (Math.abs(event.deltaX) < 24) return;
    const now = performance.now();
    if (now - wheelLock < 520) return;
    wheelLock = now;
    event.preventDefault();
    step(event.deltaX > 0 ? 1 : -1);
  },
  { passive: false },
);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    window.clearTimeout(timer);
  } else {
    schedule();
  }
});

reduced.addEventListener('change', () => {
  setPaused(reduced.matches);
});

const fromHash = () => {
  const id = window.location.hash.replace(/^#/, '');
  const position = slides.findIndex((slide) => slide.id === id);
  if (position >= 0) render(position, false);
};

window.addEventListener('hashchange', fromHash);

build();
fromHash();
