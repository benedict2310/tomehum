// The page: the library, or one book with its text and player.

import { light } from './backdrop.js';
import { book3d, followPointer } from './book3d.js';
import * as core from './core.js';
import { coverOf, coverOfPdf } from './cover.js';
import { PACKET, RATE, encoding } from './encoder.js';
import { Narrator, VOICE_BYTES, recipe } from './narrator.js';
import { Player } from './player.js';
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const FORMATS = ['EPUB', 'PDF', 'MOBI', 'HTML', 'Text', 'Markdown'];
const SPEEDS = [0.8, 1, 1.25, 1.5, 1.75, 2];

const state = {
  cards: [],
  /** The format the library is narrowed to, and the book whose removal waits for a yes. */
  only: '',
  leaving: '',
  /** The open book: its card, script, player, narrator and the names of its finished runs. */
  book: null,
  /** The end of the reading is shown, and a click on a line moves it. */
  ending: false,
  rate: Number(localStorage.getItem('rate')) || 1,
  note: '',
  /** Part of the voice that is downloaded, while it is. */
  voice: null,
  /** Until then the reader is looking around, so the text stays put. */
  calm: 0,
  over: false,
};

// ---- Small things

const percent = (a, b) => (b ? Math.floor((a * 100) / b) : 0);
const megabytes = (n) => (n < 1e9 ? `${Math.max(Math.round(n / 1e6), 1)} MB` : `${(n / 1e9).toFixed(1)} GB`);

function length(minutes) {
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return h ? `about ${h} h ${m} min` : `about ${Math.max(m, 1)} min`;
}

function make(tag, props = {}, ...inside) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...inside);
  return el;
}

function icon(name, label, act) {
  const b = make('button', { type: 'button', className: 'round', onclick: act });
  b.innerHTML = `<svg><use href="#i-${name}"/></svg>`;
  tipped(b, label);
  return b;
}

function tipped(el, label) {
  // The label may be on screen while its button changes.
  if ($('tip').textContent === el.dataset.tip) $('tip').textContent = label;
  el.dataset.tip = label;
  el.setAttribute('aria-label', label);
}

/** The pictures of covers, by book. They stay for as long as the page does. */
const covers = new Map();
async function coverFor(id) {
  if (!covers.has(id)) {
    const cover = await store.get('covers', id);
    covers.set(id, cover?.data ? { url: URL.createObjectURL(cover.data), edge: cover.edge } : null);
  }
  return covers.get(id);
}

function show(screen) {
  for (const id of ['empty', 'library', 'reader']) $(id).hidden = id !== screen;
  $('bar').hidden = screen !== 'reader' && !state.book?.begun;
  if (screen !== 'reader') setting(false);
}

const inReader = () => !$('reader').hidden;

// ---- Adding books

async function openPdf(data) {
  const pdfjs = await import('./pdf/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf/pdf.worker.min.mjs', import.meta.url).href;
  // PDF.js takes the bytes over, so it gets a copy.
  return pdfjs.getDocument({ data: data.slice(), isEvalSupported: false, wasmUrl: new URL('./pdf/wasm/', import.meta.url).href }).promise.catch((e) => {
    throw new Error(e?.name === 'PasswordException' ? 'This PDF is locked with a password.' : 'This PDF is damaged.');
  });
}

async function add(file) {
  say(`Opening ${file.name}\u2026`);
  const data = new Uint8Array(await file.arrayBuffer());
  const { id, format } = await core.nameOf(file.name, data);
  if (!format) throw new Error('This is no EPUB, MOBI, PDF, HTML, Markdown or text file.');
  const known = await store.get('cards', id);
  if (known) return known;
  let print;
  let pdf;
  let card;
  let cover;
  try {
    let letters = 0;
    if (format === 'PDF') {
      pdf = await openPdf(data);
      const { printed } = await import('./print.js');
      ({ rows: print, first: letters } = await printed(pdf, (i, n) => say(`Reading ${file.name}: page ${i + 1} of ${n}`)));
    }
    const script = await core.read(file.name, data, print, undefined, undefined, '');
    card = {
      id, name: file.name, format, title: script.title, author: script.author, minutes: script.minutes, first: script.first, end: script.end,
      lines: script.lines.length, piece: 0, pieces: 0, made: 0, runs: 0, sounds: [], touched: Date.now(),
    };
    cover = await (pdf ? coverOfPdf(pdf, letters) : coverOf(file.name, data)).catch(() => null);
  } finally {
    pdf?.loadingTask.destroy();
  }
  await store.add(card, { data: new Blob([data]), print });
  if (cover) await store.put('covers', id, cover);
  store.keepForGood();
  return card;
}

