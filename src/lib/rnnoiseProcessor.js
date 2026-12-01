import rnnoiseWorkletUrl from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';
import rnnoiseWasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import rnnoiseSimdWasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';
import {
  RnnoiseWorkletNode,
  loadRnnoise,
} from '@sapphi-red/web-noise-suppressor';

let wasmPromise = null;

function loadWasm() {
  if (!wasmPromise) {
    wasmPromise = loadRnnoise({
      url: rnnoiseWasmUrl,
      simdUrl: rnnoiseSimdWasmUrl,
    });
  }
  return wasmPromise;
}

/**
 * LiveKit TrackProcessor с RNNoise. Обрабатывает микрофон в AudioWorklet,
 * не блокируя основной поток и не отправляя сырой шум собеседникам.
 */
class RnnoiseProcessor {
  constructor() {
    this.name = 'rnnoise';
    this.processedTrack = undefined;
    this.source = null;
    this.node = null;
    this.destination = null;
    this.moduleLoaded = false;
  }

  async init({ audioContext, track }) {
    if (!audioContext?.audioWorklet) {
      throw new Error('AudioWorklet недоступен в этом браузере');
    }
    if (!this.moduleLoaded) {
      await audioContext.audioWorklet.addModule(rnnoiseWorkletUrl);
      this.moduleLoaded = true;
    }
    const wasmBinary = await loadWasm();
    const source = audioContext.createMediaStreamSource(new MediaStream([track]));
    const node = new RnnoiseWorkletNode(audioContext, {
      maxChannels: 1,
      wasmBinary,
    });
    const destination = audioContext.createMediaStreamDestination();
    destination.channelCount = 2;
    destination.channelCountMode = 'explicit';
    destination.channelInterpretation = 'speakers';

    // RNNoise обрабатывает моно. Дублируем результат в оба канала,
    // иначе часть собеседников слышит голос только в левом наушнике.
    const merger = audioContext.createChannelMerger(2);
    const gain = audioContext.createGain();
    gain.gain.value = 1.25;
    source.connect(node);
    node.connect(merger, 0, 0);
    node.connect(merger, 0, 1);
    merger.connect(gain);
    gain.connect(destination);
    this.source = source;
    this.node = node;
    this.merger = merger;
    this.gain = gain;
    this.destination = destination;
    this.processedTrack = destination.stream.getAudioTracks()[0];
  }

  async restart(options) {
    await this.destroy();
    await this.init(options);
  }

  async destroy() {
    try {
      this.node?.destroy?.();
    } catch {
      // Узел уже остановлен.
    }
    try {
      this.source?.disconnect();
      this.merger?.disconnect();
      this.gain?.disconnect();
    } catch {
      // Источник уже отключён.
    }
    try {
      this.processedTrack?.stop();
    } catch {
      // Дорожка уже остановлена.
    }
    this.processedTrack = undefined;
    this.source = null;
    this.node = null;
    this.merger = null;
    this.gain = null;
    this.destination = null;
  }
}

export function createRnnoiseProcessor() {
  return new RnnoiseProcessor();
}
