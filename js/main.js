import {
  loadAudio, togglePlayPause, currentTime, seek,
  audioBuffer, onPlaybackEnded,
} from './audio.js';
import { VISUALIZERS, switchTo } from './renderer.js';

// ── DOM refs ───────────────────────────────────────────────────────────────
const dropZone    = document.getElementById('drop-zone');
const ui          = document.getElementById('ui');
const trackName   = document.getElementById('track-name');
const controls    = document.getElementById('controls');
const btnPlayPause= document.getElementById('play-pause');
const progressWrap= document.getElementById('progress-wrap');
const progressBar = document.getElementById('progress-bar');
const timeDisplay = document.getElementById('time-display');
const fileInput   = document.getElementById('file-input');
const fileInput2  = document.getElementById('file-input-2');
const openBtn     = document.getElementById('open-btn');
const vizButtons  = document.getElementById('viz-buttons');

// ── Visualizer switcher buttons ────────────────────────────────────────────
VISUALIZERS.forEach((v, i) => {
  const btn = document.createElement('button');
  btn.textContent = v.label;
  btn.classList.add('viz-btn');
  if (i === 0) btn.classList.add('active');
  btn.addEventListener('click', () => {
    document.querySelectorAll('.viz-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    switchTo(i);
  });
  vizButtons.appendChild(btn);
});

// ── Helpers ────────────────────────────────────────────────────────────────
function fmt(s) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

function updateProgress() {
  if (!audioBuffer) return;
  const ct  = currentTime();
  const dur = audioBuffer.duration;
  progressBar.style.width = (ct / dur * 100).toFixed(2) + '%';
  timeDisplay.textContent = `${fmt(ct)} / ${fmt(dur)}`;
  requestAnimationFrame(updateProgress);
}

onPlaybackEnded(() => {
  btnPlayPause.textContent = 'PLAY';
  progressBar.style.width = '0%';
  if (audioBuffer) timeDisplay.textContent = `0:00 / ${fmt(audioBuffer.duration)}`;
});

// ── File loading ───────────────────────────────────────────────────────────
async function handleFile(file) {
  const ab = await file.arrayBuffer();
  await loadAudio(ab);
  ui.style.display = 'none';
  trackName.textContent = file.name.replace(/\.[^.]+$/, '').toUpperCase();
  trackName.classList.add('visible');
  controls.classList.add('visible');
  vizButtons.classList.add('visible');
  btnPlayPause.textContent = 'PAUSE';
  requestAnimationFrame(updateProgress);
}

dropZone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', e => { if (e.target.files[0]) handleFile(e.target.files[0]); });
fileInput2.addEventListener('change', e => { if (e.target.files[0]) handleFile(e.target.files[0]); });

dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});

document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => {
  e.preventDefault();
  if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});

// ── Playback controls ──────────────────────────────────────────────────────
btnPlayPause.addEventListener('click', () => {
  const state = togglePlayPause();
  if (state) btnPlayPause.textContent = state === 'playing' ? 'PAUSE' : 'PLAY';
});

openBtn.addEventListener('click', () => fileInput2.click());

progressWrap.addEventListener('click', e => {
  if (!audioBuffer) return;
  seek(e.offsetX / progressWrap.offsetWidth);
});

window.addEventListener('keydown', e => {
  if (e.code === 'Space' && audioBuffer) {
    e.preventDefault();
    const state = togglePlayPause();
    if (state) btnPlayPause.textContent = state === 'playing' ? 'PAUSE' : 'PLAY';
  }
});
