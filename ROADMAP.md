# Roadmap — Kami Block

## Phase 1 (Now): Sound Quality, Gesture Speed & Portability Core
- [x] Tactile Digitakt-style finger/mouse drag-to-paint across sequencer pads
- [x] Precomputed band-limited hi-hat harmonics & round-robin noise transients
- [x] Stereo Pajen FM Chorus & balanced sub-kick headroom
- [x] Strict decoupled core (`src/audio/sequencerLogic.ts`, `src/audio/loopRecorderLogic.ts`) + platform ports (`src/platform/ports.ts`)
- [ ] **Preset Pattern Banks**: Save/load 8-slot kit & pattern memory snapshots via IndexedDB / `.kblk.json` export

## Phase 2 (Next): Android 14+ Fast Hardware-Like Build
1. **Immediate APK Iteration Shell (Capacitor / Android Studio)**
   - Wrap built Vite bundle (`dist/`) inside an Android 14+ (`API 34+`) edge-to-edge fullscreen WebView container with `wakelock` + back-gesture handling.
   - Implement `AndroidLoopStorageAdapter` via Android `MediaStore.Downloads` so Loop Recorder writes WAVs directly into `Downloads/KAMI_<date>_<bpm>BPM_<code4>/` with zero browser dialogs.
2. **Low-Latency Native DSP Upgrade (Oboe / AAudio C++)**
   - Port the `VolcaDrumEngine` signal graph (Kick, FM Snare, 6-Osc Hat, Mono 2-Op FM Synth, Sidechain Compressor, Plate Reverb) to C++20 on Google **Oboe (AAudio)**.
   - Expose via JNI + `AudioEnginePort` so React UI controls native C++ voices at `<10ms` latency on Android 14 devices.
   - Add USB-C / BLE MIDI clock & note input.

## Phase 3 (Later): Linux Desktop Workstation (Tauri + PipeWire/JACK)
1. **Lightweight Native Desktop Shell (Tauri v2)**
   - Package the exact React/Tailwind interface with Tauri's Rust core (`~12–18 MB` resident RAM, zero Electron bloat).
2. **Linux Pro Audio Routing (`PipeWire` / `JACK`)**
   - Implement `LinuxPipeWireEnginePort` in Rust/C++ supporting per-track isolated stereo stems (`T1..T4` + `Master`) and sample-accurate JACK transport sync.
   - Direct XDG `~/Music/KamiBlock/` or `~/Downloads/` loop stem creation.
   - Pipe/CLI automation flags (`kami-block --headless --bpm 132`) matching `htop`/Linux terminal workflows.
