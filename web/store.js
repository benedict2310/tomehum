// Everything the reader has, kept in this browser: books, how far they are, covers and audio.

const NAME = 'audibook';
/** `cards` say how far each book is, `files` hold the books, `sounds` the audio by the name of its run. */
const STORES = ['cards', 'files', 'covers', 'sounds'];

let opened;

function open() {
  opened ??= new Promise((done, fail) => {
    const ask = indexedDB.open(NAME, 1);
    ask.onupgradeneeded = () => STORES.forEach((s) => ask.result.createObjectStore(s));
    ask.onsuccess = () => done(ask.result);
    ask.onerror = () => fail(ask.error);
  });
  return opened;
}

async function run(stores, mode, work) {
  const db = await open();
  return new Promise((done, fail) => {
    const t = db.transaction(stores, mode);
    const ask = work(t);
    t.oncomplete = () => done(ask?.result);
    // A failed request says why only once it has undone the transaction.
    t.onabort = () => fail(t.error);
  });
}

export const get = (store, key) => run(store, 'readonly', (t) => t.objectStore(store).get(key));
export const put = (store, key, value) => run(store, 'readwrite', (t) => t.objectStore(store).put(value, key));
export const drop = (store, key) => run(store, 'readwrite', (t) => t.objectStore(store).delete(key));
export const keys = (store) => run(store, 'readonly', (t) => t.objectStore(store).getAllKeys());

/** Every book, the last one read first. */
export async function cards() {
  const all = await run('cards', 'readonly', (t) => t.objectStore('cards').getAll());
  return all.sort((a, b) => b.touched - a.touched);
}

/** Saves how far a book is. False if it was removed, as another tab may do. */
export const keepCard = (card) =>
  run('cards', 'readwrite', (t) => {
    const cards = t.objectStore('cards');
    const ask = cards.getKey(card.id);
    ask.onsuccess = () => ask.result !== undefined && cards.put(card, card.id);
    return ask;
  }).then((key) => key !== undefined);

/** Adds a book. It is there completely or not at all. */
export const add = (card, file) =>
  run(['cards', 'files'], 'readwrite', (t) => {
    t.objectStore('files').put(file, card.id);
    t.objectStore('cards').put(card, card.id);
  });

/** Deletes a book and its audio, but not audio another book shares. */
export async function dropBook(card) {
  const shared = new Set();
  for (const other of await cards()) if (other.id !== card.id) for (const key of other.sounds) shared.add(key);
  await run(STORES, 'readwrite', (t) => {
    for (const s of ['cards', 'files', 'covers']) t.objectStore(s).delete(card.id);
    for (const key of card.sounds) if (!shared.has(key)) t.objectStore('sounds').delete(key);
  });
}

/** Asks the browser not to clear all this when space runs low. */
export const keepForGood = () => navigator.storage?.persist?.().catch(() => false);

/** Bytes used here, or nothing where the browser does not say. */
export const used = async () => (await navigator.storage?.estimate?.().catch(() => null))?.usage;