let adding = Promise.resolve();
function addAll(files) {
  adding = adding.then(async () => {
    let last;
    let trouble = '';
    for (const file of files) {
      try {
        last = await add(file);
      } catch (e) {
        trouble = e.name === 'QuotaExceededError' ? 'There is no room for this book.' : e.message;
      }
    }
    say('');
    // A new book must not be hidden.
    state.only = '';
    if (last && files.length === 1) await openBook(last);
    else await goHome();
    if (trouble) say(trouble, true);
  }).catch((e) => say(e.message, true));
}

/** Says something above the library, or under the first screen's card. */
function say(text, warm = false) {
  const el = $('said');
  const how = matchMedia('(hover: hover)').matches ? 'Drop an EPUB, MOBI, PDF, HTML, Markdown or text book anywhere to add it.' : 'Your books stay on this device.';
  el.textContent = text || how;
  el.classList.toggle('warm', warm);
  document.querySelector('#empty .trouble').textContent = text;
}

// ---- Library

async function goHome() {
  state.cards = await store.cards();
  state.leaving = '';
  show(state.cards.length ? 'library' : 'empty');
  await drawLibrary();
  drawBar();
}

async function drawLibrary() {
  const counts = FORMATS.map((f) => [f, state.cards.filter((c) => c.format === f).length]).filter(([, n]) => n);
  if (counts.length < 2 || !counts.some(([f]) => f === state.only)) state.only = '';
  const chips = counts.length < 2 ? [] : [['', state.cards.length], ...counts];
  $('formats').replaceChildren(...chips.map(([name, n]) => {
    const b = make('button', { type: 'button', className: 'pill', textContent: `${name || 'All'}  ${n}`, onclick: () => ((state.only = name), drawLibrary()) });
    b.setAttribute('aria-pressed', name === state.only);
    return b;
  }));
  const shown = state.cards.filter((c) => !state.only || c.format === state.only);
  $('shelf').replaceChildren(...(await Promise.all(shown.map(shelfItem))));
}

async function shelfItem(card) {
  const asking = state.leaving === card.id;
  const by = [card.author, length(card.minutes)].filter(Boolean).join('  \u00b7  ');
  const done = card.runs > 0 && card.made === card.runs;
  const audio = done ? 'All audio is ready' : `${percent(card.made, card.runs)}% of the audio is ready`;
  const far = card.pieces ? `${percent(card.piece, card.pieces)}% read  \u00b7  ${audio}` : 'Not started';
  const open = make('button', { type: 'button', className: 'open', onclick: () => openBook(card) },
    make('strong', { textContent: card.title }),
    make('span', { textContent: asking ? 'Remove this book and its audio?' : by }),
    make('small', { textContent: asking ? 'It is deleted from this browser. Your own file stays.' : far }));
  const again = (id) => ((state.leaving = id), drawLibrary());
  const acts = make('div', { className: 'acts' });
  if (asking) {
    // "Keep" takes the place of the first "Remove", so a double click deletes nothing.
    acts.append(
      make('button', { type: 'button', className: 'pill strong', textContent: 'Remove', onclick: () => remove(card) }),
      make('button', { type: 'button', className: 'pill', textContent: 'Keep', onclick: () => again('') }));
  } else {
    if (done) acts.append(icon('save', 'Download audiobook', () => save(card)));
    acts.append(icon('trash', 'Remove', () => again(card.id)));
  }
  const li = make('li', { className: asking ? 'asking' : '' }, book3d(card.id, 70, await coverFor(card.id)), open, acts);
  li.dataset.turns = '';
  return li;
}

