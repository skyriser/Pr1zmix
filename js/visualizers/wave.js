import * as THREE from 'three';
import { waveData } from '../audio.js';

const H_SEGMENTS  = 1024;
const SCROLL_RATE = 1;   // columns advanced per frame (slow scroll)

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
    history[writeHead] = isPlaying
      ? (waveData[srcIdx] / 128.0 - 1.0)
      : Math.sin(t * 0.001 + writeHead * 0.05) * 0.08;
    writeHead = (writeHead + 1) % H_SEGMENTS;
  }

  const positions = mesh.geometry.attributes.position.array;
  const W = 10.0;
  const ampScale = 2.2 + energy * 2.0;
  const minHeight = 0.004; // minimum visible sliver even at silence

  for (let i = 0; i < H_SEGMENTS; i++) {
    const histIdx = (writeHead + i) % H_SEGMENTS;
    const x = (i / (H_SEGMENTS - 1) - 0.5) * W;
    const amp = Math.max(minHeight, Math.abs(history[histIdx])) * ampScale;

    // top vertex
    positions[i * 6]     = x;
    positions[i * 6 + 1] = amp;
    positions[i * 6 + 2] = 0;
    // bottom vertex
    positions[i * 6 + 3] = x;
    positions[i * 6 + 4] = -amp;
    positions[i * 6 + 5] = 0;
  }

  mesh.geometry.attributes.position.needsUpdate = true;
  mesh.geometry.computeBoundingSphere();

  // Color: cool blue-cyan shifting slightly with energy
  const hue = (0.55 + energy * 0.1) % 1;
  mesh.material.color.setHSL(hue, 0.9, 0.65 + energy * 0.2);
  mesh.material.opacity = 0.85 + energy * 0.1;
}

export function setVisible(v) {
  if (group) group.visible = v;
}
