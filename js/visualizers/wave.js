import * as THREE from 'three';
import { waveData, freqData } from '../audio.js';

const LINE_COUNT  = 7;     // number of stacked wave lines
const H_SEGMENTS  = 512;   // horizontal resolution per line
const HISTORY_LEN = H_SEGMENTS;

// Per-line circular history of waveform samples
const histories = Array.from({ length: LINE_COUNT }, () => new Float32Array(HISTORY_LEN));
let writeHead = 0;

let group;
const lines = [];
const linePositions = [];

export function build(scene) {
  group = new THREE.Group();
  scene.add(group);

  for (let l = 0; l < LINE_COUNT; l++) {
    const positions = new Float32Array(H_SEGMENTS * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const hue = l / LINE_COUNT;
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color().setHSL(hue, 1, 0.6),
      transparent: true,
      opacity: 0.8 - l * 0.05,
    });

    const line = new THREE.Line(geo, mat);
    group.add(line);
    lines.push(line);
    linePositions.push(positions);
  }
}

export function update(t, energy, isPlaying) {
  // Push latest waveform samples into history (downsampled to H_SEGMENTS)
  const samplesPerColumn = Math.max(1, Math.floor(waveData.length / H_SEGMENTS));
  // We advance writeHead by 1 column per frame (scroll speed)
  const newSample = isPlaying
    ? (waveData[0] / 128.0 - 1.0)
    : Math.sin(t * 0.003) * 0.15;

  // Push multiple columns per frame for faster scroll feel
  const columnsPerFrame = 2;
  for (let c = 0; c < columnsPerFrame; c++) {
    const sampleIdx = Math.floor((c / columnsPerFrame) * waveData.length);
    const s = isPlaying ? (waveData[sampleIdx] / 128.0 - 1.0) : Math.sin(t * 0.003 + c) * 0.15;
    for (let l = 0; l < LINE_COUNT; l++) {
      // Each line samples at slightly different phase for spread
      const phaseShift = Math.floor((l / LINE_COUNT) * waveData.length);
      const idx = (sampleIdx + phaseShift) % waveData.length;
      histories[l][writeHead] = isPlaying ? (waveData[idx] / 128.0 - 1.0) : Math.sin(t * 0.003 + l) * 0.15;
    }
    writeHead = (writeHead + 1) % HISTORY_LEN;
  }

  const W = 9.0;  // total width
  const spreadY = 3.5; // vertical spread between lines

  for (let l = 0; l < LINE_COUNT; l++) {
    const pos = linePositions[l];
    const baseY = (l / (LINE_COUNT - 1) - 0.5) * spreadY;
    const ampScale = 0.4 + energy * 0.8;

    for (let i = 0; i < H_SEGMENTS; i++) {
      // Read history from oldest (left) to newest (right)
      const histIdx = (writeHead + i) % HISTORY_LEN;
      const x = (i / (H_SEGMENTS - 1) - 0.5) * W;
      const y = baseY + histories[l][histIdx] * ampScale;
      pos[i * 3]     = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = 0;
    }
    lines[l].geometry.attributes.position.needsUpdate = true;

    // Color shift with energy
    const hue = (l / LINE_COUNT + energy * 0.3 + t * 0.00005) % 1;
    lines[l].material.color.setHSL(hue, 1, 0.5 + energy * 0.3);
    lines[l].material.opacity = (0.5 + energy * 0.4) * (1 - l / LINE_COUNT * 0.3);
  }

  // Gentle camera tilt
  group.rotation.x = Math.sin(t * 0.0002) * 0.15;
  group.rotation.z = Math.sin(t * 0.00015) * 0.05;
}

export function setVisible(v) {
  if (group) group.visible = v;
}
