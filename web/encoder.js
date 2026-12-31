// Turns the voice's samples into packets with the browser's own encoder.

/** The voice speaks at this rate, and encoders in browsers want twice that. */
export const VOICE_RATE = 24000;
export const RATE = 48000;

const KINDS = [
  ...[48000, 64000, 96000, 128000].map((bitrate) => ({ kind: 'aac', codec: 'mp4a.40.2', bitrate, aac: { format: 'aac' } })),
  { kind: 'opus', codec: 'opus', bitrate: 32000, opus: { format: 'opus', frameDuration: 20000 } },
];
/** Samples in one packet of each kind. */
export const PACKET = { aac: 1024, opus: 960 };

let chosen;

/** The best encoding this browser can do, or nothing. AAC plays everywhere; Opus does not in Apple's own apps. */
export function encoding() {
  chosen ??= (async () => {
    if (!globalThis.AudioEncoder) return null;
    for (const { kind, ...rest } of KINDS) {
      const config = { ...rest, sampleRate: RATE, numberOfChannels: 1 };
      const { supported } = await AudioEncoder.isConfigSupported(config).catch(() => ({ supported: false }));
      if (supported) return { kind, config };
    }
    return null;
  })();
  return chosen;
}

/** Half of a filter that finds the sample between two others: a windowed sinc. */
const BETWEEN = Array.from({ length: 12 }, (_, k) => {
  const x = k + 0.5;
  return (Math.sin(Math.PI * x) / (Math.PI * x)) * (0.5 + 0.5 * Math.cos((Math.PI * x) / 12.5));
});

/** Twice as many samples, with nothing added above what the voice had. */
export function doubled(pcm) {
  const out = new Float32Array(pcm.length * 2);
  for (let i = 0; i < pcm.length; i++) {
    let sum = 0;
    for (let k = 0; k < BETWEEN.length; k++) sum += BETWEEN[k] * ((pcm[i - k] ?? 0) + (pcm[i + 1 + k] ?? 0));
    out[i * 2] = pcm[i];
    out[i * 2 + 1] = sum;
  }
  return out;
}

/** Packets of `pcm`, which is at the voice's rate: all of them in one Blob, and the size of each. */
export async function encode(pcm) {
  const { config } = await encoding();
  const parts = [];
  const sizes = [];
  let failed;
  const encoder = new AudioEncoder({
    output(chunk) {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      parts.push(bytes);
      sizes.push(bytes.length);
    },
    error: (e) => (failed = e),
  });
  try {
    encoder.configure(config);
    const all = doubled(pcm);
    for (let at = 0; at < all.length; at += RATE) {
      const data = all.subarray(at, at + RATE);
      const sound = new AudioData({
        format: 'f32-planar', sampleRate: RATE, numberOfFrames: data.length, numberOfChannels: 1, timestamp: (at / RATE) * 1e6, data,
      });
      encoder.encode(sound);
      sound.close();
    }
    await encoder.flush();
  } catch (e) {
    throw failed ?? e;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  return { data: new Blob(parts), sizes: Uint32Array.from(sizes) };
}

/** Values a second of how loud the voice is. */
export const BEATS = 25;

/** How loud `pcm` is over time, 0 to 255. The root keeps quiet words visible. */
export function loudness(pcm) {
  const step = VOICE_RATE / BEATS;
  const out = new Uint8Array(Math.floor(pcm.length / step));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let k = i * step; k < (i + 1) * step; k++) sum += pcm[k] * pcm[k];
    out[i] = Math.min(Math.sqrt(Math.sqrt(sum / step) * 5), 1) * 255;
  }
  return out;
}
