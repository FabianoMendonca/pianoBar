import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { maxImportBytes, readSongFile } from './importSong';
import type { Song } from './practice';
import type { LibraryFolder } from './libraryFolderTypes';

const songPrefix = 'pianobar.song.v1.';
const supportedFile = /\.(musicxml|mxl|mid|midi)$/i;

function fingerprint(bytes: Uint8Array) {
  let first = 2166136261;
  let second = 5381;
  for (const byte of bytes) {
    first = Math.imul(first ^ byte, 16777619);
    second = Math.imul(second, 33) ^ byte;
  }
  return `${bytes.length}:${first >>> 0}:${second >>> 0}`;
}

function identify(song: Omit<Song, 'id'>, hash: string): Omit<Song, 'id'> {
  return song.imported ? { ...song, imported: { ...song.imported, fingerprint: hash } } : song;
}

function readIdentified(name: string, bytes: Uint8Array) {
  const parsed = readSongFile(name, bytes);
  const hash = fingerprint(bytes);
  return { ...parsed, options: parsed.options.map((option) => ({
    ...option, convert: () => identify(option.convert(), hash),
  })) };
}

export async function pickSongFile() {
  const picked = await getDocumentAsync({
    type: Platform.OS === 'web' ? ['.musicxml', '.mxl', '.mid', '.midi'] : '*/*',
    base64: false,
    copyToCacheDirectory: true,
  });
  if (picked.canceled) return null;
  const asset = picked.assets[0];
  try {
    if (!supportedFile.test(asset.name)) {
      throw new Error('Escolha um arquivo .musicxml, .mxl, .mid ou .midi.');
    }
    if (asset.size !== undefined && asset.size > maxImportBytes) {
      throw new Error('Escolha um arquivo de até 8 MB.');
    }
    if (asset.file) {
      return readIdentified(asset.name, new Uint8Array(await asset.file.arrayBuffer()));
    }
    const file = new File(asset.uri);
    if (file.size > maxImportBytes) throw new Error('Escolha um arquivo de até 8 MB.');
    return readIdentified(asset.name, await file.bytes());
  } finally {
    if (asset.file) URL.revokeObjectURL(asset.uri);
    else {
      // DocumentPicker copied this file to the app cache.
      try { new File(asset.uri).delete(); } catch { /* Cache cleanup can be retried by the OS. */ }
    }
  }
}

export async function loadImportedSongs(): Promise<Song[]> {
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(songPrefix)).sort().reverse();
  if (!keys.length) return [];
  const entries = await AsyncStorage.multiGet(keys);
  return entries.flatMap(([, json]) => {
    if (json === null) return [];
    try {
      const song = JSON.parse(json) as Song;
      return song.imported && Array.isArray(song.notes) && song.notes.length ? [song] : [];
    } catch {
      return [];
    }
  });
}

export async function saveImportedSong(song: Omit<Song, 'id'>): Promise<Song> {
  const id = `${songPrefix}${Date.now()}.${Math.random().toString(36).slice(2)}`;
  const entry = { ...song, id };
  await AsyncStorage.setItem(id, JSON.stringify(entry));
  return entry;
}

export async function updateImportedSong(song: Song) {
  if (!song.imported || !song.id.startsWith(songPrefix)) {
    throw new Error('Apenas músicas importadas podem ser editadas.');
  }
  await AsyncStorage.setItem(song.id, JSON.stringify(song));
}

export async function scanLibraryFolder(folder: LibraryFolder, existing: readonly Song[], onSong: (song: Song) => void) {
  const known = new Set(existing.flatMap((song) => song.imported?.fingerprint ? [song.imported.fingerprint] : []));
  const files = await folder.files();
  const errors: string[] = [];
  let added = 0;
  let skipped = 0;
  let unsupported = 0;
  for (const file of files) {
    if (!supportedFile.test(file.name)) { unsupported++; continue; }
    try {
      if (file.size > maxImportBytes) throw new Error('arquivo acima de 8 MB');
      const bytes = await file.bytes();
      const hash = fingerprint(bytes);
      if (known.has(hash)) { skipped++; continue; }
      const { options } = readSongFile(file.name, bytes);
      const piano = options.filter((option) => /piano/i.test(option.label));
      const option = options.length === 1 ? options[0]
        : options.find((item) => item.label === 'Trilhas de piano juntas')
          ?? (piano.length === 1 ? piano[0] : options.find((item) => item.label === 'Todas as trilhas melódicas'));
      if (!option) throw new Error('há várias partes possíveis. Use Importar música para escolher uma');
      const converted = identify(option.convert(), hash);
      const legacy = existing.find((song) => song.imported && !song.imported.fingerprint
        && song.title === converted.title && song.artist === converted.artist && song.bpm === converted.bpm
        && song.imported.format === converted.imported?.format
        && song.imported.duration === converted.imported?.duration
        && JSON.stringify(song.imported.measureStarts) === JSON.stringify(converted.imported.measureStarts)
        && song.notes.length === converted.notes.length
        && song.notes.every((note, index) => {
          const other = converted.notes[index];
          return note.midi === other.midi && note.start === other.start && note.duration === other.duration;
        }));
      if (legacy?.imported) {
        const upgraded = { ...legacy, imported: { ...legacy.imported, fingerprint: hash } };
        await updateImportedSong(upgraded);
        onSong(upgraded);
        known.add(hash);
        skipped++;
        continue;
      }
      const entry = await saveImportedSong(converted);
      known.add(hash);
      added++;
      onSong(entry);
    } catch (error) {
      errors.push(`${file.name} — ${error instanceof Error ? error.message : 'falha na importação'}`);
    }
  }
  return { added, skipped, unsupported, errors };
}
