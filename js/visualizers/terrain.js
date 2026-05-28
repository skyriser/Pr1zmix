import * as THREE from 'three';
import { freqData, waveData } from '../audio.js';

const W = 80;
const H = 80;

let mesh, geo;
const posAttr = new Float32Array((W + 1) * (H + 1) * 3);

export function build(scene) {
  geo = new THREE.BufferGeometry();

  // Build flat grid positions
  let idx = 0;
  for (let j = 0; j <= H; j++) {
    for (let i = 0; i <= W; i++) {
      posAttr[idx++] = (i / W - 0.5) * 12;
      posAttr[idx++] = 0;
      posAttr[idx++] = (j / H - 0.5) * 12;
    }
  }

  // Build indices for grid mesh
  const indices = [];
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const a = j * (W + 1) + i;
      const b = a + 1;
      const c = a + (W + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(posAttr, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial({
    color: 0x00ffcc,
    wireframe: true,
    transparent: true,
    opacity: 0.6,
  });

  mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 4;
  mesh.position.y = -1.5;
  scene.add(mesh);
}

export function update(t, energy, isPlaying) {
  const posArr = geo.attributes.position.array;
  let idx = 0;

  for (let j = 0; j <= H; j++) {
    for (let i = 0; i <= W; i++) {
      const x = (i / W - 0.5) * 12;
      const z = (j / H - 0.5) * 12;

      const freqBin = Math.floor((i / W) * freqData.length * 0.5);
      const freqAmp = isPlaying ? (freqData[freqBin] / 255) : 0;

      const waveIdx = Math.floor((j / H) * waveData.length);
      const waveSample = isPlaying ? (waveData[waveIdx] / 128.0 - 1.0) : 0;

      const base = Math.sin(x * 0.5 + t * 0.001) * Math.cos(z * 0.5 + t * 0.0008) * 0.2;
      const y = base + freqAmp * 1.5 * Math.sin(i * 0.4 + t * 0.002) + waveSample * 0.5;

      posArr[idx + 1] = y;
      idx += 3;
    }
  }

  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();

  const hue = (t * 0.00003 + energy * 0.4) % 1;
  mesh.material.color.setHSL(hue, 1, 0.5 + energy * 0.3);
  mesh.material.opacity = 0.4 + energy * 0.4;

  mesh.rotation.y = t * 0.0002;
}

export function setVisible(v) {
  if (mesh) mesh.visible = v;
}
