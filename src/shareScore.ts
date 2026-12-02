import { Directory, File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { exportMusicXml, scoreFilename } from './exportScore';
import type { Song } from './practice';

export async function shareScore(song: Song) {
  if (!await isAvailableAsync()) throw new Error('O compartilhamento de arquivos não está disponível neste aparelho.');
  const folder = new Directory(Paths.cache, `pianobar-export-${Date.now()}`);
  folder.create();
  const file = new File(folder, scoreFilename(song.title));
  file.create();
  file.write(exportMusicXml(song));
  await shareAsync(file.uri, { mimeType: 'application/vnd.recordare.musicxml+xml', UTI: 'org.musicxml.musicxml' });
}
