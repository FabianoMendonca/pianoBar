import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { firstPianoKey, pianoSamples, type PianoAudio, type VoiceChannel } from './pianoSamples';

type Voice = { player: AudioPlayer; revision: number; used: boolean };

export function createPianoAudio(): PianoAudio {
  const channels = { score: new Map<number, Voice>(), tap: new Map<number, Voice>() };

  function getVoice(midi: number, channel: VoiceChannel) {
    const bank = channels[channel];
    const existing = bank.get(midi);
    if (existing) return existing;
    const player = createAudioPlayer(pianoSamples[midi - firstPianoKey]);
    player.volume = channel === 'score' ? 0.65 : 0.85;
    const voice = { player, revision: 0, used: false };
    bank.set(midi, voice);
    return voice;
  }

  function stop(midi: number, channel: VoiceChannel) {
    const voice = channels[channel].get(midi);
    if (!voice || !voice.used) return;
    voice.revision++;
    voice.player.pause();
  }

  return {
    unlock() {
      void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' }).catch(console.warn);
    },
    prepare(notes) {
      for (const midi of notes) getVoice(midi, 'score');
    },
    play(midi, channel) {
      const voice = getVoice(midi, channel);
      const revision = ++voice.revision;
      if (!voice.used) {
        voice.used = true;
        voice.player.play();
        return;
      }
      voice.player.pause();
      void voice.player.seekTo(0, 0, 0).then(() => {
        if (voice.revision === revision) voice.player.play();
      }).catch(console.warn);
    },
    stop,
    stopAll(channel) {
      for (const midi of channels[channel].keys()) stop(midi, channel);
    },
    dispose() {
      for (const bank of Object.values(channels)) {
        for (const voice of bank.values()) {
          voice.revision++;
          voice.player.remove();
        }
        bank.clear();
      }
    },
  };
}
