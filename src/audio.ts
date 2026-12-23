let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(next: boolean): void {
  muted = next;
}

export function isMuted(): boolean {
  return muted;
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

function beep(freq: number, duration: number, type: OscillatorType, gain = 0.05): void {
  if (muted) return;
  const ac = audio();
  if (!ac) return;
  void ac.resume();
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  amp.gain.value = gain;
  osc.connect(amp);
  amp.connect(ac.destination);
  const now = ac.currentTime;
  amp.gain.setValueAtTime(gain, now);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.start(now);
  osc.stop(now + duration);
}

export const sfx = {
  tap: () => beep(520, 0.06, 'triangle', 0.04),
  join: () => {
    beep(440, 0.08, 'sine', 0.05);
    setTimeout(() => beep(660, 0.1, 'sine', 0.05), 70);
  },
  reveal: () => beep(280, 0.12, 'sawtooth', 0.03),
  vote: () => beep(360, 0.09, 'square', 0.03),
  win: () => {
    beep(523, 0.1, 'triangle', 0.05);
    setTimeout(() => beep(659, 0.1, 'triangle', 0.05), 90);
    setTimeout(() => beep(784, 0.16, 'triangle', 0.05), 180);
  },
  steal: () => beep(180, 0.2, 'sawtooth', 0.04),
};

export function haptic(pattern: number | number[] = 12): void {
  if (muted) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* ignore */
  }
}
