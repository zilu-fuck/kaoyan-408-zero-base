type Sound = 'hit' | 'miss' | 'clear';

const notes: Record<Sound, readonly number[]> = {
  hit: [440], miss: [280, 220], clear: [392, 494, 587],
};
let audio: AudioContext | undefined;

function getAudio() {
  const Audio = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Audio) return undefined;
  if (!audio || audio.state === 'closed') audio = new Audio();
  return audio;
}

export async function playArcadeSound(enabled: boolean, kind: Sound) {
  if (!enabled) return;
  try {
    const context = getAudio();
    if (!context) return;
    if (context.state !== 'running') await context.resume();
    if (context.state !== 'running') return;
    const start = context.currentTime + 0.012;
    notes[kind].forEach((frequency, index) => {
      const at = start + index * 0.055;
      const tone = context.createOscillator();
      const envelope = context.createGain();
      tone.type = 'sine';
      tone.frequency.value = frequency;
      envelope.gain.setValueAtTime(0.0001, at);
      envelope.gain.exponentialRampToValueAtTime(0.047, at + 0.014);
      envelope.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
      tone.connect(envelope).connect(context.destination);
      tone.onended = () => { tone.disconnect(); envelope.disconnect(); };
      tone.start(at);
      tone.stop(at + 0.14);
    });
  } catch {
    // The board still plays when the browser cannot open an audio device.
  }
}
