import { Midi } from '@tonejs/midi';
import { strFromU8, unzipSync } from 'fflate';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { normalizeTime, noteEnd, type Note, type Song } from './practice';

export const maxImportBytes = 8 * 1024 * 1024;
const maxXmlBytes = 24 * 1024 * 1024;
const maxNotes = 20_000;
const maxMeasures = 5_000;
const maxDuration = 100_000;

type Format = NonNullable<Song['imported']>['format'];
type ImportOption = { label: string; convert: () => Omit<Song, 'id'> };
export type SongImport = { title: string; options: ImportOption[] };

type Element = { name: string; attrs: Record<string, string>; children: Element[]; text: string };
type OrderedXml = { ':@'?: Record<string, string>; '#text'?: string } & Record<string, unknown>;

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  preserveOrder: true,
  parseTagValue: false,
  processEntities: false,
  removeNSPrefix: true,
});

const child = (parent: Element, name: string) => parent.children.find((item) => item.name === name);
const children = (parent: Element, name: string) => parent.children.filter((item) => item.name === name);
const value = (parent: Element, name: string) => child(parent, name)?.text ?? '';

function readElement(ordered: OrderedXml, depth = 0): Element | undefined {
  if (depth > 100) throw new Error('O XML tem elementos aninhados demais.');
  const name = Object.keys(ordered).find((key) => !key.startsWith('#') && !key.startsWith('?') && key !== ':@');
  if (!name) return undefined;
  const entries = ordered[name] as OrderedXml[];
  const text = entries.map((entry) => entry['#text'] ?? '').join('').trim();
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return {
    name,
    attrs: ordered[':@'] ?? {},
    text: text.replace(/&(amp|lt|gt|quot|apos);/g, (_, entity: string) => entities[entity]),
    children: entries.flatMap((entry) => {
      const element = readElement(entry, depth + 1);
      return element ? [element] : [];
    }),
  };
}

function parseXml(bytes: Uint8Array) {
  if (bytes.length > maxXmlBytes) throw new Error('O MusicXML descompactado é grande demais.');
  const xml = strFromU8(bytes).replace(/^\uFEFF/, '');
  if (XMLValidator.validate(xml) !== true) throw new Error('O arquivo contém XML inválido.');
  const root = (xmlParser.parse(xml) as OrderedXml[]).map((entry) => readElement(entry)).find(Boolean);
  if (!root) throw new Error('O arquivo XML está vazio.');
  return root;
}

function readMxl(bytes: Uint8Array) {
  const manifestName = 'META-INF/container.xml';
  const manifest = unzipSync(bytes, {
    filter: (entry) => entry.name === manifestName && entry.originalSize <= 64 * 1024,
  })[manifestName];
  if (!manifest) throw new Error('O arquivo MXL não contém um manifesto MusicXML válido.');
  const container = parseXml(manifest);
  const rootfiles = child(container, 'rootfiles');
  const paths = rootfiles ? children(rootfiles, 'rootfile') : [];
  const path = (paths.find(({ attrs }) => attrs['media-type'] === 'application/vnd.recordare.musicxml+xml')
    ?? paths[0])?.attrs['full-path'];
  if (container.name !== 'container' || !path) throw new Error('O manifesto MXL não aponta para uma partitura.');
  const score = unzipSync(bytes, {
    filter: (entry) => entry.name === path && entry.originalSize <= maxXmlBytes,
  })[path];
  if (!score) throw new Error('A partitura está ausente do MXL ou excede o tamanho aceito.');
  return parseXml(score);
}

function buildSong(
  title: string, artist: string, format: Format, notes: Note[], measureStarts: number[],
  duration: number, tempo: number, warnings: Set<string>,
): Omit<Song, 'id'> {
  if (!notes.length) throw new Error('Não encontrei notas tocáveis nessa parte.');
  if (notes.length > maxNotes || measureStarts.length > maxMeasures || duration > maxDuration) {
    throw new Error('A música é longa demais para esta versão. Importe um trecho menor.');
  }
  if (notes.some((note) => !Number.isInteger(note.midi) || note.midi < 21 || note.midi > 108)) {
    throw new Error('Esta parte contém notas fora do piano de 88 teclas ou microtons.');
  }
  if (!Number.isFinite(duration) || duration <= 0 || notes.some((note) =>
    !Number.isFinite(note.start) || !Number.isFinite(note.duration) || note.start < 0
    || note.duration <= 0 || noteEnd(note) > duration)) {
    throw new Error('A parte contém posições ou durações inválidas.');
  }
  const bpm = Math.round(Math.max(30, Math.min(160, tempo)));
  if (tempo < 30 || tempo > 160) warnings.add('O andamento inicial foi ajustado à faixa de 30 a 160 BPM do app.');
  notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
  return { title, artist, bpm, measureCount: measureStarts.length, notes,
    imported: { format, duration, measureStarts, warnings: [...warnings] } };
}

