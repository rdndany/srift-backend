/**
 * The sound of an ore or a metal as it is struck and broken: each rings in its own way, on top of the crunch of the stone it sits in.
 * Coal is dull, iron clanks, gold chimes warm and low, diamond rings bright and long, emerald is a glassy bell, lapis a deep knock,
 * redstone rasps, copper clunks, amethyst chimes in a clear note, obsidian booms. Everything is made on the spot (no audio files).
 */

export type OreVoice = 'coal' | 'iron' | 'gold' | 'diamond' | 'emerald' | 'lapis' | 'redstone' | 'copper' | 'amethyst' | 'obsidian' | 'crystal' | 'mineral';

const word = (key: string) => new RegExp(`(^|_)${key}(_|$)`);
const RULES: [RegExp, OreVoice][] = [
  [word('coal'), 'coal'],
  [word('iron'), 'iron'],
  [word('gold'), 'gold'],
  [word('diamond'), 'diamond'],
  [word('emerald'), 'emerald'],
  [word('lapis'), 'lapis'],
  [word('redstone'), 'redstone'],
  [word('copper'), 'copper'],
  [word('amethyst'), 'amethyst'],
  [word('obsidian'), 'obsidian'],
  [/^crystal(_|$)/, 'crystal'],
  [/(^|_)(cinnabar|sulfur|sulphur|salt|mineral)(_|$)/, 'mineral'],
];

const cache = new Map<string, OreVoice | null>();

/** Which ore voice a block (by its name) has, or null for a block that is only itself. */
export function oreVoiceOf(name: string | undefined): OreVoice | null {
  if (!name) return null;
  const hit = cache.get(name);
  if (hit !== undefined) return hit;
  let voice: OreVoice | null = null;
  for (const [re, v] of RULES) {
    if (re.test(name)) {
      voice = v;
      break;
    }
  }
  cache.set(name, voice);
  return voice;
}

interface Ring {
  freq: number;
  gain: number;
  /** Seconds it rings. */
  decay: number;
  type?: OscillatorType;
  /** The pitch ends at this share of where it began. */
  drop?: number;
  /** A second voice this many cents away, for warmth. */
  detune?: number;
}

interface Tick {
  type: BiquadFilterType;
  freq: number;
  q: number;
  decay: number;
  gain: number;
}

interface Recipe {
  partials: Ring[];
  tick?: Tick;
  /** Small bright points of sound scattered over the first moments (a gem's sparkle), or the grit of redstone. */
  sparkle?: { count: number; freq: [number, number]; gain: number; span: number };
  /** Notes to pick from (the amethyst chimes in a different note each time); the partials' pitch is then `note * freq`. */
  notes?: number[];
}

