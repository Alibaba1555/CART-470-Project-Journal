// Enhancement only: all journal content and links work without JavaScript.
// Index: highlights the week you are reading, jumps to the exact entry,
// and lets the list scroll or be dragged on its own.
const entries = Array.from(document.querySelectorAll('.entry[id]'));
const links = Array.from(document.querySelectorAll('.week-link'));
const indexNav = document.querySelector('.index nav');
const indexScroll = document.querySelector('.index-scroll');
const linkFor = id => links.find(link => link.hash === '#' + id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let currentId = null;
let jumpingTo = null;

function keepLinkInView(link) {
  if (!indexNav || !link || indexNav.scrollHeight <= indexNav.clientHeight) return;
  const top = link.offsetTop - indexNav.offsetTop;
  const bottom = top + link.offsetHeight;
  const pad = 24;
  if (top < indexNav.scrollTop + pad) indexNav.scrollTo({ top: Math.max(0, top - pad), behavior: 'smooth' });
  else if (bottom > indexNav.scrollTop + indexNav.clientHeight - pad) indexNav.scrollTo({ top: bottom - indexNav.clientHeight + pad, behavior: 'smooth' });
}

function setCurrent(id) {
  if (!id || id === currentId) return;
  currentId = id;
  for (const link of links) {
    if (link.hash === '#' + id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  keepLinkInView(linkFor(id));
}

// The entry being read is the last one whose top has passed a line near the top of the window.
function updateFromScroll() {
  if (jumpingTo) return;
  const line = Math.min(window.innerHeight * 0.3, 260);
  let id = entries.length ? entries[0].id : null;
  for (const entry of entries) {
    if (entry.getBoundingClientRect().top - line <= 0) id = entry.id;
    else break;
  }
  if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2 && entries.length) id = entries[entries.length - 1].id;
  setCurrent(id);
}
let scrollQueued = false;
window.addEventListener('scroll', () => {
  if (scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(() => { scrollQueued = false; updateFromScroll(); });
}, { passive: true });
window.addEventListener('resize', updateFromScroll);

// Images load lazily, so the page grows while it scrolls and a plain anchor jump
// can land above or below the entry. Keep re-aiming at the entry until it settles.
const scrollOffset = () => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 32;
function jumpTo(id, smooth) {
  const target = document.getElementById(id);
  if (!target) return;
  jumpingTo = id;
  setCurrent(id);
  // Load the images above the target first so the layout stops moving sooner.
  for (const img of document.querySelectorAll('img[loading="lazy"]')) {
    if (img.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) img.loading = 'eager';
  }
  const aim = behavior => window.scrollTo({ top: Math.max(0, target.getBoundingClientRect().top + window.scrollY - scrollOffset()), behavior });
  aim(smooth && !reduceMotion ? 'smooth' : 'instant');
  const started = performance.now();
  let stableFrames = 0;
  let userMoved = false;
  const stop = () => { userMoved = true; };
  window.addEventListener('wheel', stop, { once: true, passive: true });
  window.addEventListener('touchstart', stop, { once: true, passive: true });
  window.addEventListener('keydown', stop, { once: true });
  const check = () => {
    if (userMoved || jumpingTo !== id) { finish(); return; }
    const off = target.getBoundingClientRect().top - scrollOffset();
    const elapsed = performance.now() - started;
    if (Math.abs(off) <= 2) stableFrames++;
    else {
      stableFrames = 0;
      // After the smooth part, correct instantly whenever the layout shifts the entry.
      if (elapsed > 700 || !smooth || reduceMotion) aim('instant');
    }
    if (elapsed > 4000 || (elapsed > 700 && stableFrames > 20)) { finish(); return; }
    requestAnimationFrame(check);
  };
  const finish = () => {
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchstart', stop);
    window.removeEventListener('keydown', stop);
    if (jumpingTo === id) jumpingTo = null;
    updateFromScroll();
  };
  requestAnimationFrame(check);
}

for (const link of links) {
  link.addEventListener('click', event => {
    const id = link.hash.slice(1);
    if (!document.getElementById(id) || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    jumpTo(id, true);
  });
}
window.addEventListener('popstate', () => { if (location.hash) jumpTo(location.hash.slice(1), false); });
window.addEventListener('load', () => {
  if (location.hash && document.getElementById(location.hash.slice(1))) jumpTo(location.hash.slice(1), false);
  else updateFromScroll();
});
updateFromScroll();

// The list scrolls on its own: wheel, scrollbar, or drag with the mouse.
if (indexNav) {
  const updateFades = () => {
    if (!indexScroll) return;
    indexScroll.classList.toggle('can-up', indexNav.scrollTop > 2);
    indexScroll.classList.toggle('can-down', indexNav.scrollTop + indexNav.clientHeight < indexNav.scrollHeight - 2);
  };
  indexNav.addEventListener('scroll', updateFades, { passive: true });
  window.addEventListener('resize', updateFades);
  updateFades();

  let drag = null;
  let suppressClick = false;
  indexNav.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || indexNav.scrollHeight <= indexNav.clientHeight) return;
    drag = { y: event.clientY, top: indexNav.scrollTop, moved: false, id: event.pointerId };
  });
  indexNav.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      indexNav.classList.add('is-dragging');
      indexNav.setPointerCapture(drag.id);
    }
    indexNav.scrollTop = drag.top - dy;
  });
  const endDrag = () => {
    if (!drag) return;
    if (drag.moved) suppressClick = true;
    indexNav.classList.remove('is-dragging');
    drag = null;
  };
  indexNav.addEventListener('pointerup', endDrag);
  indexNav.addEventListener('pointercancel', endDrag);
  // A drag that ends on a link should not open it.
  indexNav.addEventListener('click', event => {
    if (suppressClick) { event.preventDefault(); event.stopImmediatePropagation(); suppressClick = false; }
  }, true);
  indexNav.addEventListener('dragstart', event => event.preventDefault());
}

