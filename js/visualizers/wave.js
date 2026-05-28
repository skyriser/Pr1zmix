import * as THREE from 'three';
import { waveData } from '../audio.js';

const H_SEGMENTS  = 1024;
const SCROLL_RATE = 2;

const history = new Float32Array(H_SEGMENTS);
let writeHead = 0;

let group, mesh, meshMirror;
const positionsMirror = new Float32Array(1024 * 2 * 3);
const colorsMirror    = new Float32Array(1024 * 2 * 3);

export function build(scene) {
  group = new THREE.Group();
  scene.add(group);

  const positions = new Float32Array(H_SEGMENTS * 2 * 3);
  const colors    = new Float32Array(H_SEGMENTS * 2 * 3);
  const indices   = [];

  for (let i = 0; i < H_SEGMENTS - 1; i++) {
    const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color',    new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
  });

  mesh = new THREE.Mesh(geo, mat);
  group.add(mesh);

  // Mirror: separate geometry with Y-flipped vertices
  const indicesM = [...indices];
  const geoM = new THREE.BufferGeometry();
  geoM.setAttribute('position', new THREE.BufferAttribute(positionsMirror, 3));
  geoM.setAttribute('color',    new THREE.BufferAttribute(colorsMirror, 3));
  geoM.setIndex(indicesM);
  const matM = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.25,
  });
  meshMirror = new THREE.Mesh(geoM, matM);
  group.add(meshMirror);
}

export function update(t, energy, isPlaying) {
  for (let c = 0; c < SCROLL_RATE; c++) {
    const srcIdx = Math.floor((c / SCROLL_RATE) * waveData.length);
    history[writeHead] = isPlaying ? (waveData[srcIdx] / 128.0 - 1.0) : 0;
    writeHead = (writeHead + 1) % H_SEGMENTS;
  }

  const positions = mesh.geometry.attributes.position.array;
  const colors    = mesh.geometry.attributes.color.array;
  const W = 10.0;
  const Z_DEPTH = 7.0;
  const ampScale = 2.2 + energy * 2.0;
  const minHeight = 0.004;
  const hue = (t / 10000) % 1;
  const col = new THREE.Color().setHSL(hue, 1.0, 0.65 + energy * 0.2);

  for (let i = 0; i < H_SEGMENTS; i++) {
    const histIdx = (writeHead + i) % H_SEGMENTS;
    const t01 = i / (H_SEGMENTS - 1);
    const x = (t01 - 0.5) * W;
    const z = (1 - t01) * Z_DEPTH - Z_DEPTH * 0.5;
    const amp = Math.max(minHeight, Math.abs(history[histIdx])) * ampScale;
    const alpha = Math.pow(1 - t01, 0.6);

    // main: top/bottom symmetric around Y=0
    positions[i * 6]     = x; positions[i * 6 + 1] =  amp; positions[i * 6 + 2] = z;
    positions[i * 6 + 3] = x; positions[i * 6 + 4] = -amp; positions[i * 6 + 5] = z;

    colors[i * 6]     = col.r * alpha; colors[i * 6 + 1] = col.g * alpha; colors[i * 6 + 2] = col.b * alpha;
    colors[i * 6 + 3] = col.r * alpha; colors[i * 6 + 4] = col.g * alpha; colors[i * 6 + 5] = col.b * alpha;

    // mirror: reflected below Y=-amp (bottom edge of main)
    const mirrorAlpha = alpha * 0.35;
    positionsMirror[i * 6]     = x; positionsMirror[i * 6 + 1] = -amp;       positionsMirror[i * 6 + 2] = z;
    positionsMirror[i * 6 + 3] = x; positionsMirror[i * 6 + 4] = -amp * 2.0; positionsMirror[i * 6 + 5] = z;

    colorsMirror[i * 6]     = col.r * mirrorAlpha; colorsMirror[i * 6 + 1] = col.g * mirrorAlpha; colorsMirror[i * 6 + 2] = col.b * mirrorAlpha;
    colorsMirror[i * 6 + 3] = 0; colorsMirror[i * 6 + 4] = 0; colorsMirror[i * 6 + 5] = 0; // fade to black at bottom
  }

  mesh.geometry.attributes.position.needsUpdate = true;
  mesh.geometry.attributes.color.needsUpdate    = true;
  meshMirror.geometry.attributes.position.needsUpdate = true;
  meshMirror.geometry.attributes.color.needsUpdate    = true;
}

export function setVisible(v) {
  if (group) group.visible = v;
}

export function onResize() {}