async function remove(card) {
  if (state.book?.card.id === card.id) closeBook();
  await store.dropBook(card);
  const cover = covers.get(card.id);
  if (cover) URL.revokeObjectURL(cover.url);
  covers.delete(card.id);
  await goHome();
}

// ---- One book

function closeBook() {
  state.book?.narrator?.stop();
  state.book?.player?.close();
  state.book = null;
  state.note = '';
}

async function openBook(card) {
  if (state.book?.card.id === card.id) {
    show('reader');
    drawReader();
    placeMark(true);
    return;
  }
  closeBook();
  const file = await store.get('files', card.id);
  const book = { card, name: card.name, data: new Uint8Array(await file.data.arrayBuffer()), print: file.print, begun: false };
  try {
    await readScript(book, card.first, card.end);
  } catch (e) {
    return say(e.message, true);
  }
  state.book = book;
  state.ending = false;
  show('reader');
  $('cover').replaceChildren(book3d(card.id, 86, await coverFor(card.id)));
  $('title').textContent = card.title;
  fillText();
  if (card.pieces > 0) begin(Math.floor((card.piece * book.script.pieces.length) / card.pieces));
  drawReader();
  placeMark(true);
}

/** Reads the book again with another start or end. */
async function readScript(book, first, end) {
  book.recipe ??= await recipe();
  book.script = await core.read(book.name, book.data, book.print, first, end, book.recipe ?? '');
  Object.assign(book.card, { first: book.script.first, end: book.script.end, lines: book.script.lines.length, minutes: book.script.minutes });
}

function fillText() {
  const { script } = state.book;
  const all = document.createDocumentFragment();
  script.lines.forEach((l, i) => {
    const el = make(l.head ? 'h2' : 'p', { textContent: l.text });
    el.dataset.i = i;
    if (i < script.first || i >= script.end) el.className = 'out';
    all.append(el);
  });
  $('text').replaceChildren($('mark'), all);
}

const lineAt = (i) => $('text').children[i + 1];

function shadeText() {
  const { first, end } = state.book.script;
  for (const el of $('text').querySelectorAll('[data-i]')) el.classList.toggle('out', +el.dataset.i < first || +el.dataset.i >= end);
}

/** The piece being read, or null before listening begins. */
function pieceNow() {
  const { begun, player, script } = state.book;
  return begun ? Math.min((script.runs[player.run]?.first ?? 0) + player.piece, script.pieces.length - 1) : null;
}

/** Moves the mark to the line where reading starts, is, or ends, and the page with it. */
function placeMark(jump = false) {
  const { book, ending } = state;
  if (!book || !inReader()) return;
  const { script } = book;
  const k = pieceNow();
  const piece = !ending && k !== null ? script.pieces[k] : null;
  const i = ending ? script.end - 1 : (piece?.line ?? script.first);
  const el = lineAt(i);
  if (!el) return;
  const mark = $('mark');
  let r = el.getBoundingClientRect();
  if (piece && el.firstChild) {
    const range = document.createRange();
    const size = el.firstChild.length;
    range.setStart(el.firstChild, Math.min(piece.from, size));
    range.setEnd(el.firstChild, Math.min(piece.to, size));
    const said = range.getBoundingClientRect();
    if (said.height) r = said;
  }
  const page = $('page');
  const top = r.top - $('text').getBoundingClientRect().top;
  const { height } = r;
  const follow = jump || performance.now() > state.calm;
  const far = Math.abs(r.top - page.getBoundingClientRect().top) > innerHeight * 1.5;
  mark.classList.toggle('jump', jump || far);
  mark.style.transform = `translateY(${top - 3}px)`;
  mark.style.height = `${height + 6}px`;
  if (!follow) return;
  const to = top - page.clientHeight * 0.32;
  const still = jump || far || matchMedia('(prefers-reduced-motion: reduce)').matches;
  page.scrollTo({ top: to, behavior: still ? 'instant' : 'smooth' });
}