const RECIPES: Record<OreVoice, Recipe> = {
  coal: {
    partials: [{ freq: 105, gain: 0.3, decay: 0.16, type: 'sine', drop: 0.7 }],
    tick: { type: 'lowpass', freq: 900, q: 0.7, decay: 0.2, gain: 0.5 },
  },
  iron: {
    partials: [
      { freq: 520, gain: 0.17, decay: 0.24, type: 'sine' },
      { freq: 1390, gain: 0.11, decay: 0.17, type: 'sine' },
      { freq: 2210, gain: 0.07, decay: 0.12, type: 'sine' },
      { freq: 3340, gain: 0.04, decay: 0.09, type: 'sine' },
    ],
    tick: { type: 'bandpass', freq: 3200, q: 1.4, decay: 0.05, gain: 0.4 },
  },
  gold: {
    partials: [
      { freq: 784, gain: 0.2, decay: 0.55, type: 'triangle', detune: 6 },
      { freq: 1176, gain: 0.11, decay: 0.45, type: 'sine' },
      { freq: 1570, gain: 0.07, decay: 0.34, type: 'sine' },
    ],
    tick: { type: 'bandpass', freq: 2600, q: 1.1, decay: 0.04, gain: 0.22 },
  },
  diamond: {
    partials: [
      { freq: 1760, gain: 0.15, decay: 0.8, type: 'sine', detune: 4 },
      { freq: 2637, gain: 0.1, decay: 0.65, type: 'sine' },
      { freq: 3520, gain: 0.08, decay: 0.55, type: 'sine' },
      { freq: 4699, gain: 0.05, decay: 0.42, type: 'sine' },
    ],
    sparkle: { count: 4, freq: [5200, 8200], gain: 0.05, span: 0.28 },
  },
  emerald: {
    partials: [
      { freq: 1318, gain: 0.15, decay: 0.62, type: 'sine', detune: 8 },
      { freq: 1976, gain: 0.1, decay: 0.5, type: 'sine' },
      { freq: 2637, gain: 0.06, decay: 0.4, type: 'sine' },
    ],
    tick: { type: 'highpass', freq: 5000, q: 0.7, decay: 0.07, gain: 0.2 },
  },
  lapis: {
    partials: [
      { freq: 330, gain: 0.3, decay: 0.28, type: 'sine', drop: 0.85 },
      { freq: 660, gain: 0.1, decay: 0.2, type: 'sine' },
      { freq: 990, gain: 0.07, decay: 0.5, type: 'sine' },
    ],
    tick: { type: 'lowpass', freq: 1400, q: 0.8, decay: 0.08, gain: 0.3 },
  },
  redstone: {
    partials: [{ freq: 150, gain: 0.12, decay: 0.2, type: 'sawtooth', drop: 0.8 }],
    tick: { type: 'bandpass', freq: 2200, q: 0.9, decay: 0.16, gain: 0.45 },
    sparkle: { count: 6, freq: [2400, 4200], gain: 0.07, span: 0.2 },
  },
  copper: {
    partials: [
      { freq: 620, gain: 0.15, decay: 0.3, type: 'triangle' },
      { freq: 1240, gain: 0.07, decay: 0.2, type: 'sine' },
    ],
    tick: { type: 'bandpass', freq: 2400, q: 1, decay: 0.05, gain: 0.3 },
  },
  amethyst: {
    notes: [1568, 1760, 2093, 2349, 2637],
    partials: [
      { freq: 1, gain: 0.15, decay: 0.9, type: 'sine', detune: 5 },
      { freq: 2, gain: 0.08, decay: 0.7, type: 'sine' },
      { freq: 3.01, gain: 0.04, decay: 0.5, type: 'sine' },
    ],
  },
  obsidian: {
    partials: [
      { freq: 72, gain: 0.38, decay: 0.34, type: 'sine', drop: 0.6 },
      { freq: 2900, gain: 0.05, decay: 0.1, type: 'sine' },
    ],
    tick: { type: 'lowpass', freq: 520, q: 0.8, decay: 0.32, gain: 0.6 },
  },
  crystal: {
    notes: [1245, 1397, 1661],
    partials: [
      { freq: 1, gain: 0.14, decay: 0.95, type: 'sine', detune: 12 },
      { freq: 1.5, gain: 0.09, decay: 0.8, type: 'sine', detune: -9 },
      { freq: 2.5, gain: 0.04, decay: 0.55, type: 'sine' },
    ],
    sparkle: { count: 3, freq: [4200, 6800], gain: 0.04, span: 0.3 },
  },
  mineral: {
    partials: [{ freq: 190, gain: 0.1, decay: 0.16, type: 'sawtooth', drop: 0.75 }],
    tick: { type: 'bandpass', freq: 1900, q: 0.8, decay: 0.14, gain: 0.4 },
  },
};

/** How much of the ring each action has: a blow while mining is a tap, a break is the whole sound. */
const ACTION: Record<'break' | 'place' | 'hit', { gain: number; ring: number }> = {
  break: { gain: 1, ring: 1 },
  place: { gain: 0.55, ring: 0.7 },
  hit: { gain: 0.45, ring: 0.5 },
};

/** Plays the voice of an ore into `dest` (a short, one-shot sound). */
export function playOre(ctx: AudioContext, dest: AudioNode, noise: AudioBuffer, voice: OreVoice, action: 'break' | 'place' | 'hit', volume: number): void {
  const recipe = RECIPES[voice];
  const act = ACTION[action];
  const t = ctx.currentTime;
  const pitch = 0.96 + Math.random() * 0.08;
  const note = recipe.notes ? recipe.notes[Math.floor(Math.random() * recipe.notes.length)] : 1;
  const level = volume * act.gain;

  for (const p of recipe.partials) {
    const freq = (recipe.notes ? note * p.freq : p.freq) * pitch;
    const ring = p.decay * act.ring;
    const voices = p.detune ? [0, p.detune] : [0];
    for (const cents of voices) {
      const osc = ctx.createOscillator();
      osc.type = p.type ?? 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (p.drop) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * p.drop), t + ring);
      if (cents) osc.detune.value = cents;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, (p.gain * level) / voices.length), t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
      osc.connect(g).connect(dest);
      osc.start(t);
      osc.stop(t + ring + 0.03);
    }
  }

  if (recipe.tick) {
    const k = recipe.tick;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.85 + Math.random() * 0.3;
    const f = ctx.createBiquadFilter();
    f.type = k.type;
    f.frequency.value = k.freq * pitch;
    f.Q.value = k.q;
    const g = ctx.createGain();
    const ring = k.decay * act.ring;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, k.gain * level), t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 0.5, ring + 0.05);
  }

  if (recipe.sparkle && action === 'break') {
    const s = recipe.sparkle;
    for (let i = 0; i < s.count; i++) {
      const at = t + 0.02 + Math.random() * s.span;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = s.freq[0] + Math.random() * (s.freq[1] - s.freq[0]);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, s.gain * level), at + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05 + Math.random() * 0.05);
      osc.connect(g).connect(dest);
      osc.start(at);
      osc.stop(at + 0.12);
    }
  }
}
