// Plays the audio of a book, run after run, with one audio element. The browser keeps that going in the background.

import * as core from './core.js';
import { PACKET, RATE } from './encoder.js';
import * as store from './store.js';

/** The encoder's silence in front of every run, in seconds. */
const LEAD_IN = { aac: 2112 / RATE, opus: 312 / RATE };

/** A run as a file of its own, which an audio element can play and search. */
async function loadRun(key) {
  const sound = await store.get('sounds', key);
  if (!sound) return null;
  const { head, tail } = await core.wrap({ kind: sound.kind, rate: RATE, sizes: sound.sizes, chunks: [sound.sizes.length] });
  const url = URL.createObjectURL(new Blob([head, sound.data, tail], { type: 'audio/mp4' }));
  return { key, url, sound, lead: LEAD_IN[sound.kind], length: (sound.sizes.length * PACKET[sound.kind]) / RATE };
}

export class Player {
  playing = false;
  run = 0;
  rate = 1;
  #audio = new Audio();
  #now = null;
  #ahead = null;
  #turn = 0;

  /** `ready` says whether a run can be played. `onChange` hears when a run or the playing changes. */
  constructor(runs, ready, { onChange, onEnd }) {
    Object.assign(this, { runs, ready, onChange, onEnd });
    this.#audio.preservesPitch = true;
    this.#audio.onended = () => this.#over();
    // The system can pause as well, for a call or when headphones are pulled out.
    this.#audio.onpause = () => {
      if (this.#audio.ended || !this.#audio.paused || !this.playing || !this.#now) return;
      this.playing = false;
      this.onChange();
    };
    this.#audio.onerror = () => this.#now && this.#audio.src && this.#over();
  }

  get waiting() {
    return !this.#now;
  }

  /** Seconds into the run, without the silence in front. */
  get at() {
    return this.#now ? Math.max(this.#audio.currentTime - this.#now.lead, 0) : 0;
  }

  /** Which piece of the run is heard, or will be once the run is spoken. */
  get piece() {
    if (!this.#now) return this.want?.piece ?? 0;
    const { starts } = this.#now.sound;
    let k = 0;
    while (k + 1 < starts.length && this.at + 0.02 >= starts[k + 1]) k++;
    return k;
  }

  /** How loud the voice is now, 0 to 1. */
  get level() {
    if (!this.playing || !this.#now) return 0;
    return (this.#now.sound.loud[Math.floor(this.at * 25)] ?? 0) / 255;
  }

  /** Moves to a piece of a run, `skip` seconds into it. Sound starts once that run is spoken. */
  async go(run, piece = 0, skip = 0) {
    const turn = ++this.#turn;
    this.run = run;
    this.want = { piece, skip };
    this.#let(this.#now);
    this.#now = null;
    this.#audio.pause();
    // Without this, playing again would go on with the old run.
    this.#audio.removeAttribute('src');
    this.#audio.load();
    this.onChange();
    await this.#fill(turn);
  }

  /** Called when a run was spoken: the one being waited for may be it. */
  async found() {
    if (!this.#now) await this.#fill(this.#turn);
    else this.#prepare();
  }

  async #fill(turn) {
    if (this.run >= this.runs.length || !this.ready.has(this.runs[this.run].key)) return;
    const { key } = this.runs[this.run];
    const ahead = this.#ahead?.key === key ? this.#ahead : await loadRun(key);
    if (turn !== this.#turn || this.#now) {
      if (ahead !== this.#ahead) this.#let(ahead);
      return;
    }
    if (!ahead) return;
    if (this.#ahead === ahead) this.#ahead = null;
    this.#now = ahead;
    this.#audio.src = ahead.url;
    // A new file starts at the usual speed.
    this.#audio.playbackRate = this.#audio.defaultPlaybackRate = this.rate;
    const from = (ahead.sound.starts[this.want.piece] ?? 0) + this.want.skip;
    if (from > 0) this.#audio.currentTime = from + ahead.lead;
    if (this.playing) this.#sound();
    this.onChange();
    this.#prepare();
  }

  /** Has the next run at hand, so there is no gap. */
  async #prepare() {
    const next = this.runs[this.run + 1];
    if (!next || !this.ready.has(next.key) || this.#ahead?.key === next.key) return;
    const turn = this.#turn;
    const ahead = await loadRun(next.key);
    if (turn !== this.#turn || this.#ahead?.key === next.key) this.#let(ahead);
    else {
      this.#let(this.#ahead);
      this.#ahead = ahead;
    }
  }

  #over() {
    if (!this.#now) return;
    if (this.run + 1 >= this.runs.length) {
      this.playing = false;
      this.onEnd();
    } else this.go(this.run + 1);
  }

  #sound() {
    this.#audio.play().catch((e) => {
      if (e.name === 'AbortError') return;
      this.playing = false;
      this.onChange();
    });
  }

  play() {
    this.playing = true;
    if (this.#now) this.#sound();
    // A phone lets a page play later only if it began to while the finger was down.
    else this.#audio.play().catch(() => {});
    this.onChange();
  }

  pause() {
    this.playing = false;
    this.#audio.pause();
    this.onChange();
  }

  setRate(rate) {
    this.rate = rate;
    this.#audio.playbackRate = this.#audio.defaultPlaybackRate = rate;
  }

  /** Moves by `by` seconds within the run, or into the ones next to it. */
  async skip(by) {
    if (!this.#now) return;
    const to = this.at + by;
    if (to < 0 && this.run > 0) {
      const before = await store.get('sounds', this.runs[this.run - 1].key);
      if (before) return this.go(this.run - 1, 0, Math.max(before.seconds + to, 0));
    }
    if (to >= this.#now.sound.seconds && this.run + 1 < this.runs.length) return this.go(this.run + 1);
    this.#audio.currentTime = Math.max(to, 0) + this.#now.lead;
    this.onChange();
  }

  close() {
    this.#turn++;
    this.playing = false;
    this.#audio.onended = this.#audio.onpause = this.#audio.onerror = null;
    this.#audio.pause();
    this.#audio.removeAttribute('src');
    this.#let(this.#now);
    this.#let(this.#ahead);
    this.#now = this.#ahead = null;
  }

  #let(run) {
    if (run) URL.revokeObjectURL(run.url);
  }
}
