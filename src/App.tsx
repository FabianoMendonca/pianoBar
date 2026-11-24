import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { createPianoAudio } from './pianoAudio';
import { firstPianoKey, pianoSamples, type PianoAudio } from './pianoSamples';
import { getStep, measureCount, noteName, notes, totalUnits, unitsPerMeasure } from './practice';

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
const whiteKeys = pianoSamples.map((_, index) => index + firstPianoKey)
  .filter((midi) => pitchClasses.includes(midi % 12));
const blackKeys = whiteKeys.flatMap((midi, index) =>
  index < whiteKeys.length - 1 && whiteKeys[index + 1] - midi === 2 ? [{ midi: midi + 1, index }] : [],
);

function Piano({ play, hold, release, timed = false, onKeyPress }: ReturnType<typeof getStep> & {
  timed?: boolean;
  onKeyPress: (midi: number) => void;
}) {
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
          left: `${((index + 0.7) / whiteKeys.length) * 100}%`,
          width: `${60 / whiteKeys.length}%`,
          backgroundColor: pressed ? color.play : fill(midi, color.ink),
        }]} />
      ))}
    </View>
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

const initialBpm = 70;
const previewUnits = 6;
const countInUnits = 4;
const rollHeight = 178;
const laneWidth = 100 / whiteKeys.length;
const scoreKeys = new Set(notes.map(({ midi }) => midi));

function PianoRoll({ position }: { position: number }) {
  const pixelsPerUnit = rollHeight / previewUnits;

  return (
    <View style={styles.roll} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {whiteKeys.map((midi) => <View key={midi} style={styles.lane} />)}
      {notes.map(({ midi, start, duration }) => {
        const end = start + duration;
        if (end <= position || start >= position + previewUnits) return null;
        const blackKey = blackKeys.find((key) => key.midi === midi);
        const width = blackKey ? laneWidth * 0.56 : laneWidth * 0.82;
        const center = blackKey ? blackKey.index + 1 : whiteKeys.indexOf(midi) + 0.5;
        return (
          <View key={`${midi}:${start}`} style={[styles.fallingNote, {
            width: `${width}%`,
            left: `${center * laneWidth - width / 2}%`,
            bottom: (start - position) * pixelsPerUnit,
            height: duration * pixelsPerUnit,
            backgroundColor: start < Math.floor(position) ? color.hold : color.play,
          }]} />
        );
      })}
      <View style={styles.hitLine} />
    </View>
  );
}

function TimedPractice({ bpm, changeBpm, audio, onKeyPress }: {
  bpm: number;
  changeBpm: (delta: number) => void;
  audio: PianoAudio;
  onKeyPress: (midi: number) => void;
}) {
  const [position, setPosition] = useState(-countInUnits);
  const [running, setRunning] = useState(false);
  const [accompaniment, setAccompaniment] = useState(true);
  const soundingKeys = useRef(new Set<number>());
  const finished = position >= totalUnits;
  const playing = running && !finished;
  const pulse = Math.floor(position);
  const step = pulse < 0 ? { play: [], hold: [], release: [] } : getStep(pulse);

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
  }, [bpm, playing]);

  useEffect(() => {
    const previous = soundingKeys.current;
    if (!playing || !accompaniment || pulse < 0) {
      if (previous.size) audio.stopAll('score');
      previous.clear();
      return;
    }
    const { play, hold } = getStep(pulse);
    const current = new Set([...play, ...hold]);
    for (const midi of previous) if (!current.has(midi)) audio.stop(midi, 'score');
    for (const midi of play) audio.play(midi, 'score');
    for (const midi of hold) if (!previous.has(midi)) audio.play(midi, 'score');
    soundingKeys.current = current;
  }, [audio, playing, accompaniment, pulse]);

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
    if (!playing && accompaniment) {
      audio.unlock();
      audio.prepare(scoreKeys);
    }
    if (finished) setPosition(-countInUnits);
    setRunning(!playing);
  }

  const atStart = position === -countInUnits;
  const status = finished ? 'Trecho concluído'
    : !playing ? (atStart ? 'Pronto para tocar' : 'Em pausa')
    : pulse < 0 ? `Começa em ${Math.ceil(-position / 2)}`
    : `Compasso ${Math.floor(pulse / unitsPerMeasure) + 1} de ${measureCount}`;

  return (
    <>
      <View style={styles.tempo}>
        <View>
          <Text style={styles.section}>Andamento</Text>
          <Text style={styles.counter}>Original · {initialBpm} BPM</Text>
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
        <View>
          <PianoRoll position={position} />
          <Piano {...step} timed onKeyPress={onKeyPress} />
        </View>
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
            if (!accompaniment) {
              audio.unlock();
              audio.prepare(scoreKeys);
            }
            setAccompaniment(!accompaniment);
          }} />
        <Action label={playing ? 'Pausar' : finished ? 'Tocar novamente' : atStart ? 'Começar' : 'Continuar'}
          primary onPress={togglePlayback} />
      </View>
    </>
  );
}

