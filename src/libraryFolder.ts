import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File } from 'expo-file-system';
import type { LibraryFolder } from './libraryFolderTypes';

const key = 'pianobar.library-folder.v1';

function fromDirectory(directory: Directory): LibraryFolder {
  return { name: directory.name, files: async () => directory.list().flatMap((item) =>
    item instanceof File ? [{ name: item.name, size: item.size, bytes: () => item.bytes() }] : []) };
}

export async function loadLibraryFolder() {
  const uri = await AsyncStorage.getItem(key);
  return uri ? fromDirectory(new Directory(uri)) : null;
}

export async function chooseLibraryFolder() {
  let directory: Directory;
  try { directory = await Directory.pickDirectoryAsync(); }
  catch (error) {
    if (error instanceof Error && /cancel/i.test(error.message)) return null;
    throw error;
  }
  await AsyncStorage.setItem(key, directory.uri);
  return fromDirectory(directory);
}
