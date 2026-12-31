// Speaks a book, run by run, on this device. What is finished goes into the store, so it is never made twice.

import { PhononTTS } from './phonon/index.js';
import { VOICE_RATE, encode, encoding, loudness } from './encoder.js';
import * as store from './store.js';

const FROM = 'https://huggingface.co/gradium/phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f';
const MODEL = {
  weights: { q8: `${FROM}/model.q8.gguf` },
  tokenizer: `${FROM}/tokenizer.json`,
  config: `${FROM}/config.json`,
  voices: { default: `${FROM}/default-voice.safetensors` },
};
const SEED = 7;
/** Bytes of the voice, which is downloaded once. */
export const VOICE_BYTES = 65051091;

let loading;

/** The voice. `progress` hears how much has arrived, 0 to 1, while it is downloaded. */
function voice(progress) {
  loading ??= PhononTTS.load({
    lang: 'en',
    model: MODEL,
    device: new URLSearchParams(location.search).get('device') ?? 'auto',
    onProgress: ({ file, loaded }) => {
      if (file === 'weights') progress(Math.min(loaded / VOICE_BYTES, 1));
    },
  }).catch((e) => {
    loading = undefined;
    throw e;
  });
  return loading;
}

/** Names the audio of this voice in this browser. A change here makes all of it anew. */
export async function recipe() {
  const e = await encoding();
  return e && `phonon-31m-en web ${e.kind} 1`;
}

/** Speaks one run: its pieces one after another, each with its silence. */
async function speakRun(tts, script, run, signal) {
  const parts = [];
  const starts = [];
  let size = 0;
  for (let i = run.first; i < run.end; i++) {
    const { words, rest } = script.pieces[i];
    starts.push(size / VOICE_RATE);
    for await (const pcm of tts.stream(words, { seed: SEED, signal })) {
      parts.push(pcm);
      size += pcm.length;
    }
    signal.throwIfAborted();
    size += (rest * VOICE_RATE) / 1000;
    parts.push(size);
  }
  const all = new Float32Array(size);
  let at = 0;
  for (const p of parts) {
    if (typeof p === 'number') at = p;
    else {
      all.set(p, at);
      at += p.length;
    }
  }
  const { kind } = await encoding();
  return { kind, starts, seconds: size / VOICE_RATE, loud: loudness(all), ...(await encode(all)) };
}

export class Narrator {
  /** `script` with the names in `ready` spoken already. The hooks hear of progress. */
  constructor(script, ready, { onReady, onVoice, onTrouble }) {
    Object.assign(this, { script, ready, onReady, onVoice, onTrouble });
    this.next = 0;
  }

  /** Goes on from run `at`, then with what comes before it. */
  start(at) {
    this.next = at;
    // The run being spoken is finished first, unless the reader waits for another.
    if (this.speaking !== undefined && this.speaking !== at && !this.ready.has(this.script.runs[at].key)) this.once?.abort();
    this.working ??= this.#work().finally(() => (this.working = undefined));
  }

  stop() {
    this.stopped = true;
    this.once?.abort();
  }

  #missing() {
    const { runs } = this.script;
    for (let k = 0; k < runs.length; k++) {
      const i = (this.next + k) % runs.length;
      if (!this.ready.has(runs[i].key)) return i;
    }
    return -1;
  }

  async #work() {
    let again = 0;
    while (!this.stopped) {
      const i = this.#missing();
      if (i < 0) return;
      const run = this.script.runs[i];
      this.once = new AbortController();
      try {
        const tts = await voice(this.onVoice);
        this.onVoice(null);
        if (this.stopped) return;
        this.speaking = i;
        const sound = await speakRun(tts, this.script, run, this.once.signal);
        await store.put('sounds', run.key, sound);
        this.ready.add(run.key);
        again = 0;
        this.onReady(i);
      } catch (e) {
        if (this.stopped) return;
        if (this.once.signal.aborted) continue;
        console.error(e);
        const full = e?.name === 'QuotaExceededError';
        const offline = navigator.onLine === false;
        this.onTrouble(full ? 'full' : offline ? 'offline' : 'failed');
        if (full || (++again > 4 && !offline)) return;
        await new Promise((done) => setTimeout(done, 2000 * Math.min(again, 5)));
      } finally {
        this.speaking = undefined;
      }
    }
  }
}
