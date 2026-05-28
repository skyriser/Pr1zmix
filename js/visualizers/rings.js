import * as THREE from 'three';
import { freqData, waveData } from '../audio.js';

const RING_POINTS = 256;
const RING_COUNT  = 40;
const BASE_RADIUS = 1.2;
const RING_SPACING = 0.18;

let rings = [];
let ringPositions = [];
let particles, partGeo, partBase;
const PART_COUNT = 800;

export function build(scene) {
  rings = [];
  ringPositions = [];

  for (let r = 0; r < RING_COUNT; r++) {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(RING_POINTS * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ringPositions.push(positions);

    const hue = (r / RING_COUNT) * 0.6 + 0.55;
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color().setHSL(hue, 1, 0.65),
      transparent: true,
      opacity: 0.7 - r * 0.01,
    });

    const ring = new THREE.LineLoop(geo, mat);
    ring.rotation.x = Math.PI / 12;
    scene.add(ring);
    rings.push(ring);
  }

  partGeo = new THREE.BufferGeometry();
  const partPos = new Float32Array(PART_COUNT * 3);
  partBase = new Float32Array(PART_COUNT * 3);
  for (let i = 0; i < PART_COUNT; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    const r  = 4 + Math.random() * 8;
    partBase[i*3]   = partPos[i*3]   = r * Math.sin(ph) * Math.cos(th);
    partBase[i*3+1] = partPos[i*3+1] = r * Math.sin(ph) * Math.sin(th);
    partBase[i*3+2] = partPos[i*3+2] = r * Math.cos(ph);
  }
  partGeo.setAttribute('position', new THREE.BufferAttribute(partPos, 3));
  const partMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.04, transparent: true, opacity: 0.4 });
  particles = new THREE.Points(partGeo, partMat);
  scene.add(particles);
}

export function update(t, energy, isPlaying) {
  for (let r = 0; r < RING_COUNT; r++) {
    const pos = ringPositions[r];
    const radius = BASE_RADIUS + r * RING_SPACING;
    const timePh = t * 0.0004 + r * 0.15;
    const freqBin = Math.floor((r / RING_COUNT) * (freqData.length * 0.6));

    for (let i = 0; i < RING_POINTS; i++) {
      const theta = (i / RING_POINTS) * Math.PI * 2;
      const waveIdx = Math.floor((i / RING_POINTS) * waveData.length);
      const waveSample = isPlaying
        ? (waveData[waveIdx] / 128.0 - 1.0)
        : Math.sin(theta * 3 + timePh) * 0.05;
      const freqAmp = isPlaying ? (freqData[freqBin] / 255) : 0;
      const disp = waveSample * 0.4 * (1 + freqAmp) + freqAmp * 0.3;
      const r2 = radius + disp;
      pos[i*3]   = r2 * Math.cos(theta);
      pos[i*3+1] = r2 * Math.sin(theta);
      pos[i*3+2] = 0;
    }
    rings[r].geometry.attributes.position.needsUpdate = true;

    const hue = ((r / RING_COUNT) * 0.6 + 0.55 + energy * 0.15) % 1;
    rings[r].material.color.setHSL(hue, 1, 0.5 + energy * 0.3);
    rings[r].material.opacity = (0.5 + energy * 0.4) * (1 - r / RING_COUNT * 0.5);

    rings[r].rotation.x = Math.PI / 12 + Math.sin(t * 0.0003 + r * 0.1) * 0.1;
    rings[r].rotation.z = Math.sin(t * 0.0002 + r * 0.08) * 0.05 + energy * 0.2;
  }

  const partArr = partGeo.attributes.position.array;
  for (let i = 0; i < PART_COUNT; i++) {
    partArr[i*3+2] = partBase[i*3+2] + Math.sin(t * 0.0005 + i) * energy * 2;
  }
  partGeo.attributes.position.needsUpdate = true;
}

export function setVisible(v) {
  rings.forEach(r => { r.visible = v; });
  if (particles) particles.visible = v;
}
