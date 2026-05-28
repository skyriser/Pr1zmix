import * as THREE from 'three';
import { waveData } from '../audio.js';

const H_SEGMENTS  = 2048;
const HISTORY_LEN = H_SEGMENTS;

const history = new Float32Array(HISTORY_LEN);
let writeHead = 0;

let group, line;
const linePositions = new Float32Array(H_SEGMENTS * 3);

export function build(scene) {
  group = new THREE.Group();
  scene.add(group);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));

  const mat = new THREE.LineBasicMaterial({
    color: new THREE.Color().setHSL(0.55, 1.0, 0.85),
    transparent: false,
  });

  line = new THREE.Line(geo, mat);
  group.add(line);
}

export function update(t, energy, isPlaying) {
  // Advance history by waveData.length samples worth per frame (full waveform snapshot)
  const step = Math.max(1, Math.floor(waveData.length / 4));
  for (let i = 0; i < step; i++) {
    const s = isPlaying
      ? (waveData[Math.floor(i / step * waveData.length)] / 128.0 - 1.0)
      : Math.sin(t * 0.002 + i * 0.01) * 0.12;
    history[writeHead] = s;
    writeHead = (writeHead + 1) % HISTORY_LEN;
  }

  const W = 10.0;
  const ampScale = 1.8 + energy * 1.5;

  for (let i = 0; i < H_SEGMENTS; i++) {
    const histIdx = (writeHead + i) % HISTORY_LEN;
    linePositions[i * 3]     = (i / (H_SEGMENTS - 1) - 0.5) * W;
    linePositions[i * 3 + 1] = history[histIdx] * ampScale;
    linePositions[i * 3 + 2] = 0;
  }
  line.geometry.attributes.position.needsUpdate = true;

  const hue = (0.55 + energy * 0.15) % 1;
  line.material.color.setHSL(hue, 1.0, 0.75 + energy * 0.2);
}

export function setVisible(v) {
  if (group) group.visible = v;
}
