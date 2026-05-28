export const FFT = 2048;

let audioCtx, analyserFreq, analyserWave, sourceNode;
export let audioBuffer = null;
export let playing = false;

let startTime = 0;
export let pauseOffset = 0;

export const freqData = new Uint8Array(FFT / 2);
export const waveData = new Uint8Array(FFT);

let onEndedCallback = null;

export function onPlaybackEnded(fn) {
  onEndedCallback = fn;
}

function initAudio() {
  if (audioCtx) return;
  audioCtx = new AudioContext();

  analyserFreq = audioCtx.createAnalyser();
  analyserFreq.fftSize = FFT;
  analyserFreq.smoothingTimeConstant = 0.8;

  analyserWave = audioCtx.createAnalyser();
  analyserWave.fftSize = FFT;
  analyserWave.smoothingTimeConstant = 0.5;

  analyserFreq.connect(audioCtx.destination);
  analyserWave.connect(analyserFreq);
}

export async function loadAudio(arrayBuffer) {
  initAudio();
  if (sourceNode) { sourceNode.stop(); sourceNode.disconnect(); }
  audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
  playFrom(0);
}

export function playFrom(offset) {
  const prev = sourceNode;
  sourceNode = audioCtx.createBufferSource();
  sourceNode.buffer = audioBuffer;
  sourceNode.connect(analyserWave);
  if (prev) { prev.onended = null; try { prev.stop(); } catch (_) {} prev.disconnect(); }
  sourceNode.start(0, offset);
  startTime = audioCtx.currentTime - offset;
  pauseOffset = offset;
  playing = true;
  sourceNode.onended = () => {
    playing = false;
    pauseOffset = 0;
    onEndedCallback?.();
  };
}

export function togglePlayPause() {
  if (!audioBuffer) return;
  if (playing) {
    pauseOffset = currentTime();
    if (sourceNode) { sourceNode.onended = null; try { sourceNode.stop(); } catch (_) {} }
    playing = false;
    return 'paused';
  } else {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    playFrom(pauseOffset >= audioBuffer.duration ? 0 : pauseOffset);
    return 'playing';
  }
}

export function currentTime() {
  if (!audioBuffer) return 0;
  return playing
    ? Math.min(audioCtx.currentTime - startTime, audioBuffer.duration)
    : pauseOffset;
}

export function seek(ratio) {
  if (!audioBuffer) return;
  const seekTo = ratio * audioBuffer.duration;
  pauseOffset = seekTo;
  if (playing) playFrom(seekTo);
}

export function pullAudioData() {
  if (!analyserFreq || !playing) return false;
  analyserFreq.getByteFrequencyData(freqData);
  analyserWave.getByteTimeDomainData(waveData);
  return true;
}