export default function App() {
  const [mode, setMode] = useState<'timed' | 'manual'>('timed');
  const [bpm, setBpm] = useState(initialBpm);
  const [audio] = useState(createPianoAudio);
  const tapTimers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const [pulse, setPulse] = useState(0);
  const finished = pulse === totalUnits;
  const measure = Math.min(Math.floor(pulse / unitsPerMeasure), measureCount - 1);
  const position = pulse % unitsPerMeasure;
  const step = getStep(pulse);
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
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.layout}>
            <View style={styles.header}>
              <View style={styles.mark} accessible={false}>
                <View style={styles.markKeys}><View style={styles.markBlack} /><View style={styles.markBlack} /></View>
              </View>
              <Text accessibilityRole="header" style={styles.brand}>PianoBar</Text>
            </View>
            <View style={styles.intro}>
              <Text style={styles.eyebrow}>EVANESCENCE</Text>
              <Text accessibilityRole="header" style={styles.title}>My Immortal</Text>
              <Text style={styles.subtitle}>Introdução · Compassos 1 a 3</Text>
            </View>

            <View style={styles.modePicker}>
              <Action label="Notas descendo" primary={mode === 'timed'} selected={mode === 'timed'} onPress={() => setMode('timed')} />
              <Action label="Passo a passo" primary={mode === 'manual'} selected={mode === 'manual'} onPress={() => setMode('manual')} />
            </View>
            {mode === 'timed' ? <TimedPractice bpm={bpm} audio={audio} onKeyPress={playKey}
              changeBpm={(delta) => setBpm((value) => Math.max(30, Math.min(160, value + delta)))} /> : <>
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text accessibilityRole="header" style={styles.section}>Teclado</Text>
                <Text style={styles.counter}>{finished ? 'Trecho concluído' : `Passo ${pulse + 1} de ${totalUnits}`}</Text>
              </View>
              <Piano {...step} onKeyPress={playKey} />
              <View style={styles.noteGroups} accessibilityLiveRegion="polite">
                <NoteGroup label="Toque" notes={step.play} tint={color.play} />
                <NoteGroup label="Mantenha" notes={step.hold} tint={color.hold} />
                <NoteGroup label="Solte" notes={step.release} tint={color.release} />
              </View>
            </View>

            <View style={styles.timeline}>
              <View style={styles.timelineHeader}>
                <Text style={styles.section}>Compasso {measure + 1} de {measureCount}</Text>
                <Text style={styles.counter}>{finished ? 'Fim do trecho' : beatLabel}</Text>
              </View>
              <View style={styles.measures}>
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
              </View>
            </View>

            <View style={styles.actions}>
              <Action label="Reiniciar" disabled={pulse === 0} onPress={() => setPulse(0)} />
              <View style={styles.stepActions}>
                <Action label="Anterior" disabled={pulse === 0} onPress={() => setPulse((value) => Math.max(0, value - 1))} />
                <Action label={pulse === totalUnits - 1 ? 'Concluir' : 'Próximo'} primary disabled={finished}
                  onPress={() => setPulse((value) => Math.min(totalUnits, value + 1))} />
              </View>
            </View>
            </>}
          </View>
        </ScrollView>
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
  roll: { height: rollHeight, position: 'relative', overflow: 'hidden', flexDirection: 'row', borderWidth: 2, borderBottomWidth: 0, borderColor: color.ink, borderTopLeftRadius: 8, borderTopRightRadius: 8, backgroundColor: '#302E35' },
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
