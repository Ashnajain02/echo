import { renderClickWaveform } from './clickWaveform';

const STORAGE_KEY = 'echo:click-sounds';

const VOLUME = 0.03;

const readEnabled = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
};

let isEnabled = readEnabled();

export const areClickSoundsEnabled = () => isEnabled;

/** Kept on this device, like the colors. */
export function setClickSoundsEnabled(enabled: boolean) {
  isEnabled = enabled;
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    /* localStorage unavailable (private mode, etc.): lasts until the page closes */
  }
}

function renderClick(context: AudioContext): AudioBuffer {
  const waveform = renderClickWaveform(context.sampleRate);
  const buffer = context.createBuffer(1, waveform.length, context.sampleRate);
  buffer.getChannelData(0).set(waveform);
  return buffer;
}

let player: { context: AudioContext; click: AudioBuffer } | null = null;

/** Call this from a click: browsers only allow sound after one. */
export function playClickSound() {
  if (!isEnabled || typeof AudioContext === 'undefined') return;
  try {
    if (!player) {
      const context = new AudioContext();
      player = { context, click: renderClick(context) };
    }
    const { context, click } = player;
    // Phones pause it when the app goes to the background.
    if (context.state !== 'running') context.resume().catch(() => {});

    const source = context.createBufferSource();
    source.buffer = click;
    const volume = context.createGain();
    volume.gain.value = VOLUME;
    source.connect(volume).connect(context.destination);
    source.start();
  } catch {
    /* A missing sound must never get in the way of the click itself. */
  }
}
