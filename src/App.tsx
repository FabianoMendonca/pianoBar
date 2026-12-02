import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { createPianoAudio } from './pianoAudio';
import { firstPianoKey, pianoSamples, type PianoAudio } from './pianoSamples';
import { getStep, library, noteEnd, noteName, songTimeline, timelineIndex, unitsPerMeasure, type Song } from './practice';
import { loadImportedSongs, pickSongFile, saveImportedSong, scanLibraryFolder, updateImportedSong } from './localLibrary';
import { chooseLibraryFolder, loadLibraryFolder } from './libraryFolder';
import type { LibraryFolder } from './libraryFolderTypes';
import { ScoreEditor } from './ScoreEditor';
import type { SongImport } from './importSong';

const color = {
  paper: '#F2E9D9',
  surface: '#FFFCF3',
  ink: '#212721',
  muted: '#5D6259',
  line: '#D3CBBC',
  play: '#B9E78C',
  hold: '#DCC8F0',
  release: '#F1CEB5',
};

const pitchClasses = [0, 2, 4, 5, 7, 9, 11];
function getKeyboard(notes: Song['notes']) {
  let first = firstPianoKey;
  let last = firstPianoKey + pianoSamples.length - 1;
  for (const note of notes) {
    first = Math.min(first, note.midi);
    last = Math.max(last, note.midi);
  }
  if (!pitchClasses.includes(first % 12)) first--;
  if (!pitchClasses.includes(last % 12)) last++;
  const whiteKeys = Array.from({ length: last - first + 1 }, (_, index) => first + index)
    .filter((midi) => pitchClasses.includes(midi % 12));
  const blackKeys = whiteKeys.flatMap((midi, index) =>
    whiteKeys[index + 1] - midi === 2 ? [{ midi: midi + 1, index }] : []);
  return { whiteKeys, blackKeys, laneWidth: 100 / whiteKeys.length };
}

type Keyboard = ReturnType<typeof getKeyboard>;
type Timeline = ReturnType<typeof songTimeline>;

function Piano({ play, hold, release, keyboard, timed = false, onKeyPress }: ReturnType<typeof getStep> & {
  keyboard: Keyboard;
  timed?: boolean;
  onKeyPress: (midi: number) => void;
}) {
  const { whiteKeys, blackKeys, laneWidth } = keyboard;
  function fill(midi: number, fallback: string) {
    if (play.includes(midi)) return color.play;
    if (hold.includes(midi)) return color.hold;
    if (release.includes(midi)) return color.release;
    return fallback;
  }

  return (
    <View style={[styles.piano, timed && styles.timedPiano]}>
      {whiteKeys.map((midi) => (
        <Pressable key={midi} accessibilityRole="button" accessibilityLabel={noteName(midi)}
          onPress={() => onKeyPress(midi)}
          style={({ pressed }) => [styles.whiteKey, { backgroundColor: pressed ? color.play : fill(midi, color.surface) }]}>
          {midi % 12 === 0 && <Text maxFontSizeMultiplier={1} style={styles.keyLabel}>{noteName(midi)}</Text>}
        </Pressable>
      ))}
      {blackKeys.map(({ midi, index }) => (
        <Pressable key={midi} accessibilityRole="button" accessibilityLabel={noteName(midi)}
          onPress={() => onKeyPress(midi)}
          style={({ pressed }) => [styles.blackKey, {
          left: `${(index + 0.7) * laneWidth}%`,
          width: `${0.6 * laneWidth}%`,
          backgroundColor: pressed ? color.play : fill(midi, color.ink),
        }]} />
      ))}
    </View>
  );
}

function KeyboardWindow({ keyboard, focus, children }: { keyboard: Keyboard; focus: number; children: ReactNode }) {
  const scroll = useRef<ScrollView>(null);
  const offset = useRef(0);
  const [width, setWidth] = useState(0);
  const contentWidth = Math.max(width, keyboard.whiteKeys.length * 16);
  const wide = keyboard.whiteKeys.length > 18;

  useEffect(() => {
    if (!wide || !width || width >= contentWidth) return;
    const white = keyboard.whiteKeys.indexOf(focus);
    const black = keyboard.blackKeys.find((key) => key.midi === focus);
    const center = (black ? black.index + 1 : white + 0.5) * contentWidth / keyboard.whiteKeys.length;
    if (center >= offset.current && center <= offset.current + width) return;
    const x = Math.max(0, Math.min(contentWidth - width, center - width / 2));
    scroll.current?.scrollTo({ x, animated: false });
    offset.current = x;
  }, [contentWidth, focus, keyboard, wide, width]);

  if (!wide) return <View>{children}</View>;
  return (
    <ScrollView ref={scroll} horizontal nestedScrollEnabled scrollEventThrottle={16}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onScroll={(event) => { offset.current = event.nativeEvent.contentOffset.x; }}>
      <View style={{ width: contentWidth }}>{children}</View>
    </ScrollView>
  );
}

