// Calls the WebAssembly module built from Blood. See web/src/host.blood for what each function takes.

const coder = new TextEncoder();
const decoder = new TextDecoder();
const text = (s) => coder.encode(s);
const NONE = 0xffffffff;

const load = async () => {
  // Not streamed, since some servers send the file under a type that streaming refuses.
  const file = await fetch(new URL('./book.wasm', import.meta.url));
  const { instance } = await WebAssembly.instantiate(await file.arrayBuffer(), {});
  instance.exports.__wasm_call_ctors?.();
  return instance.exports;
};
let loading = load();

/** Puts byte arrays into the module's memory, calls `name` and hands back what `use` makes of it. */
async function call(name, args, use) {
  const e = await loading;
  const held = [];
  const room = (size) => {
    const at = e.blood_alloc(size || 1, 16) >>> 0;
    held.push([at, size || 1]);
    return at;
  };
  try {
    const flat = args.flatMap((a) => {
      if (!(a instanceof Uint8Array)) return [a];
      const at = room(a.length);
      new Uint8Array(e.memory.buffer, at, a.length).set(a);
      return [at, a.length];
    });
    return use(e, flat, room);
  } catch (error) {
    // A trap leaves the module's memory in no state to go on with.
    if (error instanceof WebAssembly.RuntimeError) loading = load();
    throw new Error('This book could not be read.', { cause: error });
  } finally {
    if ((await loading) === e) for (const [at, size] of held) e.blood_free(at, size);
  }
}

/** Calls a function that writes its answer into room of `size` bytes, or says how much it needs. */
const answer = (name, args, size) =>
  call(name, args, (e, flat, room) => {
    for (;;) {
      const at = room(size);
      const n = Number(e[name](...flat, at, size));
      if (n >= 0) return new Uint8Array(e.memory.buffer, at, n).slice();
      size = -n;
    }
  });

function script(said) {
  const out = { lines: [], pieces: [], runs: [], chapters: [] };
  for (const row of said.split('\n')) {
    const [kind, ...f] = row.split('\t');
    if (kind === 'error') throw new Error(f[0]);
    if (kind === 'book') {
      Object.assign(out, { title: f[0], author: f[1], language: f[2], minutes: +f[3], first: +f[4], end: +f[5] });
    }
    if (kind === 'h' || kind === 'p') out.lines.push({ head: kind === 'h', text: f[0] });
    if (kind === 'say') out.pieces.push({ line: +f[0], from: +f[1], to: +f[2], rest: +f[3], words: f[4] });
    if (kind === 'run') out.runs.push({ first: +f[0], end: +f[1], key: f[2] });
    if (kind === 'chapter') out.chapters.push({ run: +f[0], title: f[1] });
  }
  return out;
}

const number = (b, at) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;

const jobs = {
  async nameOf(name, data) {
    const [id, format] = decoder.decode(await answer('bb_name', [text(name), data], 100)).split(' ');
    return { id, format };
  },
  async read(name, data, print, first, end, voice) {
    const from = print === undefined ? data : text(print);
    const args = [text(name), from, print === undefined ? 0 : 1, first ?? NONE, end ?? NONE, text(voice)];
    return script(decoder.decode(await answer('bb_read', args, from.length * 4 + 65536)));
  },
  async covers(name, data) {
    const all = await answer('bb_covers', [text(name), data], 1 << 20);
    const out = [];
    for (let at = 0; at + 4 <= all.length; ) {
      const size = number(all, at);
      out.push(all.slice(at + 4, at + 4 + size));
      at += 4 + size;
    }
    return out;
  },
  coverShape: (w, h) => call('bb_cover_shape', [w, h], (e, flat) => e.bb_cover_shape(...flat) === 1),
  coverPage: (letters, pixels) => call('bb_cover_page', [letters, pixels], (e, flat) => e.bb_cover_page(...flat) === 1),
  fileName: async (title) => decoder.decode(await answer('bb_file_name', [text(title)], 400)),
  async wrap({ title = '', author = '', cover = new Uint8Array(), kind, rate, sizes, chunks, marks = [] }) {
    const field = (s) => s.replace(/[\t\r\n]+/g, ' ');
    const rows = [`title\t${field(title)}`, `author\t${field(author)}`, `rate\t${rate}`, `kind\t${kind}`];
    for (const n of chunks) rows.push(`chunk\t${n}`);
    for (const m of marks) rows.push(`mark\t${m.start}\t${field(m.title)}`);
    const bytes = new Uint8Array(sizes.length * 4);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < sizes.length; i++) view.setUint32(i * 4, sizes[i]);
    const all = await answer('bb_wrap', [text(rows.join('\n')), cover, bytes], bytes.length + cover.length + 65536);
    const head = number(all, 0);
    return { head: all.slice(4, 4 + head), tail: all.slice(4 + head) };
  },
};

onmessage = async ({ data: { id, what, args } }) => {
  try {
    postMessage({ id, result: await jobs[what](...args) });
  } catch (error) {
    postMessage({ id, error: error.message });
  }
};