const pitches: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const tempoUnits: Record<string, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 };

function xmlTempo(direction: Element) {
  const bpm = Number(child(direction, 'sound')?.attrs.tempo);
  if (bpm > 0 && Number.isFinite(bpm)) return bpm;
  const type = child(direction, 'direction-type');
  const metronome = type && child(type, 'metronome');
  if (!metronome) return undefined;
  const perMinute = Number(value(metronome, 'per-minute'));
  const unit = tempoUnits[value(metronome, 'beat-unit')];
  const dots = children(metronome, 'beat-unit-dot').length;
  return unit && perMinute > 0 && Number.isFinite(perMinute) ? perMinute * unit * (2 - 2 ** -dots) : undefined;
}

function convertXml(title: string, artist: string, measures: Element[]) {
  if (measures.length > maxMeasures) throw new Error('A partitura tem compassos demais.');
  const notes: Note[] = [];
  const measureStarts: number[] = [];
  const ties = new Map<string, Note>();
  const warnings = new Set<string>();
  let measureStart = 0;
  let divisions = 1;
  let meter = 8;
  let transpose = 0;
  let tempo: number | undefined;

  for (const [index, measure] of measures.entries()) {
    let cursor = 0;
    let lastOnset = 0;
    let measureEnd = 0;
    measureStarts.push(measureStart);
    for (const entry of measure.children) {
      if (entry.name === 'attributes') {
        const nextDivisions = value(entry, 'divisions');
        if (nextDivisions) {
          divisions = Number(nextDivisions);
          if (!Number.isFinite(divisions) || divisions <= 0) throw new Error('Divisões MusicXML inválidas.');
        }
        const time = child(entry, 'time');
        if (time && child(time, 'beats')) {
          const beats = children(time, 'beats');
          const beatTypes = children(time, 'beat-type');
          meter = beats.reduce((sum, beat, i) =>
            sum + beat.text.split('+').reduce((total, part) => total + Number(part), 0)
            * 8 / Number(beatTypes[i]?.text), 0);
          if (!Number.isFinite(meter) || meter <= 0) throw new Error('Fórmula de compasso inválida.');
        }
        const transposition = child(entry, 'transpose');
        if (transposition) {
          transpose = Number(value(transposition, 'chromatic')) + 12 * Number(value(transposition, 'octave-change'));
        }
      }
      if (entry.name === 'direction' || entry.name === 'sound') {
        const marking = entry.name === 'sound' ? Number(entry.attrs.tempo) : xmlTempo(entry);
        if (marking && Number.isFinite(marking) && marking > 0) {
          if (tempo === undefined) tempo = marking;
          else if (marking !== tempo) warnings.add('A prática usa um BPM fixo. Mudanças de andamento do arquivo ficaram de fora.');
        }
        if (entry.children.some((type) => child(type, 'octave-shift'))) {
          warnings.add('Confira as oitavas nos trechos com indicação de 8va ou 8vb.');
        }
      }
      if (entry.name === 'barline' && (child(entry, 'repeat') || child(entry, 'ending'))) {
        warnings.add('Os compassos foram importados na ordem escrita, sem repetir trechos automaticamente.');
      }
      if (!['note', 'backup', 'forward'].includes(entry.name)) continue;
      if (entry.name === 'note' && child(entry, 'grace')) {
        warnings.add('Notas de ornamento sem duração escrita ficaram de fora.');
        continue;
      }
      const duration = Number(value(entry, 'duration')) * 2 / divisions;
      if (!Number.isFinite(duration) || duration <= 0) throw new Error(`Duração inválida no compasso ${index + 1}.`);
      if (entry.name === 'backup') {
        cursor -= duration;
        if (cursor < -1e-7) throw new Error(`A ordem das vozes está inconsistente no compasso ${index + 1}.`);
        cursor = Math.max(0, cursor);
        continue;
      }
      if (entry.name === 'forward') {
        cursor += duration;
        measureEnd = Math.max(measureEnd, cursor);
        continue;
      }
      const chord = Boolean(child(entry, 'chord'));
      const onset = chord ? lastOnset : cursor;
      if (!chord) {
        lastOnset = onset;
        cursor += duration;
      }
      measureEnd = Math.max(measureEnd, onset + duration);
      if (child(entry, 'rest')) continue;
      const pitch = child(entry, 'pitch');
      if (!pitch) throw new Error('A parte contém notas sem altura de piano.');
      const octave = value(pitch, 'octave');
      const midi = octave
        ? 12 * (Number(octave) + 1) + pitches[value(pitch, 'step')] + Number(value(pitch, 'alter')) + transpose
        : NaN;
      const start = normalizeTime(measureStart + onset);
      const end = normalizeTime(measureStart + onset + duration);
      const key = `${value(entry, 'voice')}:${value(entry, 'staff')}:${midi}`;
      const notations = child(entry, 'notations');
      const tieTypes = [...children(entry, 'tie'), ...(notations ? children(notations, 'tied') : [])]
        .map(({ attrs }) => attrs.type);
      const continuing = tieTypes.includes('stop') || tieTypes.includes('continue');
      const previous = continuing ? ties.get(key) : undefined;
      const connected = previous && noteEnd(previous) === start;
      const note = connected ? previous : { midi, start, duration: normalizeTime(end - start) };
      if (connected) note.duration = normalizeTime(end - note.start);
      else notes.push(note);
      if (tieTypes.includes('start') || tieTypes.includes('continue')) ties.set(key, note);
      else ties.delete(key);
      if (notes.length > maxNotes) throw new Error('A partitura tem notas demais. Importe um trecho menor.');
    }
    const partial = measure.attrs.implicit === 'yes' || (index === 0 && measure.attrs.number === '0');
    measureStart = normalizeTime(measureStart + (partial && measureEnd > 0 ? measureEnd : Math.max(meter, measureEnd)));
  }
  return buildSong(title, artist, 'MusicXML', notes, measureStarts, measureStart, tempo ?? 90, warnings);
}

