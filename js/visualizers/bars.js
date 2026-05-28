import * as THREE from 'three';
import { freqData } from '../audio.js';

const BAR_COUNT = 128;
const RADIUS    = 3.0;

let bars = [];
let pivot;

export function build(scene) {
  bars = [];
  pivot = new THREE.Group();
  scene.add(pivot);

  for (let i = 0; i < BAR_COUNT; i++) {
    const geo = new THREE.BoxGeometry(0.12, 1, 0.12);
    geo.translate(0, 0.5, 0); // pivot at bottom
    const hue = i / BAR_COUNT;
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setHSL(hue, 1, 0.6),
      transparent: true,
      opacity: 0.85,
    });
    const mesh = new THREE.Mesh(geo, mat);

    const angle = (i / BAR_COUNT) * Math.PI * 2;
    mesh.position.set(Math.cos(angle) * RADIUS, 0, Math.sin(angle) * RADIUS);
    mesh.rotation.y = -angle;
    mesh.rotation.z = -Math.PI / 2; // lay along radius, extend outward
    // re-orient: bar extends outward from circle center
    mesh.rotation.z = 0;
    // position at circle, rotate to face outward, scale on Y = height
    mesh.userData.angle = angle;

    pivot.add(mesh);
    bars.push(mesh);
  }
}

export function update(t, energy, isPlaying) {
  pivot.rotation.y = t * 0.0003;

  for (let i = 0; i < BAR_COUNT; i++) {
    const binIdx = Math.floor((i / BAR_COUNT) * freqData.length * 0.8);
    const amp = isPlaying ? (freqData[binIdx] / 255) : 0;
    const height = 0.05 + amp * 4.0;
    bars[i].scale.y = height;

    const hue = (i / BAR_COUNT + energy * 0.2 + t * 0.00005) % 1;
    bars[i].material.color.setHSL(hue, 1, 0.5 + amp * 0.3);
  }
}

export function setVisible(v) {
  pivot.visible = v;
}