function NoteGroup({ label, notes, tint }: { label: string; notes: number[]; tint: string }) {
  return (
    <View style={styles.noteGroup}>
      <View style={[styles.dot, { backgroundColor: tint }]} />
      <View style={styles.noteText}>
        <Text style={styles.noteLabel}>{label}</Text>
        <Text style={styles.noteValue}>{notes.map(noteName).join(' · ') || '—'}</Text>
      </View>
    </View>
  );
}

function Action({ label, onPress, disabled = false, primary = false, accessibilityLabel, selected }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  accessibilityLabel?: string;
  selected?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary && styles.primary,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.buttonText, disabled && styles.disabledText]}>{label}</Text>
    </Pressable>
  );
}

const previewUnits = 6;
const countInUnits = 4;
const rollHeight = 178;
const pitchLabels = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function PianoRoll({ position, notes, keyboard, pulse }: {
  position: number; notes: Song['notes']; keyboard: Keyboard; pulse: number;
}) {
  const { whiteKeys, blackKeys, laneWidth } = keyboard;
  const pixelsPerUnit = rollHeight / previewUnits;

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.pitchGuide}>
        {whiteKeys.map((midi, index) => (
          <Text key={midi} maxFontSizeMultiplier={1} style={[styles.pitchLabel, {
            left: `${index * laneWidth}%`,
            width: `${laneWidth}%`,
            bottom: 3,
          }]}>{pitchLabels[midi % 12]}</Text>
        ))}
        {blackKeys.map(({ midi, index }) => (
          <Text key={midi} maxFontSizeMultiplier={1} style={[styles.pitchLabel, styles.sharpLabel, {
            left: `${(index + 0.5) * laneWidth}%`,
            width: `${laneWidth}%`,
            top: 3,
          }]}>{pitchLabels[midi % 12]}</Text>
        ))}
      </View>
      <View style={styles.roll}>
        {whiteKeys.map((midi) => <View key={midi} style={styles.lane} />)}
        {notes.map((note, index) => {
          const { midi, start, duration } = note;
          const end = noteEnd(note);
          if (end <= position || start >= position + previewUnits) return null;
          const blackKey = blackKeys.find((key) => key.midi === midi);
          const width = blackKey ? laneWidth * 0.56 : laneWidth * 0.82;
          const center = blackKey ? blackKey.index + 1 : whiteKeys.indexOf(midi) + 0.5;
          return (
            <View key={index} style={[styles.fallingNote, {
              width: `${width}%`,
              left: `${center * laneWidth - width / 2}%`,
              bottom: (start - position) * pixelsPerUnit,
              height: duration * pixelsPerUnit,
                backgroundColor: start < pulse ? color.hold : color.play,
            }]} />
          );
        })}
        <View style={styles.hitLine} />
      </View>
    </View>
  );
}

