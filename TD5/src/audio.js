let ctx = null;
export let muted = false;

// Must be called from a user gesture (browsers block audio until then).
export function unlock() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume();
}

export function setMuted(m) { muted = m; }

export function tone(freq, dur = 0.08, type = 'sine', vol = 0.12, delay = 0) {
  if (muted || !ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const chime = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.15, i * 0.08));
export const blip = () => tone(880, 0.05, 'square', 0.04);
export const fail = () => tone(140, 0.6, 'sawtooth', 0.1);
