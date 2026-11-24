type Note = {
  midi: number;
  start: number;
  duration: number;
};

// One unit is an eighth note. The opening has eight units per measure.
export const unitsPerMeasure = 8;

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

export const measureCount = treble.length;
export const totalUnits = measureCount * unitsPerMeasure;

export const notes: Note[] = treble.flatMap((measure, index) => {
  const offset = index * unitsPerMeasure;
  return [
    ...measure.map((midi, pulse) => ({ midi, start: offset + pulse, duration: 1 })),
    ...bass[index].map(([midi, pulse, duration]) => ({ midi, start: offset + pulse, duration })),
  ];
});

export function getStep(pulse: number) {
  const active = notes.filter(({ start, duration }) => start <= pulse && pulse < start + duration);
  const previous = notes.filter(({ start, duration }) => start < pulse && pulse <= start + duration);
  const unique = (items: Note[]) => [...new Set(items.map(({ midi }) => midi))].sort((a, b) => a - b);
  const play = unique(active.filter(({ start }) => start === pulse));
  const hold = unique(active.filter(({ start }) => start < pulse)).filter((midi) => !play.includes(midi));
  const release = unique(previous).filter((midi) => !play.includes(midi) && !hold.includes(midi));
  return { play, hold, release };
}

const noteNames = ['Dó', 'Dó♯', 'Ré', 'Ré♯', 'Mi', 'Fá', 'Fá♯', 'Sol', 'Sol♯', 'Lá', 'Lá♯', 'Si'];

export function noteName(midi: number) {
  return noteNames[midi % 12] + (Math.floor(midi / 12) - 1);
}
