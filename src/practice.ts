export type Note = {
  midi: number;
  start: number;
  duration: number;
};

// The built-in scores use 4/4. One timeline unit is one eighth note.
export const unitsPerMeasure = 8;

export type Song = {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  measureCount: number;
  notes: readonly Note[];
  imported?: {
    format: 'MusicXML' | 'MIDI';
    measureStarts: number[];
    duration: number;
    warnings: string[];
    fingerprint?: string;
  };
};

const treble = [
  [61, 64, 69, 64, 73, 64, 69, 64],
  [61, 64, 68, 64, 73, 64, 68, 64],
  [61, 64, 69, 64, 71, 64, 69, 64],
];

const bass = [
  [[45, 0, 8], [52, 1, 1], [57, 2, 6]],
  [[49, 0, 8], [56, 1, 1], [61, 2, 6]],
  [[45, 0, 8], ...[52, 57, 52, 57, 52, 57, 52].map((midi, i) => [midi, i + 1, 1])],
];

const intro = treble.flatMap((measure, index) => {
  const offset = index * unitsPerMeasure;
  return [
    ...measure.map((midi, pulse) => ({ midi, start: offset + pulse, duration: 1 })),
    ...bass[index].map(([midi, pulse, duration]) => ({ midi, start: offset + pulse, duration })),
  ];
});

function melody(phrases: readonly (readonly [midi: number, duration: number])[]) {
  let start = 0;
  return phrases.map(([midi, duration]) => {
    const note = { midi, start, duration };
    start += duration;
    return note;
  });
}

export const library: readonly Song[] = [
  {
    id: 'my-immortal',
    title: 'My Immortal',
    artist: 'Evanescence',
    bpm: 70,
    measureCount: 3,
    notes: intro,
  },
  {
    id: 'brilha-brilha',
    title: 'Brilha, Brilha, Estrelinha',
    artist: 'Tradicional',
    bpm: 90,
    measureCount: 4,
    notes: melody([
      [60, 2], [60, 2], [67, 2], [67, 2],
      [69, 2], [69, 2], [67, 4],
      [65, 2], [65, 2], [64, 2], [64, 2],
      [62, 2], [62, 2], [60, 4],
    ]),
  },
  {
    id: 'ode-a-alegria',
    title: 'Ode à Alegria',
    artist: 'Ludwig van Beethoven',
    bpm: 100,
    measureCount: 4,
    notes: melody([
      [64, 2], [64, 2], [65, 2], [67, 2],
      [67, 2], [65, 2], [64, 2], [62, 2],
      [60, 2], [60, 2], [62, 2], [64, 2],
      [64, 3], [62, 1], [62, 4],
    ]),
  },
];

export function normalizeTime(time: number) {
  return Math.round(time * 1e8) / 1e8;
}

export function noteEnd(note: Note) {
  return normalizeTime(note.start + note.duration);
}

export function songTimeline(song: Song) {
  const duration = song.imported?.duration ?? song.measureCount * unitsPerMeasure;
  const measureStarts = song.imported?.measureStarts
    ?? Array.from({ length: song.measureCount }, (_, index) => index * unitsPerMeasure);
  const positions = song.imported
    ? [...new Set([0, ...song.notes.flatMap((note) => [note.start, noteEnd(note)])])]
      .filter((position) => position < duration).sort((a, b) => a - b)
    : Array.from({ length: duration }, (_, index) => index);
  return { duration, measureStarts, positions };
}

export function timelineIndex(positions: readonly number[], position: number) {
  let low = 0;
  let high = positions.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (positions[middle] <= position) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low - 1);
}

export function getStep(notes: readonly Note[], pulse: number) {
  const active = notes.filter((note) => note.start <= pulse && pulse < noteEnd(note));
  const ending = notes.filter((note) => noteEnd(note) === pulse);
  const unique = (items: Note[]) => [...new Set(items.map(({ midi }) => midi))].sort((a, b) => a - b);
  const play = unique(active.filter(({ start }) => start === pulse));
  const hold = unique(active.filter(({ start }) => start < pulse)).filter((midi) => !play.includes(midi));
  const release = unique(ending).filter((midi) => !play.includes(midi) && !hold.includes(midi));
  return { play, hold, release };
}

const noteNames = ['Dó', 'Dó♯', 'Ré', 'Ré♯', 'Mi', 'Fá', 'Fá♯', 'Sol', 'Sol♯', 'Lá', 'Lá♯', 'Si'];

export function noteName(midi: number) {
  return noteNames[midi % 12] + (Math.floor(midi / 12) - 1);
}
