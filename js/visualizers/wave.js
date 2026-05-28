import * as THREE from 'three';
import { waveData } from '../audio.js';

const H_SEGMENTS  = 1024;
const SCROLL_RATE = 3;   // columns advanced per frame

const history = new Float32Array(H_SEGMENTS);
let writeHead = 0;

let group, mesh;

export function build(scene) {
  group = new THREE.Group();
  scene.add(group);

  // Each column = 2 triangles (quad): top vertex + bottom vertex
  // Total vertices: H_SEGMENTS * 2
  const positions = new Float32Array(H_SEGMENTS * 2 * 3);
  const indices = [];

  for (let i = 0; i < H_SEGMENTS - 1; i++) {
    const a = i * 2;       // top left
    const b = i * 2 + 1;   // bottom left
    const c = (i + 1) * 2; // top right
    const d = (i + 1) * 2 + 1; // bottom right
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);

  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
  });

  mesh = new THREE.Mesh(geo, mat);
  group.add(mesh);
}

export function update(t, energy, isPlaying) {
  // Advance history by SCROLL_RATE columns per frame
  for (let c = 0; c < SCROLL_RATE; c++) {
    // Sample waveData at the write position
    const srcIdx = Math.floor((c / SCROLL_RATE) * waveData.length);
    history[writeHead] = isPlaying ? (waveData[srcIdx] / 128.0 - 1.0) : 0;
    writeHead = (writeHead + 1) % H_SEGMENTS;
  }

  const positions = mesh.geometry.attributes.position.array;
  const W = 10.0;
  const Z_DEPTH = 14.0; // right edge pushed back, left edge pulled forward
  const ampScale = 2.2 + energy * 2.0;
  const minHeight = 0.004;

  for (let i = 0; i < H_SEGMENTS; i++) {
    const histIdx = (writeHead + i) % H_SEGMENTS;
    const t01 = i / (H_SEGMENTS - 1); // 0 = oldest/left, 1 = newest/right
    const x = (t01 - 0.5) * W;
    const z = (1 - t01) * Z_DEPTH - Z_DEPTH * 0.5; // right=back, left=front
    const amp = Math.max(minHeight, Math.abs(history[histIdx])) * ampScale;

    // top vertex
    positions[i * 6]     = x;
    positions[i * 6 + 1] = amp;
    positions[i * 6 + 2] = z;
    // bottom vertex
    positions[i * 6 + 3] = x;
    positions[i * 6 + 4] = -amp;
    positions[i * 6 + 5] = z;
  }

  mesh.geometry.attributes.position.needsUpdate = true;
  mesh.geometry.computeBoundingSphere();

  // Rainbow cycle: full hue rotation every 10 seconds
  const hue = (t / 10000) % 1;
  mesh.material.color.setHSL(hue, 1.0, 0.6 + energy * 0.2);
  mesh.material.opacity = 0.9;
}

export function setVisible(v) {
  if (group) group.visible = v;
}
