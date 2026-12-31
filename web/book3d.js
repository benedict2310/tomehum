// A hardcover book that turns a little towards the pointer: with its own cover, or a drawn one.

const CLOTHS = ['#7f2e2a', '#2a4b6c', '#2e5947', '#714724', '#593567', '#3c3c45', '#245c64', '#875938'];
const rays = Array.from({ length: 24 }, (_, i) => `<path d="M0-${i % 2 ? 19 : 17}V-29" transform="rotate(${i * 15})"/>`).join('');
const wave = (y) => `<path d="M-30 ${y}q7.5-5 15 0t15 0 15 0 15 0"/>`;
const arch = (r) => `<path d="M-${r} 38V${r * 0.4 - 12}a${r} ${r} 0 0 1 ${2 * r} 0V38"/>`;
/** The drawings on covers, stamped in foil: 100 wide and 150 tall around the middle. */
const ARTS = [
  `<g transform="translate(0-18)"><circle r="13" fill="currentColor"/>${rays}</g>${[26, 34, 42].map(wave).join('')}`,
  [30, 23, 16, 9].map(arch).join(''),
  '<circle cx="12" cy="-24" r="9" fill="currentColor"/><path d="M-34 24q17-26 34-4t34-10M-34 36q20-20 38-3t30-8M-34 48q17-13 34-2t34-6"/>',
  '<ellipse rx="29" ry="44"/><path d="M0-36 16 0 0 36-16 0zM0-22 9 0 0 22-9 0z"/><circle r="2.5" fill="currentColor"/>',
  '<circle r="31"/><circle r="26"/><path d="m0-22 5 15 16 0-13 9 5 15-13-9-13 9 5-15-13-9 16 0z" fill="currentColor"/>',
];

/** The id of a book also picks its cloth and drawing, so it always looks the same. */
function look(id) {
  let sum = 7;
  for (const c of new TextEncoder().encode(id)) sum = (sum * 31 + c) % 1000003;
  return { cloth: CLOTHS[sum % 8], art: ARTS[Math.floor(sum / 8) % 5] };
}

/** A book `size` pixels tall. `cover` is from cover.js, with the `url` of its picture. */
export function book3d(id, size, cover) {
  const { cloth, art } = look(id);
  const el = document.createElement('div');
  el.className = 'book';
  el.setAttribute('aria-hidden', 'true');
  el.style.setProperty('--size', `${size}px`);
  el.style.setProperty('--cloth', cover?.edge ?? cloth);
  el.innerHTML = '<div class="solid"><i class="pages"></i><i class="top"></i><i class="spine"></i><i class="front"></i></div>';
  const front = el.querySelector('.front');
  if (cover) {
    front.style.backgroundImage = `url("${cover.url}")`;
    front.classList.add('printed');
  } else {
    front.innerHTML = `<svg viewBox="-50-75 100 150" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="-39" y="-64" width="78" height="128" rx="3"/>${art}</svg>`;
  }
  return el;
}

/** Lets the books in `area` follow the pointer. */
export function followPointer(area) {
  area.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const book = e.target.closest?.('[data-turns]')?.querySelector('.book');
    if (!book) return;
    const r = book.getBoundingClientRect();
    const across = Math.max(-1, Math.min((e.clientX - r.x - r.width / 2) / 160, 1));
    const down = Math.max(-1, Math.min((e.clientY - r.y - r.height / 2) / 60, 1));
    book.style.setProperty('--turn', `${28 - 13 - 9 * across}deg`);
    book.style.setProperty('--lean', `${6 - 8 * down}deg`);
  });
  area.addEventListener('pointerout', (e) => {
    const item = e.target.closest?.('[data-turns]');
    if (!item || item.contains(e.relatedTarget)) return;
    const book = item.querySelector('.book');
    book?.style.removeProperty('--turn');
    book?.style.removeProperty('--lean');
  });
}