function drawReader() {
  const { book, ending } = state;
  if (!book) return;
  const { card, begun } = book;
  $('by').textContent = [card.author, length(card.minutes)].filter(Boolean).join('  \u00b7  ');
  $('hint').textContent = ending
    ? 'Reading ends with the marked line. Choose another line to end there.'
    : begun ? 'Choose a line to jump there.' : 'Reading starts at the marked line. Choose another line to start there.';
  tipped($('eye'), !ending ? 'Show the end' : begun ? 'Back to reading' : 'Show the start');
  drawBar();
}

$('text').onclick = async (e) => {
  const el = e.target.closest('[data-i]');
  const { book } = state;
  if (!el || !book || getSelection()?.toString()) return;
  const i = +el.dataset.i;
  const { script } = book;
  if (state.ending) {
    if (i >= script.first) await bound(script.first, i + 1);
  } else if (!book.begun) {
    if (i < script.end) await bound(i, script.end);
  } else if (i >= script.first && i < script.end) {
    // The words under the finger, not only their paragraph.
    const at = document.caretPositionFromPoint?.(e.clientX, e.clientY)?.offset ?? document.caretRangeFromPoint?.(e.clientX, e.clientY)?.startOffset ?? 0;
    const k = script.pieces.findIndex((p) => p.line > i || (p.line === i && p.to > at));
    if (k >= 0) jump(k);
  }
};

/** Moves the start or the end. What is read aloud stays, and only new runs are spoken. */
async function bound(first, end) {
  const { book } = state;
  const here = book.begun ? book.script.pieces[pieceNow()] : null;
  const playing = book.player?.playing;
  await readScript(book, first, end);
  if (state.book !== book) return;
  shadeText();
  if (here) {
    const k = book.script.pieces.findIndex((p) => p.line === here.line && p.from === here.from);
    begin(k < 0 ? 0 : k);
    if (playing && k >= 0) book.player.play();
  } else await keep();
  drawReader();
  placeMark();
}

// ---- Listening

async function keep() {
  const { book } = state;
  if (!book) return;
  Object.assign(book.card, { touched: Date.now(), piece: pieceNow() ?? 0 });
  const there = await store.keepCard(book.card).catch(() => (state.note = 'Your place could not be saved.'));
  if (there || state.book !== book) return;
  const reading = inReader();
  closeBook();
  $('bar').hidden = true;
  if (reading) await goHome();
}

/** Gets the audio going from a piece on. Playing is up to the reader. */
function begin(piece) {
  const { book } = state;
  const { script, card } = book;
  book.narrator?.stop();
  book.player?.close();
  book.ready ??= new Set();
  book.begun = true;
  card.pieces = script.pieces.length;
  card.runs = script.runs.length;
  card.sounds = [...new Set([...card.sounds, ...script.runs.map((r) => r.key)])];
  book.player = new Player(script.runs, book.ready, { onChange: moved, onEnd: () => jump(0) });
  book.player.setRate(state.rate);
  book.narrator = new Narrator(script, book.ready, {
    onReady: () => {
      state.note = '';
      book.player.found();
      card.made = countReady(book);
      if (card.made % 8 === 0 || card.made === card.runs) keep();
      drawBar();
    },
    onVoice: (part) => {
      if (part === null) localStorage.setItem('voice', 'here');
      state.voice = part;
      drawBar();
    },
    onTrouble: (what) => {
      state.note = {
        full: 'There is no room for more audio in this browser.',
        offline: 'The voice needs a connection the first time. It goes on by itself.',
        failed: 'The voice did not work. Trying again.',
      }[what];
      drawBar();
    },
  });
  const run = Math.max(script.runs.findLastIndex((r) => r.first <= piece), 0);
  // What was spoken before is found again by its name.
  const found = book.known ?? (book.known = store.keys('sounds').then((k) => k.forEach((key) => book.ready.add(key))));
  const { narrator, player } = book;
  player.go(run, piece - script.runs[run].first);
  found.then(() => {
    if (state.book !== book || book.narrator !== narrator) return;
    card.made = countReady(book);
    player.found();
    // A book that is only opened again makes no audio before it is played.
    if (player.playing || book.started) narrator.start(player.run);
    drawBar();
  });
}

