import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { normalizeTime, noteEnd, songTimeline, type Note, type Song } from './practice';
import { shareScore } from './shareScore';
import { MeasureStaff } from './MeasureStaff';

const pitches = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const pitchClasses: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
type Fields = { pitch: string; start: string; duration: string };
const defaults: Fields = { pitch: 'C4', start: '1', duration: '1' };

function pitchName(midi: number) {
  return pitches[midi % 12] + (Math.floor(midi / 12) - 1);
}

function parseNumber(text: string) {
  const input = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(input)) return NaN;
  return Number(input);
}

function readNote(fields: Fields, barStart: number, barEnd: number, scoreEnd: number): Note {
  const match = /^([A-G])([#♯b♭]?)([0-8])$/i.exec(fields.pitch.trim());
  if (!match) throw new Error('Informe a nota e a oitava, como C4, F#3 ou Bb4.');
  const [, letter, accidental, octave] = match;
  const shift = accidental ? /[#♯]/.test(accidental) ? 1 : -1 : 0;
  const midi = 12 * (Number(octave) + 1) + pitchClasses[letter.toUpperCase()] + shift;
  if (midi < 21 || midi > 108) throw new Error('Escolha uma nota entre A0 e C8.');
  const start = normalizeTime(barStart + (parseNumber(fields.start) - 1) * 2);
  const duration = normalizeTime(parseNumber(fields.duration) * 2);
  if (!Number.isFinite(start) || start < barStart || start >= barEnd) {
    throw new Error('O início deve ficar dentro deste compasso.');
  }
  if (!Number.isFinite(duration) || duration <= 0 || noteEnd({ midi, start, duration }) > scoreEnd) {
    throw new Error('Informe uma duração positiva que termine até o fim da partitura.');
  }
  return { midi, start, duration };
}

function Button({ label, onPress, disabled, primary, selected }: {
  label: string; onPress: () => void; disabled?: boolean; primary?: boolean; selected?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, primary && styles.primary, (disabled || pressed) && styles.dim]}>
      <Text style={styles.strong}>{label}</Text>
    </Pressable>
  );
}

export function ScoreEditor({ song, onSave, onCancel }: {
  song: Song; onSave: (song: Song) => Promise<void>; onCancel: () => void;
}) {
  const timeline = useMemo(() => songTimeline(song), [song]);
  const [notes, setNotes] = useState(song.notes);
  const [view, setView] = useState<'staff' | 'list'>('staff');
  const [measure, setMeasure] = useState(0);
  const [target, setTarget] = useState('');
  const [form, setForm] = useState<{ index: number | null; fields: Fields } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const saveLock = useRef(false);
  const start = timeline.measureStarts[measure];
  const end = timeline.measureStarts[measure + 1] ?? timeline.duration;
  const inBar = useMemo(() => notes.map((note, index) => ({ note, index }))
    .filter(({ note }) => note.start >= start && note.start < end), [notes, start, end]);
  let shownNotes = inBar;
  const selectedIndex = form ? form.index ?? -1 : null;
  if (form) {
    try {
      const preview = { note: readNote(form.fields, start, end, timeline.duration), index: form.index ?? -1 };
      shownNotes = [...inBar.filter((entry) => entry.index !== preview.index), preview];
    } catch { /* Keep the last applied notes visible while the form is incomplete. */ }
  }

  function selectNote({ note, index }: { note: Note; index: number }) {
    setError('');
    const decimal = (value: number) => value.toFixed(10).replace(/\.?0+$/, '');
    setForm({ index, fields: { pitch: pitchName(note.midi), start: decimal((note.start - start) / 2 + 1),
      duration: decimal(note.duration / 2) } });
  }

  function noteLabel(note: Note) {
    return `Editar ${pitchName(note.midi)}, início ${normalizeTime((note.start - start) / 2 + 1)}`;
  }

  function applyNote() {
    if (!form) return;
    try {
      const note = readNote(form.fields, start, end, timeline.duration);
      if (notes.length >= 20_000 && form.index === null) throw new Error('A partitura já atingiu o limite de notas.');
      const updated = [...notes];
      if (form.index === null) updated.push(note);
      else updated[form.index] = note;
      updated.sort((a, b) => a.start - b.start || a.midi - b.midi);
      setNotes(updated);
      setForm(null);
      setError('');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Confira os dados da nota.');
    }
  }

  async function save() {
    if (saveLock.current || form) return;
    if (!notes.length) { setError('Mantenha pelo menos uma nota na partitura.'); return; }
    saveLock.current = true;
    setSaving(true);
    setError('');
    try { await onSave({ ...song, notes }); }
    catch {
      setError('Não foi possível salvar a partitura. Tente novamente.');
      saveLock.current = false;
      setSaving(false);
    }
  }

  function goToMeasure() {
    const number = Number(target);
    if (!Number.isInteger(number) || number < 1 || number > timeline.measureStarts.length) {
      setError(`Escolha um compasso de 1 a ${timeline.measureStarts.length}.`);
      return;
    }
    setMeasure(number - 1);
    setTarget('');
    setError('');
  }

  async function exportScore() {
    setExporting(true);
    setError('');
    try { await shareScore({ ...song, notes }); }
    catch (issue) { setError(issue instanceof Error ? issue.message : 'Não foi possível exportar a partitura.'); }
    finally { setExporting(false); }
  }

  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>Editar partitura</Text>
      <Text style={styles.strong}>{song.title}</Text>
      <View style={styles.row}>
        <Button label="Compasso anterior" disabled={measure === 0 || !!form || saving} onPress={() => setMeasure(measure - 1)} />
        <Text style={styles.strong}>Compasso {measure + 1} de {timeline.measureStarts.length}</Text>
        <Button label="Próximo compasso" disabled={measure === timeline.measureStarts.length - 1 || !!form || saving} onPress={() => setMeasure(measure + 1)} />
      </View>
      {timeline.measureStarts.length > 1 && <View style={styles.row}>
        <TextInput accessibilityLabel="Número do compasso" placeholder="Compasso" value={target} style={styles.input}
          editable={!form && !saving} onChangeText={setTarget} keyboardType="number-pad" maxLength={4}
          onSubmitEditing={goToMeasure} />
        <Button label="Ir ao compasso" disabled={!target || !!form || saving} onPress={goToMeasure} />
      </View>}
      <View style={styles.row}>
        <Button label="Pentagrama" selected={view === 'staff'} primary={view === 'staff'} onPress={() => setView('staff')} />
        <Button label="Lista de notas" selected={view === 'list'} primary={view === 'list'} onPress={() => setView('list')} />
      </View>
      <View style={styles.card}>
        {view === 'staff' && <>
          <Text style={styles.muted}>Toque numa nota para editar. Deslize para ver o restante do compasso.</Text>
          <MeasureStaff key={measure} entries={shownNotes} selected={selectedIndex}
            disabled={!!form || saving} onSelect={selectNote} label={noteLabel} />
        </>}
        {(view === 'staff' ? shownNotes : inBar).length === 0 && <Text style={styles.muted}>Nenhuma nota começa neste compasso.</Text>}
        {view === 'list' && inBar.map(({ note, index }) => (
          <Pressable key={index} accessibilityRole="button" disabled={!!form || saving} accessibilityLabel={noteLabel(note)}
            style={styles.noteRow} onPress={() => selectNote({ note, index })}>
            <Text style={styles.strong}>{pitchName(note.midi)}</Text>
            <Text style={styles.muted}>Início {normalizeTime((note.start - start) / 2 + 1)} · Duração {normalizeTime(note.duration / 2)}</Text>
            <Text style={styles.strong}>Editar</Text>
          </Pressable>
        ))}
        {!form && <Button label="Adicionar nota" disabled={saving} onPress={() => {
          setError(''); setForm({ index: null, fields: defaults });
        }} />}
      </View>
      {form && <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.strong}>{form.index === null ? 'Nova nota' : 'Alterar nota'}</Text>
        <Text style={styles.muted}>Conte o início a partir de 1. Uma colcheia dura 0,5 semínima e uma semibreve dura 4.</Text>
        <View style={styles.row}>
          {([['pitch', 'Nota e oitava'], ['start', 'Início'], ['duration', 'Duração']] as const).map(([key, label]) => (
            <View style={styles.field} key={key}>
              <Text style={styles.strong}>{label}</Text>
              <TextInput accessibilityLabel={label} value={form.fields[key]} style={styles.input}
                autoFocus={key === 'pitch'} autoCapitalize={key === 'pitch' ? 'characters' : 'none'} autoCorrect={false}
                keyboardType={key === 'pitch' ? 'default' : 'decimal-pad'}
                onChangeText={(text) => setForm({ ...form, fields: { ...form.fields, [key]: text } })} />
            </View>
          ))}
        </View>
        <View style={styles.row}>
          <Button label="Aplicar nota" primary onPress={applyNote} />
          <Button label="Cancelar nota" onPress={() => { setForm(null); setError(''); }} />
          {form.index !== null && <Button label="Remover nota" onPress={() => {
            setNotes(notes.filter((_, index) => index !== form.index));
            setForm(null); setError('');
          }} />}
        </View>
      </View>}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <View style={styles.row}>
        <Button label={saving ? 'Salvando…' : 'Salvar partitura'} primary disabled={saving || !!form || notes === song.notes} onPress={() => { void save(); }} />
        <Button label={exporting ? 'Exportando…' : 'Exportar MusicXML'} disabled={exporting || saving || !!form || !notes.length} onPress={() => { void exportScore(); }} />
        <Button label="Voltar sem salvar" disabled={saving || exporting} onPress={onCancel} />
      </View>
    </>
  );
}

const ink = '#212721';
const styles = StyleSheet.create({
  title: { fontSize: 36, fontWeight: '900', color: ink },
  strong: { fontSize: 15, fontWeight: '700', color: ink },
  muted: { fontSize: 14, color: '#5D6259', flexShrink: 1 },
  error: { fontSize: 15, color: '#912E23' },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  card: { padding: 12, gap: 10, borderWidth: 2, borderColor: ink, borderRadius: 16, backgroundColor: '#FFFCF3' },
  noteRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44, borderBottomWidth: 1, borderColor: '#D3CBBC' },
  field: { flex: 1, minWidth: 84, gap: 4 },
  input: { minHeight: 44, borderWidth: 1, borderColor: ink, borderRadius: 8, paddingHorizontal: 8, color: ink },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: ink, borderRadius: 10, paddingHorizontal: 10, backgroundColor: '#FFFCF3' },
  primary: { backgroundColor: '#B9E78C' },
  dim: { opacity: 0.58 },
});
