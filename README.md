# Pr1zmix

A real-time 3D audio visualizer that runs entirely in the browser. Drop in a WAV file and watch it come alive.

## What it does

- Analyzes waveform, frequency spectrum, and loudness in real time via the Web Audio API
- Renders 40 concentric 3D rings that react to the music using Three.js / WebGL
- 800-point particle field drifts in sync with energy
- Camera slowly orbits and zooms with the beat
- Colors pulse through blue → violet based on loudness

## Usage

No install, no build step. Just open `index.html` in a browser.

```
open index.html
```

Or serve locally if you prefer:

```
npx serve .
# or
python3 -m http.server
```

Then drag & drop any audio file onto the page, or click to select one.

### Controls

| Action | Control |
|---|---|
| Play / Pause | `Space` or the PAUSE button |
| Seek | Click the progress bar |
| Load another file | OPEN button |

## Requirements

- A modern browser with WebGL and Web Audio API support (Chrome, Firefox, Safari, Edge)
- Internet connection on first load (Three.js is fetched from CDN, then cached)
