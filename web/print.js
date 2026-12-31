// Finds what is printed on the pages of a PDF, in the rows `read_print` in web/src/pdf.blood takes.

const clean = (s) => s.replace(/[\t\n\r]+/g, ' ');

/** The bookmarks of a PDF, down to the second level. Those further down name single paragraphs. */
async function bookmarks(pdf) {
  const rows = [];
  const walk = async (list, deep) => {
    for (const mark of list ?? []) {
      try {
        const to = typeof mark.dest === 'string' ? await pdf.getDestination(mark.dest) : mark.dest;
        if (to) {
          const page = typeof to[0] === 'number' ? to[0] : await pdf.getPageIndex(to[0]);
          rows.push(`mark\t${page}\t${clean(mark.title).trim()}`);
        }
      } catch {
        // A bookmark that leads nowhere says nothing about the book.
      }
      if (deep > 1) await walk(mark.items, deep - 1);
    }
  };
  await walk(await pdf.getOutline().catch(() => null), 2);
  return rows;
}

/** The lines of one page. Pieces of text at nearly one height, each to the right of the last, are one line. */
export function linesOf(items, styles) {
  const lines = [];
  let line = null;
  for (const item of items) {
    if (item.str === undefined) continue;
    const [a, b, , , x, y] = item.transform;
    // Text that runs up the side of a page is no line of the book.
    if (Math.abs(b) > Math.abs(a)) continue;
    const { ascent = 0.9, descent = -0.2, fontFamily } = styles[item.fontName] ?? {};
    const size = (item.height || Math.hypot(a, b)) * (ascent - descent > 0.5 ? ascent - descent : 1.1);
    if (item.str.trim() !== '') {
      const tall = Math.max(size, line?.size ?? 0);
      const goes = line && !line.over && Math.abs(y - line.y) < tall * 0.55 && x > line.right - tall * 1.5;
      if (!goes) {
        line = { x, y, size, right: x, text: '', letters: 0, mono: 0, over: false };
        lines.push(line);
      } else if (/^\d+$/.test(line.text) && size > line.size * 1.2) {
        // The number of a note and the note.
        line.text += ' ';
      } else if (x - line.right > tall * 0.18 && !/\s$/.test(line.text) && !/^\s/.test(item.str)) {
        line.text += ' ';
      }
      // The larger letters tell where a line stands, not a small number hung above it.
      if (size > line.size) Object.assign(line, { size, y });
      line.letters += item.str.length;
      if (fontFamily === 'monospace') line.mono += item.str.length;
      line.right = x + item.width;
    }
    if (line) {
      if (item.str.trim() !== '' || !/\s$/.test(line.text)) line.text += item.str;
      if (item.hasEOL) line.over = true;
    }
  }
  return inOrder(lines);
}

/**
 * A page draws its lines in any order, such as a chapter's number last. Without columns, they are read from the top.
 * A footer that is drawn first stays first on every page, so that the next step knows it again.
 */
function inOrder(all) {
  let feet = 0;
  while (feet < all.length && all.slice(feet + 1).every((l) => l.y > all[feet].y || Math.abs(l.y - all[feet].y) < 1)) feet++;
  if (feet === all.length) return all;
  const lines = all.slice(feet);
  const down = lines.toSorted((a, b) => b.y - a.y);
  let beside = 0;
  for (let i = 1; i < down.length; i++) {
    const [a, b] = [down[i - 1], down[i]];
    if (a.y - b.y < Math.min(a.size, b.size) * 0.5 && (a.right < b.x || b.right < a.x)) beside++;
  }
  return beside > lines.length * 0.2 ? all : [...all.slice(0, feet), ...down];
}

/** Text drawn sideways on a page that is shown turned, as the reader sees it. */
function upright(items, page) {
  let across = 0;
  for (const { str, transform: [a, b] = [] } of items) if (str) across += Math.abs(b) > Math.abs(a) ? str.length : -str.length;
  if (across <= 0 || page.rotate % 180 === 0) return items;
  const [left, bottom, right, top] = page.view;
  return items.map((item) => {
    if (!item.transform) return item;
    const [a, b, c, d, x, y] = item.transform;
    const transform = page.rotate === 90 ? [b, -a, d, -c, y - bottom, right - x] : [-b, a, -d, c, top - y, x - left];
    return { ...item, transform };
  });
}

/** The page's text. PDF.js has `getTextContent` for this, but Safari can't run the loop in it. */
async function textOf(page) {
  const items = [];
  const styles = {};
  const reader = page.streamTextContent().getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return { items, styles };
    items.push(...value.items);
    Object.assign(styles, value.styles);
  }
}

/** Every printed line and bookmark of `pdf`. `progress` hears how many pages are read. */
export async function printed(pdf, progress = () => {}) {
  const rows = [];
  let first = 0;
  for (let i = 0; i < pdf.numPages; i++) {
    const page = await pdf.getPage(i + 1);
    const { items, styles } = await textOf(page);
    for (const l of linesOf(upright(items, page), styles)) {
      const text = clean(l.text).trim();
      if (i === 0) first += new TextEncoder().encode(text).length;
      const mono = l.mono > l.letters * 0.9 && l.letters > 10 ? 1 : 0;
      if (text) rows.push(`line\t${i}\t${l.x.toFixed(2)}\t${l.y.toFixed(2)}\t${l.size.toFixed(2)}\t${mono}\t${text}`);
    }
    page.cleanup();
    if (i % 20 === 0) progress(i, pdf.numPages);
  }
  return { rows: [...rows, ...(await bookmarks(pdf))].join('\n'), first };
}
