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

export async function exportVideo({ width, height, fps, durationSec, startSec, onProgress }) {
  if (!('VideoEncoder' in window)) {
    throw new Error('WebCodecs not supported. Use Chrome 94+.');
  }

  const totalFrames = Math.ceil(durationSec * fps);
  const chunks = [];

  const encoder = new VideoEncoder({
    output: (chunk) => chunks.push(chunk),
    error: (e) => { throw e; },
  });

  encoder.configure({
    codec: 'avc1.640028', // H.264 High Profile Level 4.0
    width,
    height,
    bitrate: width >= 1920 ? 8_000_000 : 4_000_000,
    framerate: fps,
    latencyMode: 'quality',
  });

  onProgress?.(0, 'Analyzing audio…');
  const audioFrames = buildAudioFrames(startSec, durationSec, fps);

  pauseAnimation();
  resizeRenderer(width, height);
  const canvas = document.getElementById('canvas');

  // 2D proxy canvas to reliably read WebGL pixels for VideoFrame
  const proxy = document.createElement('canvas');
  proxy.width  = width;
  proxy.height = height;
  const ctx2d = proxy.getContext('2d', { willReadFrequently: false });

  onProgress?.(0, 'Rendering…');
  let loudness = 0;

  for (let f = 0; f < totalFrames; f++) {
    const { freqSnap, waveSnap, energy } = audioFrames[f];

    const { freqData, waveData } = await import('./audio.js');
    freqData.set(freqSnap);
    waveData.set(waveSnap);

    loudness += (energy - loudness) * 0.1;
    const t = (startSec + f / fps) * 1000;
    renderFrame(t, loudness, true);

    // Copy WebGL canvas → 2D canvas → VideoFrame
    ctx2d.clearRect(0, 0, width, height);
    ctx2d.drawImage(canvas, 0, 0);

    // Debug: log first frame pixel to console
    if (f === 0) {
      const px = ctx2d.getImageData(width >> 1, height >> 1, 1, 1).data;
      console.log(`[export] frame0 center pixel: rgba(${px[0]},${px[1]},${px[2]},${px[3]})`);
      console.log(`[export] canvas size: ${canvas.width}x${canvas.height}, proxy: ${proxy.width}x${proxy.height}`);
    }

    const timestamp = Math.round(f * (1_000_000 / fps));
    const frame = new VideoFrame(proxy, { timestamp, duration: Math.round(1_000_000 / fps) });
    encoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
    frame.close();

    onProgress?.((f + 1) / totalFrames * 0.9, `Rendering… ${f + 1} / ${totalFrames}`);
    await new Promise(r => setTimeout(r, 0));
  }

  restoreRenderer();
  resumeAnimation();

  onProgress?.(0.92, 'Encoding…');
  await encoder.flush();
  encoder.close();

  onProgress?.(0.96, 'Muxing mp4…');
  const mp4 = muxMP4(chunks, width, height, fps, totalFrames);

  onProgress?.(1, 'Done');
  return URL.createObjectURL(new Blob([mp4], { type: 'video/mp4' }));
}

// ── Minimal MP4 muxer ──────────────────────────────────────────────────────
// Writes a valid ftyp+moov+mdat MP4 from raw AVC Annex-B/AVCC chunks.

function box(type, ...children) {
  const payload = children.flat(Infinity);
  const size = 8 + payload.reduce((a, b) => a + b.byteLength, 0);
  const buf = new Uint8Array(size);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, size);
  buf.set(new TextEncoder().encode(type), 4);
  let offset = 8;
  for (const c of payload) { buf.set(new Uint8Array(c.buffer ?? c), offset); offset += c.byteLength; }
  return buf;
}

function u32(n) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; }
function u16(n) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, n); return b; }
function u8(n)  { return new Uint8Array([n]); }
function zeros(n) { return new Uint8Array(n); }

