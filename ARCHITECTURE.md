# Portable Architecture — Kami Block

Kami Block is deliberately structured into **3 strict layers** so the UI, sequencing brain, and real-time audio/filesystem layers can run identically on **Web/PWA**, **Android 14+**, and **Linux Desktop**.

```
+-------------------------------------------------------------------+
| 1. UI & Gesture Layer (React 19 + Tailwind CSS v4)                |
|    - TransportBar, PartSynthPanel, StepSequencerGrid, MasterFx    |
|    - Pointer/Touch drag-to-paint via elementFromPoint + fallback  |
+-------------------------------------------------------------------+
                                 |
                                 v
+-------------------------------------------------------------------+
| 2. Pure Deterministic Core (100% Zero-DOM TypeScript)             |
|    - src/audio/synthConfig.ts       (Definitions & Defaults)      |
|    - src/audio/sequencerLogic.ts    (Polyrhythm, Swing, P-Locks,  |
|                                      Swipe-Paint, Saturation DSP) |
|    - src/audio/loopRecorderLogic.ts (WAV, PKZIP, Bar Clock Math)  |
|    - Tested directly via `node:test` with zero browser/AudioCtx.  |
+-------------------------------------------------------------------+
                                 |
                    via src/platform/ports.ts
        (AudioEnginePort, ClockSchedulerPort, LoopStoragePort)
                                 |
        +------------------------+------------------------+
        |                        |                        |
        v                        v                        v
  [ Web / PWA ]            [ Android 14+ ]          [ Linux Desktop ]
  - VolcaDrumEngine        - Capacitor WebView      - Tauri v2 Shell
    (Web Audio +             or Native Oboe/AAudio  - PipeWire / JACK
     AudioWorklet)           C++ Engine via JNI       C++/Rust DSP
  - clockWorker.ts         - MediaStore Downloads   - XDG Direct FS
  - loopStorage.ts           direct subfolder WAV     stem export
```

## Porting Playbook

### Targeting Android 14+ (APK)
1. **Quick Playtest APK (No DSP rewrite)**:
   - Run `npm run build`, copy `dist/` into a **Capacitor 6+** Android shell (`android/app/src/main/assets/public`) with `MainActivity` edge-to-edge fullscreen enabled (`WindowCompat.setDecorFitsSystemWindows(window, false)`).
   - Swap `LoopStoragePort` to a tiny Capacitor plugin writing straight to `Environment.DIRECTORY_DOWNLOADS/KAMI_...`.
2. **Ultra-Low-Latency Native DSP APK**:
   - Keep `sequencerLogic.ts` inside QuickJS/JSI or port its ~1,400 lines of pure math directly to C++20.
   - Implement `AudioEnginePort` against **Oboe (AAudio exclusive low-latency mode)** so touch-to-sound and 8x FM ratchets never glitch even in background or power-saver modes.

### Targeting Linux Desktop (AppImage / `.deb` / Flatpak)
1. Initialize **Tauri v2** pointing `frontendDist` to `../dist` and `devUrl` to `http://localhost:3000`.
2. Expose `AudioEnginePort` methods (`triggerPart`, `setMasterFx`, `armLoopCapture`) over Tauri commands or shared-memory ring buffer to a Rust **cpal / pipewire / jack** real-time audio thread.
3. Implement `LoopStoragePort` directly using `std::fs` into `$XDG_DOWNLOAD_DIR` or `$HOME/Downloads`.
