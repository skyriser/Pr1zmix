import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { renderFrame, resizeRenderer, restoreRenderer, pauseAnimation, resumeAnimation } from './renderer.js';
import { audioBuffer } from './audio.js';

function buildAudioFrames(startSec, durationSec, fps) {
  const FFT = 2048;
  const totalFrames = Math.ceil(durationSec * fps);
  const samplesPerFrame = audioBuffer.sampleRate / fps;
  const channelData = audioBuffer.getChannelData(0);
  const startSample = Math.floor(startSec * audioBuffer.sampleRate);
  const BINS = FFT / 2;
  const frames = [];

  for (let f = 0; f < totalFrames; f++) {
    const offset = startSample + Math.floor(f * samplesPerFrame);
    const freqSnap = new Uint8Array(BINS);
    const waveSnap = new Uint8Array(FFT);

    for (let i = 0; i < FFT; i++) {
      const s = offset + i < channelData.length ? channelData[offset + i] : 0;
      waveSnap[i] = Math.round((s + 1) * 127.5);
    }

    const bandSize = Math.max(1, Math.floor(FFT / BINS));
    for (let b = 0; b < BINS; b++) {
      let sum = 0;
      for (let i = 0; i < bandSize; i++) {
        const s = offset + b * bandSize + i < channelData.length
          ? channelData[offset + b * bandSize + i] : 0;
        sum += s * s;
      }
      freqSnap[b] = Math.min(255, Math.round(Math.sqrt(sum / bandSize) * 600));
    }

    let rms = 0;
    for (let i = 0; i < FFT; i++) {
      const s = offset + i < channelData.length ? channelData[offset + i] : 0;
      rms += s * s;
    }
    frames.push({ freqSnap, waveSnap, energy: Math.min(1, Math.sqrt(rms / FFT) * 4) });
  }
  return frames;
}

async function encodeAudio(muxer, startSec, durationSec) {
  const sampleRate = audioBuffer.sampleRate;
  const numChannels = audioBuffer.numberOfChannels;
  const startSample = Math.floor(startSec * sampleRate);
  const totalSamples = Math.floor(durationSec * sampleRate);
  const chunkSize = 4096;

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (e) => { throw e; },
  });

  audioEncoder.configure({
    codec: 'mp4a.40.2', // AAC-LC
    sampleRate,
    numberOfChannels: numChannels,
    bitrate: 192_000,
  });

  for (let offset = 0; offset < totalSamples; offset += chunkSize) {
    const count = Math.min(chunkSize, totalSamples - offset);
    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: count,
      numberOfChannels: numChannels,
      timestamp: Math.round((offset / sampleRate) * 1_000_000),
      data: (() => {
        const buf = new Float32Array(count * numChannels);
        for (let ch = 0; ch < numChannels; ch++) {
          const src = audioBuffer.getChannelData(ch);
          buf.set(src.subarray(startSample + offset, startSample + offset + count), ch * count);
        }
        return buf;
      })(),
    });
    audioEncoder.encode(audioData);
    audioData.close();
  }

  await audioEncoder.flush();
  audioEncoder.close();
}

export async function exportVideo({ width, height, fps, durationSec, startSec, onProgress }) {
  if (!('VideoEncoder' in window) || !('AudioEncoder' in window)) {
    throw new Error('WebCodecs not supported. Use Chrome 94+.');
  }

  const totalFrames = Math.ceil(durationSec * fps);

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height },
    audio: { codec: 'aac', sampleRate: audioBuffer.sampleRate, numberOfChannels: audioBuffer.numberOfChannels },
    fastStart: 'in-memory',
  });

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { throw e; },
  });

  videoEncoder.configure({
    codec: 'avc1.640028',
    width,
    height,
    bitrate: width >= 1920 ? 8_000_000 : 4_000_000,
    framerate: fps,
  });

  onProgress?.(0, 'Analyzing audio…');
  const audioFrames = buildAudioFrames(startSec, durationSec, fps);

  pauseAnimation();
  resizeRenderer(width, height);

  const canvas = document.getElementById('canvas');
  const proxy = document.createElement('canvas');
  proxy.width  = width;
  proxy.height = height;
  const ctx2d = proxy.getContext('2d');

  onProgress?.(0, 'Rendering…');
  let loudness = 0;

  const { freqData, waveData } = await import('./audio.js');

  for (let f = 0; f < totalFrames; f++) {
    const { freqSnap, waveSnap, energy } = audioFrames[f];
    freqData.set(freqSnap);
    waveData.set(waveSnap);

    loudness += (energy - loudness) * 0.1;
    const t = (startSec + f / fps) * 1000;
    renderFrame(t, loudness, true);

    ctx2d.clearRect(0, 0, width, height);
    ctx2d.drawImage(canvas, 0, 0);

    const timestamp = Math.round(f * (1_000_000 / fps));
    const frame = new VideoFrame(proxy, { timestamp, duration: Math.round(1_000_000 / fps) });
    videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
    frame.close();

    onProgress?.((f + 1) / totalFrames * 0.8, `Rendering… ${f + 1} / ${totalFrames}`);
    await new Promise(r => setTimeout(r, 0));
  }

  restoreRenderer();
  resumeAnimation();

  onProgress?.(0.85, 'Encoding video…');
  await videoEncoder.flush();
  videoEncoder.close();

  onProgress?.(0.9, 'Encoding audio…');
  await encodeAudio(muxer, startSec, durationSec);

  onProgress?.(0.97, 'Muxing…');
  muxer.finalize();

  const { buffer } = muxer.target;
  onProgress?.(1, 'Done');
  return URL.createObjectURL(new Blob([buffer], { type: 'video/mp4' }));
}