function musicXmlImport(root: Element, fallbackTitle: string): SongImport {
  const timewise = root.name === 'score-timewise';
  if (!timewise && root.name !== 'score-partwise') throw new Error('O XML não é uma partitura MusicXML.');
  const work = child(root, 'work');
  const title = (work && value(work, 'work-title')) || value(root, 'movement-title') || fallbackTitle;
  const identification = child(root, 'identification');
  const artist = identification
    ? children(identification, 'creator').find(({ attrs }) => attrs.type === 'composer')?.text ?? ''
    : '';
  const list = child(root, 'part-list');
  const parts = list ? children(list, 'score-part') : [];
  const actualParts = children(root, 'part');
  const entries = parts.length ? parts : actualParts;
  const options = entries.flatMap((part, i) => {
    const id = part.attrs.id;
    const name = value(part, 'part-name') || `Parte ${i + 1}`;
    const measures = timewise
      ? children(root, 'measure').map((measure) => ({
        ...measure, children: children(measure, 'part').find((entry) => entry.attrs.id === id)?.children ?? [],
      }))
      : children(actualParts.find((entry) => entry.attrs.id === id) ?? part, 'measure');
    if (!measures.length) return [];
    return [{ label: name, convert: () => convertXml(title, artist, measures) }];
  }).sort((a, b) => Number(/piano/i.test(b.label)) - Number(/piano/i.test(a.label)));
  if (!options.length) throw new Error('Não encontrei partes tocáveis na partitura.');
  return { title, options };
}

