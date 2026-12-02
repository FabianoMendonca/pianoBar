import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { normalizeTime, type Note } from './practice';

const diatonic = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const sharps = [1, 3, 6, 8, 10];
const spacing = 5;
const ink = '#212721';
const rows = [0, 1, 2, 3, 4];

type Entry = { note: Note; index: number };

function placement(midi: number) {
  const step = Math.floor(midi / 12) * 7 + diatonic[midi % 12];
  const treble = midi >= 60;
  return { treble, distance: step - (treble ? 37 : 25) };
}

function rhythm(duration: number) {
  for (const base of [8, 4, 2, 1, 0.5, 0.25]) {
    const dots = [1, 1.5, 1.75].findIndex((factor) => Math.abs(duration - base * factor) < 1e-7);
    if (dots >= 0) return { hollow: base >= 4, stem: base < 8, flags: Math.max(0, Math.log2(2 / base)), dots };
  }
  return { hollow: false, stem: false, flags: 0, dots: 0 };
}

export function MeasureStaff({ entries, selected, disabled, onSelect, label }: {
  entries: Entry[];
  selected?: number | null;
  disabled: boolean;
  onSelect: (entry: Entry) => void;
  label: (note: Note) => string;
}) {
  const columns = [...new Set(entries.map(({ note }) => note.start))].sort((a, b) => a - b);
  const notation = entries.map((entry) => ({ ...entry, ...placement(entry.note.midi) }));
  const highest = notation.reduce((max, entry) => entry.treble ? Math.max(max, entry.distance) : max, 8);
  const lowest = notation.reduce((min, entry) => entry.treble ? min : Math.min(min, entry.distance), 0);
  const trebleBottom = highest * spacing + 22;
  const bassBottom = trebleBottom + 99;
  const height = bassBottom - lowest * spacing + 24;
  const width = Math.max(285, 84 + columns.length * 53);
  const columnIndex = new Map(columns.map((start, index) => [start, index]));

  return (
    <ScrollView horizontal nestedScrollEnabled style={styles.scroll} keyboardShouldPersistTaps="handled">
      <View style={{ width, height }}>
        {[trebleBottom, bassBottom].map((bottom, staff) => (
          <View key={staff} pointerEvents="none" style={StyleSheet.absoluteFill}>
            {rows.map((line) => <View key={line} style={[styles.line, { top: bottom - line * 10 }]} />)}
            <Text style={[styles.clef, { top: bottom - (staff === 0 ? 67 : 44) }]}>{staff === 0 ? '𝄞' : '𝄢'}</Text>
            <View style={[styles.barline, { top: bottom - 40 }]} />
          </View>
        ))}
        {notation.map((entry) => {
          const { note, index, distance, treble } = entry;
          const bottom = treble ? trebleBottom : bassBottom;
          const y = bottom - distance * spacing;
          const column = columnIndex.get(note.start) ?? 0;
          const crowded = notation.some((other) => other.index < index && other.note.start === note.start
            && other.treble === treble && Math.abs(other.distance - distance) <= 1);
          const x = 59 + column * 53 + (crowded ? 10 : 0);
          const { hollow, stem, flags, dots } = rhythm(normalizeTime(note.duration));
          const stemUp = distance < 4;
          const ledger = [];
          for (let line = -2; line >= distance; line -= 2) ledger.push(line);
          for (let line = 10; line <= distance; line += 2) ledger.push(line);
          const active = selected === index;
          return (
            <View key={index} pointerEvents="box-none" style={[StyleSheet.absoluteFill, active && styles.foreground]}>
              {ledger.map((line) => (
                <View key={line} pointerEvents="none" style={[styles.ledger, { top: bottom - line * spacing, left: x - 10 }]} />
              ))}
              <Pressable accessibilityRole="button" accessibilityLabel={label(note)} accessibilityState={{ selected: active }}
                disabled={disabled} onPress={() => onSelect(entry)}
                style={[styles.target, { top: y - 12, left: x - 15 }, active && styles.selected]}>
                {sharps.includes(note.midi % 12) && <Text style={styles.sharp}>♯</Text>}
                <View style={[styles.head, hollow && styles.hollow]} />
                {stem && <View style={[styles.stem, stemUp ? styles.up : styles.down]} />}
                {Array.from({ length: flags }, (_, flag) => <View key={flag}
                  style={[styles.flag, stemUp ? { top: -15 + flag * 5, left: 20 } : { top: 29 - flag * 5, left: 8 }]} />)}
                {Array.from({ length: dots }, (_, dot) => <View key={dot} style={[styles.dot, { left: 23 + dot * 5 }]} />)}
              </Pressable>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { backgroundColor: '#FFFCF3', borderRadius: 8 },
  line: { position: 'absolute', height: 1, left: 8, right: 10, backgroundColor: ink },
  clef: { position: 'absolute', left: 11, fontSize: 37, color: ink },
  barline: { position: 'absolute', height: 41, width: 1, right: 10, backgroundColor: ink },
  ledger: { position: 'absolute', width: 20, height: 1, backgroundColor: ink },
  foreground: { zIndex: 1 },
  target: { position: 'absolute', width: 30, height: 24, borderRadius: 6 },
  selected: { backgroundColor: '#D7EBB8' },
  head: { position: 'absolute', left: 9, top: 8, width: 12, height: 8, borderRadius: 6, borderWidth: 1.4, borderColor: ink, backgroundColor: ink, transform: [{ rotate: '-17deg' }] },
  hollow: { backgroundColor: '#FFFCF3' },
  stem: { position: 'absolute', height: 28, width: 1.4, backgroundColor: ink },
  up: { left: 19, bottom: 12 },
  down: { left: 9, top: 12 },
  flag: { position: 'absolute', width: 8, height: 6, borderTopWidth: 2, borderColor: ink, transform: [{ rotate: '34deg' }] },
  sharp: { position: 'absolute', left: 0, top: 3, fontSize: 15, lineHeight: 18, color: ink },
  dot: { position: 'absolute', top: 10, width: 3, height: 3, borderRadius: 2, backgroundColor: ink },
});
