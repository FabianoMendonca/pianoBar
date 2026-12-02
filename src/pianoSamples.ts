export const firstPianoKey = 45;

// Each sample has its own pitch so note length is independent of transposition.
export const pianoSamples: readonly number[] = [
  require('../assets/piano/45.wav'),
  require('../assets/piano/46.wav'),
  require('../assets/piano/47.wav'),
  require('../assets/piano/48.wav'),
  require('../assets/piano/49.wav'),
  require('../assets/piano/50.wav'),
  require('../assets/piano/51.wav'),
  require('../assets/piano/52.wav'),
  require('../assets/piano/53.wav'),
  require('../assets/piano/54.wav'),
  require('../assets/piano/55.wav'),
  require('../assets/piano/56.wav'),
  require('../assets/piano/57.wav'),
  require('../assets/piano/58.wav'),
  require('../assets/piano/59.wav'),
  require('../assets/piano/60.wav'),
  require('../assets/piano/61.wav'),
  require('../assets/piano/62.wav'),
  require('../assets/piano/63.wav'),
  require('../assets/piano/64.wav'),
  require('../assets/piano/65.wav'),
  require('../assets/piano/66.wav'),
  require('../assets/piano/67.wav'),
  require('../assets/piano/68.wav'),
  require('../assets/piano/69.wav'),
  require('../assets/piano/70.wav'),
  require('../assets/piano/71.wav'),
  require('../assets/piano/72.wav'),
  require('../assets/piano/73.wav'),
  require('../assets/piano/74.wav'),
];

const extendedSamples = [
  { midi: 24, asset: require('../assets/piano/24.wav') as number },
  { midi: 36, asset: require('../assets/piano/36.wav') as number },
  { midi: 84, asset: require('../assets/piano/84.wav') as number },
  { midi: 96, asset: require('../assets/piano/96.wav') as number },
  { midi: 108, asset: require('../assets/piano/108.wav') as number },
];

export function pianoSample(midi: number) {
  const direct = pianoSamples[midi - firstPianoKey];
  if (direct !== undefined) return { asset: direct, rate: 1 };
  const nearest = extendedSamples.reduce((best, sample) =>
    Math.abs(sample.midi - midi) < Math.abs(best.midi - midi) ? sample : best,
  { midi: midi < firstPianoKey ? firstPianoKey : firstPianoKey + pianoSamples.length - 1,
    asset: midi < firstPianoKey ? pianoSamples[0] : pianoSamples[pianoSamples.length - 1] });
  return { asset: nearest.asset, rate: 2 ** ((midi - nearest.midi) / 12) };
}

export type VoiceChannel = 'score' | 'tap';
export type PianoAudio = {
  unlock(): void;
  prepare(notes: Iterable<number>): void;
  play(midi: number, channel: VoiceChannel): void;
  stop(midi: number, channel: VoiceChannel): void;
  stopAll(channel: VoiceChannel): void;
  dispose(): void;
};
