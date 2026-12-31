// Runs the part written in Blood in a worker, so the page never waits for it.

const worker = new Worker(new URL('./core-worker.js', import.meta.url), { type: 'module' });
const waiting = new Map();
let last = 0;

worker.onmessage = ({ data: { id, result, error } }) => {
  const { done, fail } = waiting.get(id);
  waiting.delete(id);
  if (error) fail(new Error(error));
  else done(result);
};
worker.onerror = () => {
  for (const { fail } of waiting.values()) fail(new Error('The book reader stopped. Reload the page.'));
  waiting.clear();
};

const ask = (what, ...args) =>
  new Promise((done, fail) => {
    const id = ++last;
    waiting.set(id, { done, fail });
    worker.postMessage({ id, what, args });
  });

/** The book's id and its format, which is empty for a file that is no book. */
export const nameOf = (name, data) => ask('nameOf', name, data);
/** The script of a book. `print` is the text of a PDF, in the rows of print.js, instead of `data`. */
export const read = (name, data, print, first, end, voice) => ask('read', name, data, print, first, end, voice);
export const covers = (name, data) => ask('covers', name, data);
export const coverShape = (w, h) => ask('coverShape', w, h);
export const coverPage = (letters, pixels) => ask('coverPage', letters, pixels);
export const fileName = (title) => ask('fileName', title);
/** What goes before and after the packets of an audio file. */
export const wrap = (tape) => ask('wrap', tape);