function midiImport(bytes: Uint8Array, fallbackTitle: string): SongImport {
  if (strFromU8(bytes.subarray(0, 4)) !== 'MThd' || bytes.length < 14) throw new Error('O arquivo não é um MIDI válido.');
  if (bytes[12] & 0x80) throw new Error('Este MIDI usa tempo SMPTE, que ainda não é suportado.');
  let midi: Midi;
  try { midi = new Midi(bytes); } catch { throw new Error('Não consegui ler os eventos do arquivo MIDI.'); }
  const { header } = midi;
  if (!Number.isFinite(header.ppq) || header.ppq <= 0) throw new Error('O MIDI tem uma resolução de tempo inválida.');
  const title = midi.name.trim() || fallbackTitle;
  const tracks = midi.tracks.filter((track) => track.notes.length && !track.instrument.percussion);
  if (!tracks.length) throw new Error('Não encontrei trilhas melódicas no MIDI.');

  function convert(selected: typeof tracks) {
    const warnings = new Set<string>();
    const units = (ticks: number) => normalizeTime(ticks * 2 / header.ppq);
    const notes = selected.flatMap((track) => track.notes.flatMap((note) => {
      const start = units(note.ticks);
      const duration = normalizeTime(units(note.ticks + note.durationTicks) - start);
      return duration > 0 ? [{ midi: note.midi, start, duration }] : [];
    }));
    if (notes.length < selected.reduce((sum, track) => sum + track.notes.length, 0)) {
      warnings.add('Eventos MIDI sem duração ficaram de fora.');
    }
    const firstTempo = header.tempos[0];
    const bpm = firstTempo?.ticks === 0 && firstTempo.bpm > 0 && Number.isFinite(firstTempo.bpm) ? firstTempo.bpm : 120;
    if (header.tempos.some((marking) => marking.bpm !== bpm)) {
      warnings.add('A prática usa um BPM fixo. Mudanças de andamento do arquivo ficaram de fora.');
    }
    if (selected.some((track) => track.controlChanges[64]?.length)) {
      warnings.add('O pedal de sustentação do MIDI ficou de fora.');
    }
    if (selected.some((track) => track.pitchBends.length)) warnings.add('As variações de altura do MIDI ficaram de fora.');
    const end = notes.reduce((last, note) => Math.max(last, noteEnd(note)), 0);
    if (end > maxDuration) throw new Error('O MIDI dura tempo demais. Importe um trecho menor.');
    const signatures = header.timeSignatures.filter(({ ticks, timeSignature: [n, d] }) => ticks >= 0 && n > 0 && d > 0);
    const measures: number[] = [];
    let current = 0;
    let signature = 0;
    let meter = 8;
    while (current < end) {
      if (measures.length >= maxMeasures) throw new Error('O MIDI tem compassos demais.');
      measures.push(current);
      while (signature < signatures.length && units(signatures[signature].ticks) <= current) {
        const [n, d] = signatures[signature].timeSignature;
        meter = n * 8 / d;
        signature++;
      }
      const nextSignature = signature < signatures.length ? units(signatures[signature].ticks) : Infinity;
      current = Math.min(normalizeTime(current + meter), nextSignature);
    }
    return buildSong(title, '', 'MIDI', notes, measures, end, bpm, warnings);
  }

  const piano = tracks.filter((track) => track.instrument.family === 'piano');
  const format2 = bytes[8] === 0 && bytes[9] === 2;
  const options: ImportOption[] = [];
  if (!format2 && tracks.length > 1) {
    if (piano.length > 1 && piano.length < tracks.length) {
      options.push({ label: 'Trilhas de piano juntas', convert: () => convert(piano) });
    }
    options.push({ label: piano.length === tracks.length ? 'Trilhas de piano juntas' : 'Todas as trilhas melódicas',
      convert: () => convert(tracks) });
  }
  options.push(...tracks.map((track, index) => ({
    label: track.name.trim() ? `${track.name.trim()} · trilha ${index + 1}` : `Trilha ${index + 1} · ${track.instrument.name}`,
    convert: () => convert([track]),
  })));
  return { title, options };
}

export function readSongFile(filename: string, bytes: Uint8Array): SongImport {
  if (bytes.length === 0) throw new Error('O arquivo está vazio.');
  if (bytes.length > maxImportBytes) throw new Error('Escolha um arquivo de até 8 MB.');
  const extension = filename.split('.').pop()?.toLowerCase();
  const title = filename.replace(/\.[^.]+$/, '').trim() || 'Música importada';
  if (extension === 'musicxml') return musicXmlImport(parseXml(bytes), title);
  if (extension === 'mxl') return musicXmlImport(readMxl(bytes), title);
  if (extension === 'mid' || extension === 'midi') return midiImport(bytes, title);
  throw new Error('Escolha um arquivo .musicxml, .mxl, .mid ou .midi.');
}
