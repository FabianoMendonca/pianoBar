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

export type VoiceChannel = 'score' | 'tap';
export type PianoAudio = {
  unlock(): void;
  prepare(notes: Iterable<number>): void;
  play(midi: number, channel: VoiceChannel): void;
  stop(midi: number, channel: VoiceChannel): void;
  stopAll(channel: VoiceChannel): void;
  dispose(): void;
};
