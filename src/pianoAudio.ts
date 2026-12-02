import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { pianoSample, type PianoAudio, type VoiceChannel } from './pianoSamples';

type Voice = { player: AudioPlayer; revision: number; used: boolean; active: boolean };
const cachedVoiceLimit = 16;

export function createPianoAudio(): PianoAudio {
  const channels = { score: new Map<number, Voice>(), tap: new Map<number, Voice>() };

  function getVoice(midi: number, channel: VoiceChannel) {
    const bank = channels[channel];
    const existing = bank.get(midi);
    if (existing) {
      bank.delete(midi);
      bank.set(midi, existing);
      return existing;
    }
    if (bank.size >= cachedVoiceLimit) {
      const idle = [...bank].find(([, voice]) => !voice.active);
      if (idle) {
        const [key, voice] = idle;
        voice.revision++;
        voice.player.remove();
        bank.delete(key);
      }
    }
    const { asset, rate } = pianoSample(midi);
    const player = createAudioPlayer(asset);
    if (rate !== 1) {
      player.shouldCorrectPitch = false;
      player.setPlaybackRate(rate);
    }
    player.volume = channel === 'score' ? 0.65 : 0.85;
    const voice = { player, revision: 0, used: false, active: false };
    bank.set(midi, voice);
    return voice;
  }

  function stop(midi: number, channel: VoiceChannel) {
    const voice = channels[channel].get(midi);
    if (!voice?.active) return;
    voice.active = false;
    voice.revision++;
    voice.player.pause();
  }

  return {
    unlock() {
      void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' }).catch(console.warn);
    },
    prepare(notes) {
      let prepared = 0;
      for (const midi of notes) {
        getVoice(midi, 'score');
        if (++prepared >= cachedVoiceLimit) break;
      }
    },
    play(midi, channel) {
      const voice = getVoice(midi, channel);
      const revision = ++voice.revision;
      voice.active = true;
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
