// Finds a book's cover and makes it a JPEG, for the shelf and the audiobook.

import * as core from './core.js';

/** Rows of pixels a saved cover has at most, as in the Mac app. */
const ROWS = 1600;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(Math.round(w), 1);
  c.height = Math.max(Math.round(h), 1);
  return c;
}

async function picture(bytes) {
  const head = new TextDecoder().decode(bytes.subarray(0, 600));
  const url = URL.createObjectURL(new Blob([bytes], head.includes('<svg') ? { type: 'image/svg+xml' } : {}));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function saved(source, w, h) {
  if (!(await core.coverShape(Math.round(w), Math.round(h)))) return null;
  const tall = Math.min(h, ROWS);
  const c = canvas((w * tall) / h, tall);
  const ink = c.getContext('2d');
  ink.fillStyle = '#fff';
  ink.fillRect(0, 0, c.width, c.height);
  ink.drawImage(source, 0, 0, c.width, c.height);
  // The left edge gives the spine its colour.
  const dot = canvas(1, 1).getContext('2d');
  dot.drawImage(c, 0, 0, Math.max(c.width / 12, 1), c.height, 0, 0, 1, 1);
  const [r, g, b] = dot.getImageData(0, 0, 1, 1).data;
  const data = await new Promise((done) => c.toBlob(done, 'image/jpeg', 0.88));
  return data && { data, edge: `rgb(${r}, ${g}, ${b})` };
}

/** The cover of a book that is no PDF, or null. */
export async function coverOf(name, data) {
  for (const found of await core.covers(name, data)) {
    try {
      const image = await picture(found);
      const cover = await saved(image, image.naturalWidth || 600, image.naturalHeight || 900);
      if (cover) return cover;
    } catch {
      // A broken picture; the next one may be whole.
    }
  }
  return null;
}

/** Page one of a PDF, if it is a cover. `letters` is how much text is on it. */
export async function coverOfPdf(pdf, letters) {
  const page = await pdf.getPage(1);
  const one = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: ROWS / Math.max(one.width, one.height) });
  const c = canvas(viewport.width, viewport.height);
  await page.render({ canvas: c, viewport }).promise;
  const few = canvas(40, 60).getContext('2d');
  few.imageSmoothingQuality = 'high';
  few.drawImage(c, 0, 0, 40, 60);
  if (!(await core.coverPage(letters, new Uint8Array(few.getImageData(0, 0, 40, 60).data.buffer)))) return null;
  return saved(c, c.width, c.height);
}
