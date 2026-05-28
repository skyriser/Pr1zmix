import * as THREE from 'three';
import { freqData } from '../audio.js';

const COUNT = 2000;
const SPAWN_RADIUS = 0.3;

let geo, mat, points;
const pos    = new Float32Array(COUNT * 3);
const vel    = new Float32Array(COUNT * 3);
const life   = new Float32Array(COUNT);
const maxLife = new Float32Array(COUNT);

function resetParticle(i) {
  const th = Math.random() * Math.PI * 2;
  const ph = Math.acos(2 * Math.random() - 1);
  pos[i*3]   = Math.sin(ph) * Math.cos(th) * SPAWN_RADIUS;
  pos[i*3+1] = Math.sin(ph) * Math.sin(th) * SPAWN_RADIUS;
  pos[i*3+2] = Math.cos(ph) * SPAWN_RADIUS;

  const speed = 0.02 + Math.random() * 0.06;
  vel[i*3]   = pos[i*3]   / SPAWN_RADIUS * speed;
  vel[i*3+1] = pos[i*3+1] / SPAWN_RADIUS * speed;
  vel[i*3+2] = pos[i*3+2] / SPAWN_RADIUS * speed;

  maxLife[i] = 40 + Math.random() * 80;
  life[i]    = maxLife[i];
}

export function build(scene) {
  for (let i = 0; i < COUNT; i++) resetParticle(i);

  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

  mat = new THREE.PointsMaterial({ size: 0.06, vertexColors: false, transparent: true, opacity: 0.8 });
  mat.color = new THREE.Color(0xffffff);

  points = new THREE.Points(geo, mat);
  scene.add(points);
}

export function update(t, energy, isPlaying) {
  const bass = isPlaying ? (freqData[2] / 255) : 0;
  const burst = bass * energy * 3.0;

  for (let i = 0; i < COUNT; i++) {
    life[i]--;
    if (life[i] <= 0) resetParticle(i);

    const boost = 1 + burst * (Math.random() < 0.05 ? 5 : 0);
    pos[i*3]   += vel[i*3]   * boost;
    pos[i*3+1] += vel[i*3+1] * boost;
    pos[i*3+2] += vel[i*3+2] * boost;

    // gravity
    pos[i*3+1] -= 0.002;
  }
  geo.attributes.position.needsUpdate = true;

  const hue = (t * 0.00005 + energy * 0.3) % 1;
  mat.color.setHSL(hue, 1, 0.6 + energy * 0.3);
  mat.size = 0.04 + energy * 0.08;
}

export function setVisible(v) {
  if (points) points.visible = v;
}
