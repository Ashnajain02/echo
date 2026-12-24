/**
 * An old computer mouse, built from noise so there's no audio file to load. Its
 * switch snaps twice on the way down and twice on the way back up: each time a
 * bright snap of metal, then a hollower one from the plastic shell.
 */

const DURATION_SECONDS = 0.13;
const ATTACK_SECONDS = 0.0003;
const BAND_SHARPNESS = 2;

interface Band {
  hz: number;
  level: number;
}

const METAL: Band[] = [
  { hz: 900, level: 0.28 },
  { hz: 1800, level: 0.25 },
  { hz: 3200, level: 0.75 },
  { hz: 5000, level: 0.9 },
  { hz: 8000, level: 0.9 },
  { hz: 12000, level: 0.85 },
];

const SHELL: Band[] = [
  { hz: 750, level: 1 },
  { hz: 1700, level: 0.5 },
  { hz: 3000, level: 0.6 },
  { hz: 5000, level: 0.35 },
  { hz: 9000, level: 0.2 },
];

const SNAPS = [
  { startsAt: 0, bands: METAL, level: 1, fadeSeconds: 0.004 },
  { startsAt: 0.0225, bands: SHELL, level: 0.84, fadeSeconds: 0.003 },
  { startsAt: 0.0855, bands: METAL, level: 0.55, fadeSeconds: 0.003 },
  { startsAt: 0.099, bands: SHELL, level: 0.7, fadeSeconds: 0.0025 },
];

/** Noise that is the same every time, so the click never changes between visits. */
function createNoise() {
  const MODULUS = 2147483647;
  let state = 7;
  return () => {
    state = (state * 16807) % MODULUS;
    return (2 * state) / MODULUS - 1;
  };
}

/** Noise around one pitch, at an average loudness of 1 (a standard band-pass filter). */
function renderBand(hz: number, length: number, sampleRate: number, noise: () => number): Float32Array {
  const angle = (2 * Math.PI * hz) / sampleRate;
  const width = Math.sin(angle) / (2 * BAND_SHARPNESS);
  const samples = new Float32Array(length);
  let [input1, input2, output1, output2, energy] = [0, 0, 0, 0, 0];
  for (let i = 0; i < length; i++) {
    const input = noise();
    const output = (width * (input - input2) + 2 * Math.cos(angle) * output1 - (1 - width) * output2) / (1 + width);
    [input2, input1, output2, output1] = [input1, input, output1, output];
    samples[i] = output;
    energy += output * output;
  }
  const loudness = Math.sqrt(energy / length);
  return samples.map((sample) => sample / loudness);
}

const peakOf = (samples: Float32Array) => samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);

/** The whole click, peaking at about 1. */
export function renderClickWaveform(sampleRate: number): Float32Array {
  const click = new Float32Array(Math.ceil(sampleRate * DURATION_SECONDS));
  const noise = createNoise();
  for (const { startsAt, bands, level, fadeSeconds } of SNAPS) {
    const start = Math.round(startsAt * sampleRate);
    const snap = new Float32Array(click.length - start);
    for (const band of bands) {
      const samples = renderBand(band.hz, snap.length, sampleRate, noise);
      for (let i = 0; i < snap.length; i++) snap[i] += band.level * samples[i];
    }
    for (let i = 0; i < snap.length; i++) {
      const time = i / sampleRate;
      snap[i] *= Math.min(1, time / ATTACK_SECONDS) * Math.exp(-time / fadeSeconds);
    }
    const peak = peakOf(snap);
    for (let i = 0; i < snap.length; i++) click[start + i] += (level * snap[i]) / peak;
  }
  return click;
}