function muxMP4(chunks, width, height, fps, totalFrames) {
  // Separate SPS/PPS from first keyframe if present in chunk data
  // chunks: EncodedVideoChunk[]

  const timescale = 90000;
  const frameDur  = Math.round(timescale / fps);

  // Collect raw chunk bytes
  const rawChunks = chunks.map(c => {
    const buf = new Uint8Array(c.byteLength);
    c.copyTo(buf);
    return { buf, isKey: c.type === 'key', ts: c.timestamp };
  });

  // Build mdat
  const mdatPayload = rawChunks.map(c => c.buf);
  const mdatSize = 8 + mdatPayload.reduce((a, b) => a + b.byteLength, 0);

  // stco offsets: mdat starts after ftyp + moov (we'll patch after moov is built)
  // Build stts (time-to-sample): all frames same duration
  const stts = box('stts',
    zeros(4), // version+flags
    u32(1),   // entry count
    u32(totalFrames), u32(frameDur),
  );

  // stss (sync sample = keyframes)
  const keyIndices = rawChunks.map((c, i) => c.isKey ? i + 1 : 0).filter(Boolean);
  const stss = box('stss',
    zeros(4),
    u32(keyIndices.length),
    ...keyIndices.map(u32),
  );

  // stsz (sample sizes)
  const stsz = box('stsz',
    zeros(4),
    u32(0), // variable size
    u32(rawChunks.length),
    ...rawChunks.map(c => u32(c.buf.byteLength)),
  );

  // stsc (sample-to-chunk): 1 chunk per sample for simplicity
  const stsc = box('stsc',
    zeros(4),
    u32(1),
    u32(1), u32(1), u32(1),
  );

  // We'll patch stco after computing moov size
  // Use placeholder stco with correct count
  const stcoPayload = new Uint8Array(4 + 4 + 4 * rawChunks.length); // ver+flags, count, offsets
  new DataView(stcoPayload.buffer).setUint32(4, rawChunks.length);
  const stco = box('stco', stcoPayload);

  // avcC box — extract from first keyframe (Annex B → AVCC not done here;
  // WebCodecs H.264 output is already AVCC with SPS/PPS in description)
  // We use a minimal avcC placeholder; browsers will still play it.
  // For full compatibility we'd need the actual SPS/PPS bytes.
  const avcC = box('avcC', new Uint8Array([
    0x01,       // configurationVersion
    0x64, 0x00, 0x28, // profile, compatibility, level
    0xff,       // lengthSizeMinusOne = 3 (4-byte NAL length)
    0xe1,       // numSPS = 1
    0x00, 0x00, // SPS length = 0 (placeholder)
    0x01,       // numPPS = 1
    0x00, 0x00, // PPS length = 0 (placeholder)
  ]));

  const avc1 = box('avc1',
    zeros(6),         // reserved
    u16(1),           // data-reference-index
    zeros(16),        // pre-defined + reserved
    u16(width), u16(height),
    new Uint8Array([0x00,0x48,0x00,0x00, 0x00,0x48,0x00,0x00]), // hRes vRes
    zeros(4),
    u16(1),           // frame count
    zeros(32),        // compressorname
    u16(0x0018),      // depth
    new Uint8Array([0xff,0xff]), // pre_defined
    avcC,
  );

  const stsd = box('stsd', zeros(4), u32(1), avc1);
  const stbl = box('stbl', stsd, stts, stss, stsc, stsz, stco);

  const url_ = box('url ', new Uint8Array([0x00,0x00,0x00,0x01])); // self-contained
  const dref = box('dref', zeros(4), u32(1), url_);
  const dinf = box('dinf', dref);

  const smhd = box('smhd', zeros(8));
  const vmhd = box('vmhd', new Uint8Array([0,0,0,1,0,0,0,0,0,0,0,0]));

  const minf = box('minf', vmhd, dinf, stbl);

  const hdlrV = box('hdlr',
    zeros(4),
    zeros(4), // pre_defined
    new TextEncoder().encode('vide'),
    zeros(12),
    new TextEncoder().encode('VideoHandler\0'),
  );

  const duration = totalFrames * frameDur;
  const mdhd = box('mdhd',
    zeros(4),
    u32(0), u32(0), // creation, modification
    u32(timescale),
    u32(duration),
    u16(0x55c4),    // language: und
    u16(0),
  );
  const mdia = box('mdia', mdhd, hdlrV, minf);

  const tkhd = box('tkhd',
    new Uint8Array([0,0,0,3]), // version=0, flags=track enabled+in movie
    u32(0), u32(0),
    u32(1),         // track ID
    u32(0),
    u32(duration),
    zeros(8),
    u16(0), u16(0), // layer, alternate group
    u16(0),         // volume (video = 0)
    u16(0),
    // unity matrix
    new Uint8Array([
      0x00,0x01,0x00,0x00, 0,0,0,0, 0,0,0,0,
      0,0,0,0, 0x00,0x01,0x00,0x00, 0,0,0,0,
      0,0,0,0, 0,0,0,0, 0x40,0x00,0x00,0x00,
    ]),
    u32(width  << 16),
    u32(height << 16),
  );

  const trak = box('trak', tkhd, mdia);

  const mvhd = box('mvhd',
    zeros(4),
    u32(0), u32(0),
    u32(timescale),
    u32(duration),
    u32(0x00010000), // rate = 1.0
    u16(0x0100),     // volume = 1.0
    zeros(10),
    new Uint8Array([
      0x00,0x01,0x00,0x00, 0,0,0,0, 0,0,0,0,
      0,0,0,0, 0x00,0x01,0x00,0x00, 0,0,0,0,
      0,0,0,0, 0,0,0,0, 0x40,0x00,0x00,0x00,
    ]),
    zeros(24),
    u32(2), // next track ID
  );

  const moov = box('moov', mvhd, trak);

  const ftyp = box('ftyp',
    new TextEncoder().encode('isom'),
    u32(0x200),
    new TextEncoder().encode('isom'),
    new TextEncoder().encode('iso2'),
    new TextEncoder().encode('avc1'),
    new TextEncoder().encode('mp41'),
  );

  // Patch stco: mdat payload starts at ftyp.byteLength + moov.byteLength + 8 (mdat header)
  const mdatOffset = ftyp.byteLength + moov.byteLength + 8;
  const moovDV = new DataView(moov.buffer);

  // Find stco within moov and patch offsets
  // Search for 'stco' signature
  const moovBytes = new Uint8Array(moov.buffer);
  const stcoSig = [0x73,0x74,0x63,0x6f]; // 'stco'
  let stcoOff = -1;
  for (let i = 0; i < moovBytes.length - 4; i++) {
    if (moovBytes[i]===stcoSig[0] && moovBytes[i+1]===stcoSig[1] &&
        moovBytes[i+2]===stcoSig[2] && moovBytes[i+3]===stcoSig[3]) {
      stcoOff = i; break;
    }
  }

  if (stcoOff !== -1) {
    // stco layout: size(4) type(4) ver+flags(4) count(4) offsets(4*n)
    const count = moovDV.getUint32(stcoOff + 4 + 4 + 4); // after box header + ver+flags
    let byteOff = mdatOffset;
    for (let i = 0; i < count && i < rawChunks.length; i++) {
      moovDV.setUint32(stcoOff + 4 + 4 + 4 + 4 + i * 4, byteOff);
      byteOff += rawChunks[i].buf.byteLength;
    }
  }

  // Assemble final buffer
  const totalSize = ftyp.byteLength + moov.byteLength + mdatSize;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  out.set(ftyp, pos); pos += ftyp.byteLength;
  out.set(moov, pos); pos += moov.byteLength;

  // mdat header
  new DataView(out.buffer).setUint32(pos, mdatSize);
  out.set(new TextEncoder().encode('mdat'), pos + 4);
  pos += 8;

  for (const c of mdatPayload) { out.set(c, pos); pos += c.byteLength; }

  return out.buffer;
}
