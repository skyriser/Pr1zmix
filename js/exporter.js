import { renderFrame, resizeRenderer, restoreRenderer } from './renderer.js';
import { freqData, waveData, audioBuffer } from './audio.js';

const FFMPEG_CDN = 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/index.js';
const FFMPEG_CORE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.js';

let ffmpeg = null;

async function loadFFmpeg() {
  if (ffmpeg) return ffmpeg;
  const { FFmpeg } = await import(FFMPEG_CDN);
  ffmpeg = new FFmpeg();
  await ffmpeg.load({ coreURL: FFMPEG_CORE });
  return ffmpeg;
}

// Decode audio buffer into per-frame freq/wave snapshots offline
function buildAudioFrames(startSec, durationSec, fps) {
  const totalFrames = Math.ceil(durationSec * fps);
  const FFT = 2048;
  const ctx = new OfflineAudioContext(
    audioBuffer.numberOfChannels,
    Math.ceil((startSec + durationSec) * audioBuffer.sampleRate),
    audioBuffer.sampleRate
  );

  const src = ctx.createBufferSource();
  src.buffer = audioBuffer;

  const analyserFreq = ctx.createAnalyser();
  analyserFreq.fftSize = FFT;
  analyserFreq.smoothingTimeConstant = 0.8;

  const analyserWave = ctx.createAnalyser();
  analyserWave.fftSize = FFT;
  analyserWave.smoothingTimeConstant = 0.5;

  src.connect(analyserWave);
  analyserWave.connect(analyserFreq);
  analyserFreq.connect(ctx.destination);
  src.start(0, startSec);

  // We can't snapshot analyser mid-render in OfflineAudioContext easily,
  // so we compute energy directly from the decoded PCM per-frame window.
  const frames = [];
  const samplesPerFrame = audioBuffer.sampleRate / fps;
  const channelData = audioBuffer.getChannelData(0);
  const startSample = Math.floor(startSec * audioBuffer.sampleRate);

  for (let f = 0; f < totalFrames; f++) {
    const offset = startSample + Math.floor(f * samplesPerFrame);
    const end = Math.min(offset + FFT, channelData.length);

    // Frequency approximation: compute magnitude spectrum via manual DFT
    // on a small subset of bins (fast enough for 128 bins)
    const BINS = FFT / 2;
    const freqSnap = new Uint8Array(BINS);
    const waveSnap = new Uint8Array(FFT);

    // Waveform
    for (let i = 0; i < FFT; i++) {
      const s = offset + i < channelData.length ? channelData[offset + i] : 0;
      waveSnap[i] = Math.round((s + 1) * 127.5);
    }

    // Energy from RMS
    let rms = 0;
    for (let i = 0; i < FFT; i++) {
      const s = offset + i < channelData.length ? channelData[offset + i] : 0;
      rms += s * s;
    }
    rms = Math.sqrt(rms / FFT);

    // Simple freq approximation: band-split RMS
    const bandSize = Math.floor(FFT / BINS);
    for (let b = 0; b < BINS; b++) {
      let bRms = 0;
      for (let i = 0; i < bandSize; i++) {
        const s = offset + b * bandSize + i < channelData.length
          ? channelData[offset + b * bandSize + i] : 0;
        bRms += s * s;
      }
      // scale to 0-255 with boost
      freqSnap[b] = Math.min(255, Math.round(Math.sqrt(bRms / bandSize) * 600));
    }

    frames.push({ freqSnap, waveSnap, energy: Math.min(1, rms * 4) });
  }
  return frames;
}

function injectAudioData(freqSnap, waveSnap) {
  freqData.set(freqSnap);
  waveData.set(waveSnap);
}

export async function exportVideo({ width, height, fps, durationSec, startSec, onProgress }) {
  const totalFrames = Math.ceil(durationSec * fps);

  onProgress?.(0, 'Loading FFmpeg…');
  const ff = await loadFFmpeg();

  onProgress?.(0, 'Analyzing audio…');
  const audioFrames = buildAudioFrames(startSec, durationSec, fps);

  resizeRenderer(width, height);

  const canvas = document.getElementById('canvas');

  onProgress?.(0, 'Rendering frames…');

  let loudness = 0;
  for (let f = 0; f < totalFrames; f++) {
    const { freqSnap, waveSnap, energy } = audioFrames[f];
    injectAudioData(freqSnap, waveSnap);

    // Smooth loudness same as live renderer
    loudness += (energy - loudness) * 0.1;

    const t = (startSec + f / fps) * 1000; // ms, matches animate(t)
    renderFrame(t, loudness, true);

    // Capture frame as PNG
    const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
    const ab = await blob.arrayBuffer();
    const fname = `frame${String(f).padStart(6, '0')}.png`;
    await ff.writeFile(fname, new Uint8Array(ab));

    onProgress?.((f + 1) / totalFrames * 0.8, `Rendering frames… ${f + 1}/${totalFrames}`);

    // yield to keep UI responsive
    await new Promise(r => setTimeout(r, 0));
  }

  restoreRenderer();

  onProgress?.(0.85, 'Encoding mp4…');

  await ff.exec([
    '-framerate', String(fps),
    '-i', 'frame%06d.png',
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', '18',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    'output.mp4',
  ]);

  onProgress?.(0.97, 'Packaging…');

  const data = await ff.readFile('output.mp4');
  const url = URL.createObjectURL(new Blob([data.buffer], { type: 'video/mp4' }));

  // Clean up ffmpeg virtual FS
  for (let f = 0; f < totalFrames; f++) {
    await ff.deleteFile(`frame${String(f).padStart(6, '0')}.png`);
  }
  await ff.deleteFile('output.mp4');

  onProgress?.(1, 'Done');
  return url;
}
