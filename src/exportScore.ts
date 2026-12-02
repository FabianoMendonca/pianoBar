import { songTimeline, noteEnd, type Song } from './practice';

const divisions = 10080;
const toTick = (time: number) => Math.round(time * divisions / 2);
const pitches = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const escape = (text: string) => text.replace(/[&<>"']/g, (letter) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[letter] ?? letter);

export function scoreFilename(title: string) {
  return (title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').slice(0, 100) || 'Partitura') + '.musicxml';
}

type Segment = { midi: number; start: number; end: number; tiedFrom: boolean; tiedTo: boolean };

export function exportMusicXml(song: Song) {
  const timeline = songTimeline(song);
  const starts = [...timeline.measureStarts, timeline.duration].reduce<number[]>((ticks, time) => {
    ticks.push(Math.max(toTick(time), (ticks[ticks.length - 1] ?? -1) + 1));
    return ticks;
  }, []);
  const measures = timeline.measureStarts.map(() => new Map<number, Segment[]>());
  const laneEnds: { staff: number; end: number }[] = [];
  let measureIndex = 0;

  for (const note of [...song.notes].sort((a, b) => a.start - b.start || a.midi - b.midi)) {
    const start = Math.min(toTick(note.start), starts[starts.length - 1] - 1);
    const end = Math.min(starts[starts.length - 1], Math.max(start + 1, toTick(noteEnd(note))));
    const staff = note.midi < 60 ? 2 : 1;
    let lane = laneEnds.findIndex((entry) => entry.staff === staff && entry.end <= start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = { staff, end };
    while (measureIndex + 1 < measures.length && starts[measureIndex + 1] <= start) measureIndex++;
    for (let bar = measureIndex; bar < measures.length && starts[bar] < end; bar++) {
      const segment = {
        midi: note.midi, start: Math.max(start, starts[bar]), end: Math.min(end, starts[bar + 1]),
        tiedFrom: start < starts[bar], tiedTo: end > starts[bar + 1],
      };
      const segments = measures[bar].get(lane) ?? [];
      segments.push(segment);
      measures[bar].set(lane, segments);
    }
  }

  const score = measures.map((voices, index) => {
    const length = starts[index + 1] - starts[index];
    const denominator = [4, 8, 16, 32, 64].find((value) => Number.isInteger(length * value / (4 * divisions)));
    const meter = denominator
      ? `<beats>${length * denominator / (4 * divisions)}</beats><beat-type>${denominator}</beat-type>`
      : '<senza-misura/>';
    const setup = index === 0
      ? `<divisions>${divisions}</divisions><time>${meter}</time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>`
      : `<time>${meter}</time>`;
    const content = [...voices.entries()].map(([lane, segments], voiceIndex) => {
      let cursor = starts[index];
      const output = voiceIndex ? [`<backup><duration>${length}</duration></backup>`] : [];
      for (const segment of segments) {
        if (segment.start > cursor) output.push(`<forward><duration>${segment.start - cursor}</duration></forward>`);
        const name = pitches[segment.midi % 12];
        const ties = [segment.tiedFrom && 'stop', segment.tiedTo && 'start'].filter(Boolean);
        output.push(`<note><pitch><step>${name[0]}</step>${name.length > 1 ? '<alter>1</alter>' : ''}<octave>${Math.floor(segment.midi / 12) - 1}</octave></pitch><duration>${segment.end - segment.start}</duration>${ties.map((type) => `<tie type="${type}"/>`).join('')}<voice>${lane + 1}</voice><staff>${laneEnds[lane].staff}</staff>${ties.length ? `<notations>${ties.map((type) => `<tied type="${type}"/>`).join('')}</notations>` : ''}</note>`);
        cursor = segment.end;
      }
      if (cursor < starts[index + 1]) output.push(`<forward><duration>${starts[index + 1] - cursor}</duration></forward>`);
      return output.join('');
    }).join('');
    const tempo = index === 0 ? `<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${song.bpm}</per-minute></metronome></direction-type><sound tempo="${song.bpm}"/></direction>` : '';
    return `<measure number="${index + 1}"${denominator ? '' : ' implicit="yes"'}><attributes>${setup}</attributes>${tempo}${content || `<note><rest measure="yes"/><duration>${length}</duration><voice>1</voice><staff>1</staff></note>`}</measure>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
<work><work-title>${escape(song.title)}</work-title></work>
${song.artist ? `<identification><creator type="composer">${escape(song.artist)}</creator></identification>` : ''}
<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
<part id="P1">
${score}
</part></score-partwise>`;
}