const countReady = ({ script, ready }) => script.runs.reduce((n, r) => n + ready.has(r.key), 0);

function jump(piece) {
  const { book } = state;
  const { runs } = book.script;
  const run = Math.max(runs.findLastIndex((r) => r.first <= piece), 0);
  state.calm = 0;
  book.player.go(run, piece - runs[run].first);
  if (book.started) book.narrator.start(run);
  keep();
}

async function toggle() {
  const { book } = state;
  if (!book) return;
  if (!(await encodingOrSay())) return;
  if (!book.begun) {
    begin(0);
    state.ending = false;
    drawReader();
  }
  state.note = '';
  if (book.player.playing) return book.player.pause();
  book.started = true;
  book.player.play();
  book.known.then(() => state.book === book && book.narrator.start(book.player.run));
}

async function encodingOrSay() {
  if (await encoding()) return true;
  state.note = 'This browser can\u2019t make audio files. Try a current Chrome, Edge, Safari or Firefox.';
  drawBar();
  return false;
}

/** Called when another run, or the playing, changes. */
function moved() {
  drawBar();
  placeMark();
  tellSystem();
}

let marked = -1;
setInterval(() => {
  const k = state.book ? pieceNow() : null;
  if (k === null || k === marked) return;
  marked = k;
  keep();
  drawBar();
  placeMark();
  tellSystem();
}, 100);

function tellSystem() {
  const media = navigator.mediaSession;
  const { book } = state;
  if (!media || !book?.begun) return;
  const { card, script, player } = book;
  const chapter = script.chapters.findLast((c) => c.run <= player.run)?.title ?? card.title;
  const url = covers.get(card.id)?.url;
  if (media.metadata?.title !== chapter || media.metadata?.album !== card.title) {
    media.metadata = new MediaMetadata({ title: chapter, artist: card.author, album: card.title, artwork: url ? [{ src: url, type: 'image/jpeg' }] : [] });
  }
  media.playbackState = player.playing ? 'playing' : 'paused';
}

const chapterBy = (by) => {
  const { script, player } = state.book;
  const c = script.chapters;
  const now = c.findLastIndex((x) => x.run <= player.run);
  const to = c[Math.max(now + by, 0)];
  if (to) jump(script.runs[to.run].first);
};
for (const [what, act] of Object.entries({
  play: toggle, pause: toggle,
  seekbackward: () => state.book?.player.skip(-15), seekforward: () => state.book?.player.skip(15),
  previoustrack: () => state.book?.begun && chapterBy(-1), nexttrack: () => state.book?.begun && chapterBy(1),
})) navigator.mediaSession?.setActionHandler(what, act);

// ---- The bar and the settings