function TimedPractice({ song, timeline, keyboard, bpm, changeBpm, audio, onKeyPress }: {
  song: Song;
  timeline: Timeline;
  keyboard: Keyboard;
  bpm: number;
  changeBpm: (delta: number) => void;
  audio: PianoAudio;
  onKeyPress: (midi: number) => void;
}) {
  const [position, setPosition] = useState(-countInUnits);
  const [running, setRunning] = useState(false);
  const [accompaniment, setAccompaniment] = useState(true);
  const soundingKeys = useRef(new Set<number>());
  const { measureCount, notes } = song;
  const { duration: totalUnits, measureStarts, positions } = timeline;
  const finished = position >= totalUnits;
  const playing = running && !finished;
  const pulse = position < 0 ? -1 : finished ? totalUnits : positions[timelineIndex(positions, position)];
  const step = useMemo(() => getStep(notes, pulse), [notes, pulse]);
  const focus = step.play[Math.floor(step.play.length / 2)] ?? step.hold[0] ?? notes[0].midi;

  useEffect(() => {
    if (!playing) return;
    let lastTime: number | undefined;
    let frame: number;
    function tick(time: number) {
      if (lastTime !== undefined) {
        const elapsed = Math.min(time - lastTime, 100);
        setPosition((previous) => Math.min(totalUnits, previous + elapsed * bpm / 30_000));
      }
      lastTime = time;
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [bpm, playing, totalUnits]);

  useEffect(() => {
    const previous = soundingKeys.current;
    if (!playing || !accompaniment || pulse < 0) {
      if (previous.size) audio.stopAll('score');
      previous.clear();
      return;
    }
    const { play, hold } = step;
    const current = new Set([...play, ...hold]);
    for (const midi of previous) if (!current.has(midi)) audio.stop(midi, 'score');
    for (const midi of play) audio.play(midi, 'score');
    for (const midi of hold) if (!previous.has(midi)) audio.play(midi, 'score');
    soundingKeys.current = current;
  }, [audio, playing, accompaniment, pulse, step]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') setRunning(false);
    });
    return () => {
      subscription.remove();
      audio.stopAll('score');
    };
  }, [audio]);

  function reset() {
    setRunning(false);
    setPosition(-countInUnits);
  }

  function togglePlayback() {
    if (!playing && accompaniment) prepareSound();
    if (finished) setPosition(-countInUnits);
    setRunning(!playing);
  }

  function prepareSound() {
    audio.unlock();
    audio.prepare(new Set(notes.map(({ midi }) => midi)));
  }

  const atStart = position === -countInUnits;
  const status = finished ? 'Trecho concluído'
    : !playing ? (atStart ? 'Pronto para tocar' : 'Em pausa')
    : pulse < 0 ? `Começa em ${Math.ceil(-position / 2)}`
    : `Compasso ${timelineIndex(measureStarts, position) + 1} de ${measureCount}`;

  return (
    <>
      <View style={styles.tempo}>
        <View>
          <Text style={styles.section}>Andamento</Text>
          <Text style={styles.counter}>Sugerido · {song.bpm} BPM</Text>
        </View>
        <View style={styles.tempoControls}>
          <Action label="−" accessibilityLabel="Diminuir andamento" disabled={bpm <= 30}
            onPress={() => changeBpm(-5)} />
          <Text style={styles.bpm} accessibilityLiveRegion="polite">{bpm} BPM</Text>
          <Action label="+" accessibilityLabel="Aumentar andamento" disabled={bpm >= 160}
            onPress={() => changeBpm(5)} />
        </View>
      </View>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text accessibilityRole="header" style={styles.section}>Toque quando a nota chegar à linha</Text>
          <Text style={styles.counter}>{status}</Text>
        </View>
        <KeyboardWindow keyboard={keyboard} focus={focus}>
          <PianoRoll position={position} notes={notes} keyboard={keyboard} pulse={pulse} />
          <Piano {...step} timed keyboard={keyboard} onKeyPress={onKeyPress} />
        </KeyboardWindow>
        <View style={styles.noteGroups}>
          <NoteGroup label="Toque" notes={step.play} tint={color.play} />
          <NoteGroup label="Mantenha" notes={step.hold} tint={color.hold} />
          <NoteGroup label="Solte" notes={step.release} tint={color.release} />
        </View>
      </View>
      <View style={styles.actions}>
        <Action label="Reiniciar" disabled={!playing && atStart} onPress={reset} />
        <Action label={accompaniment ? 'Som ligado' : 'Som desligado'} accessibilityLabel="Som do acompanhamento"
          selected={accompaniment} onPress={() => {
            if (!accompaniment) prepareSound();
            setAccompaniment(!accompaniment);
          }} />
        <Action label={playing ? 'Pausar' : finished ? 'Tocar novamente' : atStart ? 'Começar' : 'Continuar'}
          primary onPress={togglePlayback} />
      </View>
    </>
  );
}

