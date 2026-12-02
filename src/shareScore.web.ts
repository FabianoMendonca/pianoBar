import { exportMusicXml, scoreFilename } from './exportScore';
import type { Song } from './practice';

export async function shareScore(song: Song) {
  const blob = new Blob([exportMusicXml(song)], { type: 'application/vnd.recordare.musicxml+xml' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = scoreFilename(song.title);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
