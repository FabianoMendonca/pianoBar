import { Asset } from 'expo-asset';
import { pianoSample, type PianoAudio, type VoiceChannel } from './pianoSamples';

type Voice = { node: AudioBufferSourceNode; gain: GainNode };

export function createPianoAudio(): PianoAudio {
  const channels = {
    score: new Map<number, { voice?: Voice }>(),
    tap: new Map<number, { voice?: Voice }>(),
  };
  const buffers = new Map<number, Promise<AudioBuffer>>();
  let context: AudioContext | undefined;

  function load(midi: number, audio: AudioContext) {
    const { asset } = pianoSample(midi);
    const cached = buffers.get(asset);
    if (cached) return cached;
    const uri = Asset.fromModule(asset).uri;
    const pending = fetch(uri).then((response) => {
      if (!response.ok) throw new Error(`Could not load piano key ${midi}`);
      return response.arrayBuffer();
    }).then((bytes) => audio.decodeAudioData(bytes)).catch((error: unknown) => {
      if (buffers.get(asset) === pending) buffers.delete(asset);
      throw error;
    });
    buffers.set(asset, pending);
    return pending;
  }

  function stop(midi: number, channel: VoiceChannel) {
    const entry = channels[channel].get(midi);
    channels[channel].delete(midi);
    if (entry?.voice && context) {
      const { node, gain } = entry.voice;
      const now = context.currentTime;
      gain.gain.setTargetAtTime(0, now, 0.008);
      node.stop(now + 0.04);
    }
  }

  function stopAll(channel: VoiceChannel) {
    for (const midi of channels[channel].keys()) stop(midi, channel);
  }

  return {
    unlock() {
      context ??= new AudioContext();
      if (context.state !== 'running') void context.resume().catch(console.warn);
    },
    prepare(notes) {
      const audio = context;
      if (!audio) return;
      for (const midi of notes) void load(midi, audio).catch(console.warn);
    },
    play(midi, channel) {
      const audio = context;
      if (!audio) return;
      stop(midi, channel);
      const entry: { voice?: Voice } = {};
      channels[channel].set(midi, entry);
      void load(midi, audio).then((buffer) => {
        if (channels[channel].get(midi) !== entry) return;
        const node = audio.createBufferSource();
        const gain = audio.createGain();
        gain.gain.value = channel === 'score' ? 0.65 : 0.85;
        node.buffer = buffer;
        node.playbackRate.value = pianoSample(midi).rate;
        node.connect(gain).connect(audio.destination);
        node.onended = () => {
          if (channels[channel].get(midi) === entry) channels[channel].delete(midi);
          node.disconnect();
          gain.disconnect();
        };
        entry.voice = { node, gain };
        node.start();
      }).catch(console.warn);
    },
    stop,
    stopAll,
    dispose() {
      stopAll('score');
      stopAll('tap');
      if (context) void context.close().catch(console.warn);
      context = undefined;
      buffers.clear();
    },
  };
}