// Load the live study only on request; removing it stops its animation.
const previewToggle = document.getElementById('preview-toggle');
const previewWrap = document.getElementById('water-frame-wrap');
if (previewToggle && previewWrap) {
  previewToggle.addEventListener('click', () => {
    const opening = previewToggle.getAttribute('aria-expanded') !== 'true';
    previewToggle.setAttribute('aria-expanded', String(opening));
    previewToggle.textContent = opening ? 'Close preview' : 'Open preview';
    previewWrap.hidden = !opening;
    previewWrap.replaceChildren();
    if (opening) {
      const frame = document.createElement('iframe');
      frame.title = 'Week 4 interactive island and water-current prototype';
      frame.src = 'https://alibaba1555.github.io/CART-470-Water-Effect-Test/';
      frame.allowFullscreen = true;
      previewWrap.appendChild(frame);
    }
  });
}

// Week 8: create the iframe only when requested; closing unloads the animation.
const creditsToggle = document.getElementById('credits-preview-toggle');
const creditsWrap = document.getElementById('credits-frame-wrap');
if (creditsToggle && creditsWrap) {
  creditsToggle.addEventListener('click', () => {
    const opening = creditsToggle.getAttribute('aria-expanded') !== 'true';
    creditsToggle.setAttribute('aria-expanded', String(opening));
    creditsToggle.textContent = opening ? 'Close live preview' : 'Open live preview';
    creditsWrap.hidden = !opening;
    creditsWrap.replaceChildren();
    if (opening) {
      const frame = document.createElement('iframe');
      frame.title = 'Week 8 Hochelaga Archipelago interactive credits prototype';
      frame.src = 'https://alibaba1555.github.io/CART470-Credits-Test/';
      frame.allowFullscreen = true;
      creditsWrap.appendChild(frame);
    }
  });
}
