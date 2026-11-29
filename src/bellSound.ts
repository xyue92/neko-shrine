// A soft, synthesized bell chime via WebAudio — no audio file to download.
// Muted by default; unlocks on the first user gesture (AudioContext.resume).
// The mute state is remembered in localStorage.

const KEY = "neko.muted";
let muted = true;
try {
  const saved = localStorage.getItem(KEY);
  muted = saved === null ? true : saved === "1";
} catch {
  /* ignore */
}

let ctx: AudioContext | null = null;

export function isMuted(): boolean {
  return muted;
}

export function toggleMute(): boolean {
  muted = !muted;
  try {
    localStorage.setItem(KEY, muted ? "1" : "0");
  } catch {
    /* ignore */
  }
  // Unlock audio on the (un)mute gesture so the next ring can sound.
  if (!muted) ensureCtx();
  return muted;
}

function ensureCtx(): AudioContext | null {
  try {
    ctx = ctx ?? new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Play one gentle bell. No-op when muted. */
export function playBell(): void {
  if (muted) return;
  const audio = ensureCtx();
  if (!audio) return;
  const now = audio.currentTime;
  // A few inharmonic partials with a quick attack and long soft decay.
  const partials: [number, number][] = [
    [784, 1],
    [1568, 0.5],
    [2350, 0.22],
  ];
  for (const [freq, g] of partials) {
    const osc = audio.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12 * g, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.3);
    osc.connect(gain).connect(audio.destination);
    osc.start(now);
    osc.stop(now + 1.3);
  }
}