function drawBar() {
  const { book } = state;
  if (!book) return;
  $('bar').hidden = !inReader() && !book.begun;
  const { card, script, begun, player, ready } = book;
  const playing = !!player?.playing;
  $('play').querySelector('use').setAttribute('href', playing ? '#i-stop' : '#i-play');
  tipped($('play'), playing ? 'Stop' : begun ? 'Play' : 'Start listening');
  $('back').hidden = !begun;
  const done = begun && card.made === card.runs;
  const audio = done ? 'All audio is ready' : `${percent(card.made, card.runs)}% of the audio is ready`;
  let where = '';
  let under = begun ? audio : localStorage.getItem('voice') ? '' : `The voice is a ${megabytes(VOICE_BYTES)} download, once.`;
  if (begun) where = !inReader() ? card.title : playing && player.waiting ? 'Speaking this part\u2026' : `${percent(pieceNow(), script.pieces.length)}% read`;
  if (state.voice !== null) {
    where = 'Getting the voice ready\u2026';
    under = state.voice < 1 ? `${percent(state.voice, 1)}% of ${megabytes(VOICE_BYTES)}` : 'Almost there';
  }
  $('where').textContent = where;
  $('under').textContent = state.note || under;
  $('read').style.transform = `scaleX(${begun ? pieceNow() / script.pieces.length : 0})`;
  $('made').style.background = begun ? readyStripes(script.runs, ready) : 'none';
  $('this-book').hidden = !begun || !inReader();
  $('save').disabled = !done || state.saving;
  $('download').hidden = !inReader();
  // Not `disabled`, which would keep a tap or the keyboard from getting the reason.
  $('download').setAttribute('aria-disabled', !done || !!state.saving);
  tipped($('download'), state.saving ? 'Saving the audiobook\u2026' : done ? 'Download audiobook' : 'You can download the audiobook once the voice has finished the whole book');
  $('audio').textContent = state.note || (done ? audio : `${audio}. The audiobook can be downloaded once it is complete.`);
  for (const b of $('speeds').children) b.setAttribute('aria-pressed', +b.dataset.rate === state.rate);
}

/** Along the top edge of the bar: what is spoken. */
function readyStripes(runs, ready) {
  const stops = [];
  const n = Math.min(runs.length, 100);
  for (let i = 0; i < n; i++) {
    const on = ready.has(runs[Math.floor((i * runs.length) / n)].key);
    stops.push(`${on ? '#ffffff55' : 'transparent'} ${(i * 100) / n}% ${((i + 1) * 100) / n}%`);
  }
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

function setting(on) {
  $('settings').hidden = !on;
  $('gear').setAttribute('aria-expanded', on);
  if (on) store.used().then((n) => ($('space').textContent = n ? `Tomehum uses ${megabytes(n)} in this browser.` : ''));
}

/** Joins the finished audio of a book into one chaptered file. */
async function save(card) {
  if (state.saving) return;
  state.saving = true;
  const tell = (text) => {
    state.note = text;
    if (!inReader()) say(text);
    drawBar();
  };
  tell('Saving the audiobook\u2026');
  try {
    let script = state.book?.card.id === card.id ? state.book.script : null;
    if (!script) {
      const file = await store.get('files', card.id);
      script = await core.read(card.name, new Uint8Array(await file.data.arrayBuffer()), file.print, card.first, card.end, (await recipe()) ?? '');
    }
    const parts = [];
    const sizes = [];
    const chunks = [];
    const starts = [];
    let kind = 'aac';
    for (const run of script.runs) {
      const sound = await store.get('sounds', run.key);
      if (!sound) throw new Error('Some audio is missing. Open the book and press play to make it.');
      kind = sound.kind;
      starts.push(sizes.length);
      for (const n of sound.sizes) sizes.push(n);
      chunks.push(sound.sizes.length);
      parts.push(sound.data);
    }
    const cover = (await store.get('covers', card.id))?.data;
    const { head, tail } = await core.wrap({
      title: card.title, author: card.author, cover: cover && new Uint8Array(await cover.arrayBuffer()), kind, rate: RATE, sizes, chunks,
      marks: script.chapters.map((c) => ({ start: starts[c.run], title: c.title })),
    });
    const url = URL.createObjectURL(new Blob([head, ...parts, tail], { type: 'audio/mp4' }));
    make('a', { href: url, download: `${await core.fileName(card.title)}.m4b` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 600000);
    const long = (sizes.length * PACKET[kind]) / RATE / 60;
    tell(`Saved to your downloads: ${length(Math.round(long)).slice(6)}.${kind === 'opus' ? ' This browser makes Opus sound, which Apple Books can\u2019t play.' : ''}`);
  } catch (e) {
    tell(e.message);
  } finally {
    state.saving = false;
    drawBar();
  }
}

// ---- What the reader does

$('play').onclick = toggle;
$('back').onclick = () => state.book.player.skip(-15);
$('gear').onclick = () => setting($('settings').hidden);
$('home').onclick = goHome;
$('add').onclick = $('drop').onclick = () => $('pick').click();
$('pick').onchange = (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (files.length) addAll(files);
};
$('eye').onclick = () => {
  state.ending = !state.ending;
  state.calm = 0;
  drawReader();
  placeMark(true);
};
$('restart').onclick = async () => {
  const { book } = state;
  setting(false);
  book.narrator.stop();
  book.player.close();
  book.begun = book.started = false;
  book.card.pieces = book.card.piece = 0;
  state.ending = false;
  state.calm = 0;
  await keep();
  drawReader();
  placeMark(true);
};
$('save').onclick = () => save(state.book.card);
$('download').onclick = (e) => {
  if (e.currentTarget.getAttribute('aria-disabled') !== 'true') return save(state.book.card);
  showTip(e.currentTarget);
  setTimeout(showTip, 4000);
};
$('state').onclick = () => !inReader() && openBook(state.book.card);
$('speeds').append(...SPEEDS.map((rate) => {
  const b = make('button', { type: 'button', className: 'pill', textContent: `${rate}\u00d7` });
  b.dataset.rate = rate;
  b.onclick = () => {
    state.rate = rate;
    localStorage.setItem('rate', rate);
    state.book?.player?.setRate(rate);
    drawBar();
  };
  return b;
}));

for (const what of ['wheel', 'touchmove']) $('page').addEventListener(what, () => (state.calm = performance.now() + 6000), { passive: true });
addEventListener('pointerdown', (e) => {
  if (!$('settings').hidden && !e.target.closest('#settings, #gear')) setting(false);
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setting(false);
  if (e.key === ' ' && !e.target.closest('button, input, #settings') && state.book) {
    e.preventDefault();
    toggle();
  }
});
let lastWidth = innerWidth;
addEventListener('resize', () => {
  if (innerWidth !== lastWidth) placeMark(true);
  lastWidth = innerWidth;
});

const resting = matchMedia('(hover: hover)').matches ? 'Choose a book, or drop it here' : 'Choose a book';
$('drop-title').textContent = resting;
let hovering = 0;
const hover = (n) => {
  hovering = n;
  state.over = n > 0;
  document.body.classList.toggle('over', state.over);
  $('drop-title').textContent = state.over ? 'Let go to open' : resting;
};
addEventListener('dragenter', (e) => (e.preventDefault(), hover(hovering + 1)));
addEventListener('dragleave', () => hover(Math.max(hovering - 1, 0)));
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  hover(0);
  if (e.dataTransfer.files.length) addAll([...e.dataTransfer.files]);
});

