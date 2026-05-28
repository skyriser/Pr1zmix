import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { freqData, pullAudioData, playing } from './audio.js';
import * as Rings   from './visualizers/rings.js';
import * as Terrain from './visualizers/terrain.js';
import * as Wave    from './visualizers/wave.js';

export const VISUALIZERS = [
  { id: 'wave',    label: 'WAVE',    mod: Wave },
  { id: 'terrain', label: 'TERRAIN', mod: Terrain },
  { id: 'rings',   label: 'RINGS',   mod: Rings },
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

// ── Post-processing ────────────────────────────────────────────────────────
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const bokehPass = new BokehPass(scene, camera, {
  focus: 4.5,
  aperture: 0.003,
  maxblur: 0.008,
});
composer.addPass(bokehPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(innerWidth, innerHeight),
  0.4,   // strength
  0.6,   // radius
  0.4,   // threshold
);
bloomPass.enabled = false;
composer.addPass(bloomPass);

const afterimagePass = new AfterimagePass(0.1); // 0=no trail, 1=infinite
afterimagePass.enabled = false;
composer.addPass(afterimagePass);

// Build all visualizers into the shared scene (initially hidden)
VISUALIZERS.forEach(v => {
  v.mod.build(scene);
  v.mod.setVisible(false);
});
VISUALIZERS[0].mod.setVisible(true);

export function switchTo(index) {
  VISUALIZERS[currentIndex].mod.setVisible(false);
  currentIndex = index;
  VISUALIZERS[currentIndex].mod.setVisible(true);
  applyBokehSettings();
}

export function currentVisualizerIndex() {
  return currentIndex;
}

function applyBokehSettings() {
  if (VISUALIZERS[currentIndex].id === 'wave') {
    bokehPass.enabled      = false;
    bloomPass.enabled      = true;
    afterimagePass.enabled = true;
  } else {
    bokehPass.enabled      = true;
    bloomPass.enabled      = false;
    afterimagePass.enabled = false;
    bokehPass.uniforms.focus.value    = 4.5;
    bokehPass.uniforms.aperture.value = 0.002;
    bokehPass.uniforms.maxblur.value  = 0.006;
  }
}
applyBokehSettings();

function updateCamera(energy) {
  if (VISUALIZERS[currentIndex].id === 'wave') {
    camera.position.set(0, 0, 2.5);
    camera.lookAt(0, 0, -1);
  } else {
    angle += 0.003 + energy * 0.01;
    camera.position.x = Math.sin(angle) * 0.8;
    camera.position.y = Math.sin(angle * 0.4) * 0.3;
    camera.position.z = 5 - energy * 1.2;
    camera.lookAt(0, 0, 0);
  }
}

export function renderFrame(t, energy, isPlaying) {
  VISUALIZERS[currentIndex].mod.update(t, energy, isPlaying);
  updateCamera(energy);
  composer.render();
  renderer.getContext().finish();
}

export function resizeRenderer(w, h) {
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, true);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = 75;
  camera.updateProjectionMatrix();
}

export function restoreRenderer() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, true);
  composer.setSize(innerWidth, innerHeight);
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
  updateCamera(energy);
  composer.render();
}

requestAnimationFrame(animate);

window.addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  Wave.onResize?.(innerWidth, innerHeight);
});
