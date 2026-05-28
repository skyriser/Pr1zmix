import * as THREE from 'three';
import { freqData, pullAudioData, playing } from './audio.js';
import * as Rings     from './visualizers/rings.js';
import * as Bars      from './visualizers/bars.js';
import * as Particles from './visualizers/particles.js';
import * as Terrain   from './visualizers/terrain.js';

export const VISUALIZERS = [
  { id: 'terrain',   label: 'TERRAIN',   mod: Terrain },
  { id: 'rings',     label: 'RINGS',     mod: Rings },
  { id: 'bars',      label: 'BARS',      mod: Bars },
  { id: 'particles', label: 'PARTICLES', mod: Particles },
];

let currentIndex = 0;
let loudness = 0;
let angle = 0;
let animating = true;

const canvas = document.getElementById('canvas');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x000000, 0.04);

export const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1000);
camera.position.set(0, 0, 5);

// Build all visualizers into the shared scene (initially hidden)
VISUALIZERS.forEach(v => {
  v.mod.build(scene);
  v.mod.setVisible(false);
});

// Show first
VISUALIZERS[0].mod.setVisible(true);

export function switchTo(index) {
  VISUALIZERS[currentIndex].mod.setVisible(false);
  currentIndex = index;
  VISUALIZERS[currentIndex].mod.setVisible(true);
}

export function currentVisualizerIndex() {
  return currentIndex;
}

// Render a single frame at time t with given audio data injected externally.
// Used by the exporter for offline frame-by-frame rendering.
export function renderFrame(t, energy, isPlaying) {
  VISUALIZERS[currentIndex].mod.update(t, energy, isPlaying);

  angle += 0.003 + energy * 0.01;
  camera.position.x = Math.sin(angle) * 0.8;
  camera.position.y = Math.sin(angle * 0.4) * 0.3;
  camera.position.z = 5 - energy * 1.2;
  camera.lookAt(0, 0, 0);

  renderer.render(scene, camera);
  // Force GPU commands to complete before canvas is read for export
  renderer.getContext().finish();
}

export function resizeRenderer(w, h) {
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, true);
  camera.aspect = w / h;
  camera.fov = 75;
  camera.updateProjectionMatrix();
}

export function restoreRenderer() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, true);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = 60;
  camera.updateProjectionMatrix();
}

export function pauseAnimation() { animating = false; }
export function resumeAnimation() { animating = true; requestAnimationFrame(animate); }

function animate(t) {
  if (!animating) return;
  requestAnimationFrame(animate);

  const hasData = pullAudioData();
  let energy = 0;
  if (hasData) {
    let sum = 0;
    for (let i = 0; i < freqData.length; i++) sum += freqData[i];
    const raw = sum / freqData.length / 255;
    loudness += (raw - loudness) * 0.1;
    energy = loudness;
  } else {
    loudness += (0 - loudness) * 0.05;
    energy = loudness;
  }

  VISUALIZERS[currentIndex].mod.update(t, energy, playing);

  // Camera orbit
  angle += 0.003 + energy * 0.01;
  camera.position.x = Math.sin(angle) * 0.8;
  camera.position.y = Math.sin(angle * 0.4) * 0.3;
  camera.position.z = 5 - energy * 1.2;
  camera.lookAt(0, 0, 0);

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

window.addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});