document.addEventListener('pointerover', (e) => {
  showTip(e.pointerType === 'mouse' && e.target.closest?.('[data-tip]'));
});

function showTip(el) {
  const tip = $('tip');
  tip.classList.toggle('shown', !!el);
  if (!el) return;
  tip.textContent = el.dataset.tip;
  const r = el.getBoundingClientRect();
  const x = Math.max(8, Math.min(r.x + r.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 8));
  tip.style.transform = `translate(${x}px, ${r.y < 120 ? r.bottom + 7 : r.y - tip.offsetHeight - 8}px)`;
}

// ---- Start

followPointer(document);
light($('light'), () => ({ level: inReader() ? (state.book?.player?.level ?? 0) : 0, over: state.over ? 1 : 0 }));
$('first').append(book3d('a first book', 148, null));
say('');
goHome().catch(() => {
  show('empty');
  say('This browser keeps no data for this page, as in a private window. Books can\u2019t be added here.', true);
});

// A page the browser brings back as it was may be older than the library.
addEventListener('pageshow', (e) => {
  if (e.persisted && !state.book) goHome().catch(() => {});
});

// The service worker keeps the page for offline use, and lets the voice use several processor cores.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!crossOriginIsolated && !navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => !state.book && $('said').className !== 'warm' && location.reload(), { once: true });
  }
}
