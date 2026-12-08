// Sound + vibration so outdoor staff know the result without looking at the screen.
// Tones are generated with Web Audio (no audio files to download or cache).

let ctx: AudioContext | null = null;

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine") {
  ctx ??= new AudioContext();
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.4, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export type Feedback = "success" | "already" | "error";

export function signal(kind: Feedback) {
  try {
    if (kind === "success") { tone(880, 0, 0.12); tone(1320, 0.13, 0.18); }
    if (kind === "already") { tone(660, 0, 0.15); }
    if (kind === "error") { tone(220, 0, 0.35, "square"); }
  } catch {
    // Audio can be unavailable (e.g. before the first tap); vibration still works.
  }
  navigator.vibrate?.(kind === "success" ? 120 : kind === "already" ? [60, 60, 60] : [300, 100, 300]);
}

/** Browsers only allow audio after a user gesture; call this from the first tap. */
export function unlockAudio() {
  ctx ??= new AudioContext();
  void ctx.resume();
}