function Practice({ song, onBack }: { song: Song; onBack: () => void }) {
  const [mode, setMode] = useState<'timed' | 'manual'>('timed');
  const [bpm, setBpm] = useState(song.bpm);
  const [audio] = useState(createPianoAudio);
  const tapTimers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const [pulse, setPulse] = useState(0);
  const { measureCount, notes } = song;
  const timeline = useMemo(() => songTimeline(song), [song]);
  const keyboard = useMemo(() => getKeyboard(notes), [notes]);
  const stepCount = timeline.positions.length;
  const finished = pulse === stepCount;
  const point = finished ? timeline.duration : timeline.positions[pulse];
  const measure = timelineIndex(timeline.measureStarts, point);
  const position = point - timeline.measureStarts[measure];
  const step = useMemo(() => getStep(notes, point), [notes, point]);
  const focus = step.play[Math.floor(step.play.length / 2)] ?? step.hold[0] ?? notes[0].midi;
  const beat = Math.floor(position / 2) + 1;
  const beatLabel = position % 2 === 0 ? `Tempo ${beat}` : `Tempo ${beat} · 2ª colcheia`;

  useEffect(() => {
    const timers = tapTimers.current;
    function silenceTaps() {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      audio.stopAll('tap');
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') silenceTaps();
    });
    return () => {
      subscription.remove();
      silenceTaps();
      audio.dispose();
    };
  }, [audio]);

  function playKey(midi: number) {
    const timers = tapTimers.current;
    clearTimeout(timers.get(midi));
    audio.unlock();
    audio.play(midi, 'tap');
    timers.set(midi, setTimeout(() => {
      audio.stop(midi, 'tap');
      timers.delete(midi);
    }, 550));
  }

  return (
    <Screen onBack={onBack}>
      <View style={styles.intro}>
        <Text style={styles.eyebrow}>{song.artist || song.imported?.format}</Text>
        <Text accessibilityRole="header" style={styles.title}>{song.title}</Text>
        <Text style={styles.subtitle}>{song.imported ? '' : 'Trecho inicial · '}{measureCount} {measureCount === 1 ? 'compasso' : 'compassos'}</Text>
        {song.imported?.warnings.map((warning) => <Text key={warning} style={styles.counter}>{warning}</Text>)}
      </View>

      <View style={styles.modePicker}>
        <Action label="Notas descendo" primary={mode === 'timed'} selected={mode === 'timed'} onPress={() => setMode('timed')} />
        <Action label="Passo a passo" primary={mode === 'manual'} selected={mode === 'manual'} onPress={() => setMode('manual')} />
      </View>
      {mode === 'timed' ? <TimedPractice song={song} timeline={timeline} keyboard={keyboard} bpm={bpm} audio={audio} onKeyPress={playKey}
        changeBpm={(delta) => setBpm((value) => Math.max(30, Math.min(160, value + delta)))} /> : <>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text accessibilityRole="header" style={styles.section}>Teclado</Text>
          <Text style={styles.counter}>{finished ? 'Trecho concluído' : `Passo ${pulse + 1} de ${stepCount}`}</Text>
        </View>
        <KeyboardWindow keyboard={keyboard} focus={focus}>
          <Piano {...step} keyboard={keyboard} onKeyPress={playKey} />
        </KeyboardWindow>
        <View style={styles.noteGroups} accessibilityLiveRegion="polite">
          <NoteGroup label="Toque" notes={step.play} tint={color.play} />
          <NoteGroup label="Mantenha" notes={step.hold} tint={color.hold} />
          <NoteGroup label="Solte" notes={step.release} tint={color.release} />
        </View>
      </View>

      <View style={styles.timeline}>
        <View style={styles.timelineHeader}>
          <Text style={styles.section}>Compasso {measure + 1} de {measureCount}</Text>
          <Text style={styles.counter}>{finished ? 'Fim do trecho' : song.imported ? '' : beatLabel}</Text>
        </View>
        {song.imported ? <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${point * 100 / timeline.duration}%` }]} />
        </View> : <View style={styles.measures}>
          {Array.from({ length: measureCount }, (_, index) => (
            <View key={index} style={styles.measure}>
              {Array.from({ length: unitsPerMeasure }, (_, unit) => {
                const indexInSong = index * unitsPerMeasure + unit;
                return <View key={unit} style={[
                  styles.tick,
                  indexInSong < pulse && styles.tickDone,
                  indexInSong === pulse && styles.tickCurrent,
                ]} />;
              })}
            </View>
          ))}
        </View>}
      </View>

      <View style={styles.actions}>
        <Action label="Reiniciar" disabled={pulse === 0} onPress={() => setPulse(0)} />
        <View style={styles.stepActions}>
          <Action label="Anterior" disabled={pulse === 0} onPress={() => setPulse((value) => Math.max(0, value - 1))} />
          <Action label={pulse === stepCount - 1 ? 'Concluir' : 'Próximo'} primary disabled={finished}
            onPress={() => setPulse((value) => Math.min(stepCount, value + 1))} />
        </View>
      </View>
      </>}
    </Screen>
  );
}

function Screen({ children, onBack }: { children: ReactNode; onBack?: () => void }) {
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.layout}>
        <View style={styles.header}>
          <View style={styles.mark} accessible={false}>
            <View style={styles.markKeys}><View style={styles.markBlack} /><View style={styles.markBlack} /></View>
          </View>
          <Text style={styles.brand}>PianoBar</Text>
          {onBack && <View style={styles.back}><Action label="← Biblioteca" onPress={onBack} /></View>}
        </View>
        {children}
      </View>
    </ScrollView>
  );
}

export default function App() {
  const [song, setSong] = useState<Song | null>(null);
  const [editing, setEditing] = useState<Song | null>(null);
  const [settings, setSettings] = useState(false);
  const [folder, setFolder] = useState<LibraryFolder | null>(null);
  const [scan, setScan] = useState<Awaited<ReturnType<typeof scanLibraryFolder>> | null>(null);
  const [imported, setImported] = useState<Song[]>([]);
  const [draft, setDraft] = useState<SongImport | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const importLock = useRef(false);

  useEffect(() => {
    let alive = true;
    void loadImportedSongs().then((songs) => {
      if (alive) setImported(songs);
    }).catch(() => {
      if (alive) setFeedback({ text: 'Não foi possível carregar as músicas salvas neste aparelho.', error: true });
    }).finally(() => {
      if (alive) setReady(true);
    });
    void loadLibraryFolder().then((saved) => {
      if (alive) setFolder((current) => current ?? saved);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!song && !editing && !settings) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (settings && !busy) setSettings(false);
      else if (song) setSong(null);
      return true;
    });
    return () => back.remove();
  }, [song, editing, settings, busy]);

  async function saveOption(option: SongImport['options'][number]) {
    let converted: Omit<Song, 'id'>;
    try {
      converted = option.convert();
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : 'Não foi possível converter essa parte.', error: true });
      return;
    }
    try {
      const entry = await saveImportedSong(converted);
      setImported((items) => [entry, ...items]);
      setDraft(null);
      setFeedback({ text: `“${entry.title}” foi adicionada à biblioteca.` });
    } catch {
      setFeedback({ text: 'Não foi possível salvar a música. Confira o espaço disponível e tente novamente.', error: true });
    }
  }

  async function runImport(work: () => Promise<void>) {
    if (importLock.current) return;
    importLock.current = true;
    setBusy(true);
    setFeedback(null);
    try { await work(); }
    catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : 'Não foi possível ler o arquivo selecionado.', error: true });
    } finally {
      importLock.current = false;
      setBusy(false);
    }
  }

  function importSong() {
    void runImport(async () => {
      const picked = await pickSongFile();
      if (!picked) return;
      if (picked.options.length === 1) await saveOption(picked.options[0]);
      else setDraft(picked);
    });
  }

  function scanFolder(choose: boolean) {
    void runImport(async () => {
      setScan(null);
      const selected = choose || folder?.requiresReselection ? await chooseLibraryFolder() : folder;
      if (!selected) return;
      setFolder(selected);
      setScan(await scanLibraryFolder(selected, imported, (entry) => {
        setImported((items) => items.some((item) => item.id === entry.id)
          ? items.map((item) => item.id === entry.id ? entry : item)
          : [entry, ...items]);
      }));
    });
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
        {editing ? (
          <Screen key="editor">
            <ScoreEditor song={editing} onCancel={() => setEditing(null)} onSave={async (updated) => {
              await updateImportedSong(updated);
              setImported((items) => items.map((entry) => entry.id === updated.id ? updated : entry));
              setEditing(null);
              setFeedback({ text: `Partitura de “${updated.title}” salva.` });
            }} />
          </Screen>
        ) : song ? <Practice key={song.id} song={song} onBack={() => setSong(null)} /> : settings ? (
          <Screen onBack={busy ? undefined : () => setSettings(false)}>
            <Text accessibilityRole="header" style={styles.title}>Configurações</Text>
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.section}>Pasta da biblioteca</Text>
              <Text style={styles.subtitle}>{folder?.name ?? 'Escolha a pasta onde você guarda as partituras.'}</Text>
              <Text style={styles.counter}>A varredura importa arquivos .musicxml, .mxl, .mid e .midi da pasta selecionada.</Text>
              <View style={styles.modePicker}>
                <Action label="Escolher pasta" primary disabled={!ready || busy} onPress={() => scanFolder(true)} />
                <Action label={busy ? 'Varrendo…' : 'Varrer pasta'} disabled={!ready || !folder || busy} onPress={() => scanFolder(false)} />
              </View>
            </View>
            {scan && <View style={styles.card}>
              <Text accessibilityLiveRegion="polite" style={styles.section}>{scan.added} importado(s) · {scan.skipped} já na biblioteca</Text>
              <Text style={styles.counter}>{scan.unsupported} de outro formato · {scan.errors.length} com falha</Text>
              {scan.errors.map((message, index) => <Text key={index} style={styles.importError}>{message}</Text>)}
            </View>}
            {feedback?.error && <Text accessibilityLiveRegion="polite" style={styles.importError}>{feedback.text}</Text>}
          </Screen>
        ) : (
          <Screen>
            <View style={styles.intro}>
              <Text accessibilityRole="header" style={styles.title}>Biblioteca</Text>
              <Text style={styles.subtitle}>Escolha uma música para praticar.</Text>
            </View>
            <View style={styles.importControls}>
              <Action label={busy ? 'Importando…' : 'Importar música'} primary disabled={!ready || busy || Boolean(draft)} onPress={importSong} />
              <Action label="Configurações" disabled={busy || Boolean(draft)} onPress={() => { setFeedback(null); setSettings(true); }} />
              <Text style={styles.counter}>.musicxml, .mxl, .mid ou .midi</Text>
            </View>
            {draft && <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.section}>Escolha a parte de {draft.title}</Text>
              <View style={styles.modePicker}>
                {draft.options.map((option, index) => (
                  <Action key={index} label={option.label} disabled={busy} onPress={() => {
                    void runImport(() => saveOption(option));
                  }} />
                ))}
              </View>
              <View style={styles.modePicker}>
                <Action label="Cancelar" disabled={busy} onPress={() => { setDraft(null); setFeedback(null); }} />
              </View>
            </View>}
            {feedback && <Text accessibilityLiveRegion="polite" style={feedback.error ? styles.importError : styles.section}>{feedback.text}</Text>}
            {[...imported, ...library].map((entry) => (
              <View key={entry.id} style={styles.libraryEntry}>
              <Pressable accessibilityRole="button" accessibilityLabel={entry.title}
                onPress={() => setSong(entry)}
                style={({ pressed }) => [styles.songCard, pressed && styles.pressed]}>
                <View style={styles.songInfo}>
                  <Text style={styles.section}>{entry.title}</Text>
                  <Text style={styles.counter}>{entry.artist || entry.imported?.format}</Text>
                  <Text style={styles.counter}>{entry.measureCount} {entry.measureCount === 1 ? 'compasso' : 'compassos'} · {entry.bpm} BPM</Text>
                </View>
                <View style={styles.songArrow}><Text style={styles.section}>→</Text></View>
              </Pressable>
              {entry.imported && <View style={styles.editAction}>
                <Action label="Editar partitura" accessibilityLabel={`Editar partitura de ${entry.title}`} onPress={() => setEditing(entry)} />
              </View>}
              </View>
            ))}
          </Screen>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.paper },
  scroll: { alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  layout: { width: '100%', maxWidth: 700, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderColor: color.line, paddingBottom: 12, flexWrap: 'wrap' },
  mark: { width: 30, height: 30, backgroundColor: color.play, borderColor: color.ink, borderWidth: 2, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  markKeys: { flexDirection: 'row', justifyContent: 'center', gap: 3, backgroundColor: color.surface, borderColor: color.ink, borderWidth: 1, width: 17, height: 13 },
  markBlack: { backgroundColor: color.ink, width: 3, height: 7 },
  brand: { fontSize: 20, fontWeight: '800', color: color.ink },
  back: { marginLeft: 'auto' },
  libraryEntry: { gap: 8 },
  editAction: { alignSelf: 'flex-end' },
  importControls: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  importError: { color: '#912E23', fontSize: 15, fontWeight: '600' },
  songCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 2, borderColor: color.ink, borderRadius: 16, padding: 14, backgroundColor: color.surface, boxShadow: '2px 3px 0 #212721' },
  songInfo: { flex: 1, gap: 4 },
  songArrow: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: color.ink, borderRadius: 9, backgroundColor: color.play },
  modePicker: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  intro: { gap: 4 },
  eyebrow: { fontSize: 12, fontWeight: '800', letterSpacing: 2, color: color.muted },
  title: { fontSize: 40, fontWeight: '900', letterSpacing: -1.5, color: color.ink },
  subtitle: { fontSize: 16, color: color.muted },
  card: { padding: 12, borderWidth: 2, borderRadius: 18, borderColor: color.ink, backgroundColor: color.surface, gap: 12, boxShadow: '3px 4px 0 #212721' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  section: { color: color.ink, fontSize: 17, fontWeight: '800' },
  counter: { color: color.muted, fontSize: 13, fontVariant: ['tabular-nums'] },
  tempo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  tempoControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bpm: { minWidth: 72, textAlign: 'center', color: color.ink, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pitchGuide: { height: 34, position: 'relative', borderWidth: 2, borderBottomWidth: 0, borderColor: color.ink, borderTopLeftRadius: 8, borderTopRightRadius: 8, backgroundColor: '#302E35' },
  pitchLabel: { position: 'absolute', textAlign: 'center', fontSize: 10, lineHeight: 13, fontWeight: '700', color: color.surface },
  sharpLabel: { color: color.hold },
  roll: { height: rollHeight, position: 'relative', overflow: 'hidden', flexDirection: 'row', borderWidth: 2, borderBottomWidth: 0, borderTopColor: '#514E55', borderColor: color.ink, backgroundColor: '#302E35' },
  lane: { flex: 1, borderRightWidth: 1, borderColor: '#514E55' },
  fallingNote: { position: 'absolute', borderRadius: 4, borderWidth: 1, borderColor: color.ink },
  hitLine: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 3, backgroundColor: color.play },
  piano: { flexDirection: 'row', position: 'relative', height: 140, backgroundColor: color.ink, borderRadius: 8, borderWidth: 2, borderColor: color.ink, overflow: 'hidden' },
  timedPiano: { height: 104, borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  whiteKey: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', borderRightWidth: 1, borderColor: color.ink, paddingBottom: 8 },
  blackKey: { position: 'absolute', top: 0, height: '58%', borderBottomLeftRadius: 3, borderBottomRightRadius: 3, borderWidth: 1, borderColor: color.ink },
  keyLabel: { color: color.muted, fontSize: 9, fontWeight: '700' },
  noteGroups: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  noteGroup: { flexGrow: 1, flexBasis: 86, flexDirection: 'row', gap: 5, alignItems: 'flex-start' },
  dot: { width: 11, height: 11, borderRadius: 3, borderWidth: 1, borderColor: color.ink, marginTop: 3 },
  noteText: { flex: 1 },
  noteLabel: { color: color.muted, fontSize: 13, fontWeight: '600' },
  noteValue: { color: color.ink, fontSize: 15, fontWeight: '800', marginTop: 3 },
  timeline: { gap: 9 },
  timelineHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 },
  measures: { flexDirection: 'row', gap: 9 },
  progressTrack: { height: 7, borderRadius: 4, backgroundColor: color.line, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: color.ink },
  measure: { flex: 1, flexDirection: 'row', gap: 2 },
  tick: { flex: 1, height: 7, borderRadius: 3, backgroundColor: color.line },
  tickDone: { backgroundColor: '#72806D' },
  tickCurrent: { backgroundColor: color.ink },
  actions: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  stepActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minWidth: 44, minHeight: 46, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderRadius: 12, borderColor: color.ink, backgroundColor: color.surface, paddingHorizontal: 10 },
  primary: { backgroundColor: color.play, boxShadow: '2px 3px 0 #212721' },
  pressed: { opacity: 0.72 },
  disabled: { backgroundColor: color.paper, borderColor: color.line, boxShadow: 'none' },
  buttonText: { color: color.ink, fontSize: 14, fontWeight: '800' },
  disabledText: { color: color.muted },
});
