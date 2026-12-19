import type { LoopCaptureCallbacks } from '../audio/drumEngine';
import type { HumorId, MasterFxParams, PartParams, TrackHumorMap, TrackId } from '../audio/synthConfig';

/**
 * Platform-agnostic Audio Engine contract.
 * Implemented on Web via Web Audio (`VolcaDrumEngine`), on Android via JNI/Oboe C++ DSP
 * (or Kotlin native bridge), and on Linux via Tauri IPC -> PipeWire/JACK C++ audio thread.
 */
export interface AudioEnginePort {
  ensureReady(): number;
  getContextState?(): AudioContextState | 'uninitialized';
  getCurrentTimeSec(): number;
  getSampleRate(): number;
  setBpm(bpm: number): void;
  setTrackHumors(humors: TrackHumorMap): void;
  setMasterVolume(volumePercent: number): void;
  setChannelVolume(trackId: TrackId, volumePercent: number): void;
  setAllChannelVolumes(levels: Record<TrackId, number>): void;
  setChannelPan?(trackId: TrackId, panPercent: number): void;
  setAllChannelPans?(pans: Record<TrackId, number>): void;
  setRoomDelayMs?(delayMs: number): void;
  setTrackAudibility(
    muted: Record<TrackId, boolean>,
    soloed: Record<TrackId, boolean>
  ): void;
  setMasterFx(
    nextFx: MasterFxParams,
    resolvedLineASec?: number,
    resolvedLineBSec?: number
  ): void;
  setReverbPreDelaySec(seconds: number): void;
  setReverbDelayTimesSec(lineASec: number, lineBSec: number): void;
  triggerPart(
    trackId: TrackId,
    humorId: HumorId,
    params: PartParams,
    timeSec?: number,
    fmMidiNote?: number,
    instabOctaveShift?: number,
    isChordVoice?: boolean
  ): void;
  updateTrackResonator(
    trackId: TrackId,
    humorId: HumorId,
    params: PartParams,
    timeSec?: number,
    noteFreqHz?: number,
    instabOctaveShift?: number
  ): void;
  updateTrackChorus?(trackId: TrackId, params: PartParams, timeSec?: number): void;
  stopAllMonoVoices(): void;
  stopAllVoices(): void;
  suspendAudio(): Promise<void>;
  getCompressionReductionDb(): number;
  getSidechainDuckState?(): { gain: number; depth: number; reductionDb: number };
  ensureLoopCaptureReady(): Promise<void>;
  setLoopCaptureCallbacks(callbacks: LoopCaptureCallbacks): void;
  armLoopCapture(jobId: number, startFrame: number, endFrame: number): void;
  retargetLoopCapture(jobId: number, startFrame: number, endFrame: number): void;
  cancelLoopCapture(): void;
}

/**
 * Platform-agnostic high-precision scheduler timer contract.
 * On Web/PWA: Dedicated Web Worker interval (`clockWorker.ts`).
 * On Android/Linux native targets: C++ real-time thread / `timerfd` / `Choreographer`.
 */
export interface ClockSchedulerPort {
  start(onTick: () => void, intervalMs?: number): void;
  stop(): void;
  wake?(): void;
  isRunning(): boolean;
  dispose(): void;
}

/**
 * Platform-agnostic loop file persistence contract.
 * On Web: File System Access API (`loopStorage.ts`) + WAV/ZIP Blob fallback.
 * On Android: MediaStore Downloads scoped storage (`Downloads/KAMI_<date>_<bpm>BPM_<code4>/`).
 * On Linux: Native XDG `$XDG_MUSIC_DIR` / `$HOME/Downloads` direct filesystem write.
 */
export interface LoopStoragePort {
  readonly supportsDirectFolderWrite: boolean;
  pickRootDirectory(): Promise<{ ok: boolean; label?: string; reason?: string }>;
  writeTakeWav(folderName: string, fileName: string, wavBytes: Uint8Array): Promise<boolean>;
  exportSessionArchive(folderName: string, zipBytes: Uint8Array): void;
}

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  highlights: readonly string[];
}

export interface RoadmapMilestone {
  phase: 'NOW' | 'NEXT' | 'LATER';
  target: string;
  platform: 'Web / Engine' | 'Android 14+' | 'Linux Desktop';
  summary: string;
  items: readonly string[];
}

export const APP_VERSION = 'v4.0.0';

export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
  {
    version: 'v4.0.0',
    date: '2026-12-17',
    title: 'v4.0 M-Beat Pulse Quantization, Universal Keyboard & Arp, Wake Clock Hardening & Mobile UI',
    highlights: [
      'M-Beat Pulse Quantization & Unified Ratchets (1/2x | 1x | 2x | 3x | 4x): Proactive lookahead M-Beat quantization eliminates drag on fractional multipliers (such as 2.7x) and routes primary hits and ratcheted sub-triggers through the exact same M-Beat snap pipeline.',
      'Universal Chromatic Keyboard & Upgraded 9-Mode / 4-Octave Arpeggiator: Every voice (Bass Drum, FM Snare, Hi-Hat, FM Synth) now includes an enlarged touch-friendly chromatic keyboard and upgraded arpeggiator (UP, DN, UP/DN, DN/UP, CONV, DIV, RND, ORDER, CHORD; 1-4 OCT).',
      'Screen-Lock Wake Hardening & Mobile Portrait Polish: Eliminated post-wake backlog bursts via >150ms O(1) cursor clamping, wiped parameter locks cleanly on step OFF->ON, removed the Theremin overlay, added portrait-only phone orientation protection + notch clearance, and expanded Mobile Page 3 live FX & Loop Record controls to fill 100dvh.',
    ],
  },
  {
    version: 'v3.9.0',
    date: '2026-12-11',
    title: 'v3.9 Precision Quantization, Universal Squelch DSP, Stable Plate+Echo, Wild Bus Drive & Proportional Desktop Scaling',
    highlights: [
      '16th-Note Quantization Fix & 127 BPM Default: Eliminated off-grid triggers near cycle boundaries on non-standard step multipliers (4/3, 3/2, 2/3, 2.5x, 7/4) and quantized live Arpeggiator triggers cleanly onto 16th-note boundaries; defaulted project tempo to 127 BPM while preserving OCT and OCT INSTAB intact.',
      'Universal Per-Voice Squelch DSP (FM Snare + All 4 Voices): Replaced silent random dropouts with an audible resonant filter-envelope Squelch stage across Bass Drum, FM Snare (body + wires), Hi-Hat, and Micro FM Synth on steps, ratchets, arp, and manual Trig auditions.',
      'Stable Plate+Echo & Extended Sync Divisions: Hardened Echo/Plate feedback loops against self-oscillation at 100% Decay, expanded sync divisions up to 1/2, 1/2D, and 1/1 (12s DelayNode headroom), and separated Line A (Echo) vs Line B (Plate) with Mix placed last.',
      'Expanded Bus Drive (Shred, Crush, Chaos), 50/25/25 Telemetry & Proportional Scaling: Added gain-compensated Shred, Crush, and Chaos Bus Drive modes; rebuilt Comp/Duck monitoring to a crisp 50% Oscilloscope / 25% Sidechain / 25% Gain Reduction display; and added proportional desktop chassis scaling with scale-compensated knob physics and enlarged tablet/desktop parameter windows.',
    ],
  },
  {
    version: 'v3.8.0',
    date: '2026-12-10',
    title: 'v3.8 Unified Tunable Octaves & Octave Instability: Full-Range OCT (-2..+2) Across T1–T4 & Per-Trigger OCT INSTAB',
    highlights: [
      'Unified Tunable OCT (-2..+2) Architecture Across All 4 Voices: Re-engineered T1 Bass Drum (fundamental + TUNED note + proportional SWEEP AMT), T2 FM Snare (tonal body + FM carrier/modulator + shell/wire resonator), T3 Hi-Hat (3-band anti-aliased metallic wavetable cluster + proportional resonant HP/BP filter), and T4 Micro FM Synth (unified MIDI + KEY +1 OCT waveguide folding) with strict 20 Hz floor, 0.45×sampleRate Nyquist ceiling, and 128-sample feedback-quantum clamping.',
      'Per-Instrument OCTAVE INSTABILITY (OCT INSTAB 0–100%): Added dedicated OCT INSTAB rotary encoders alongside SQUELCH on all four synthesizers; evaluated non-destructively at every individual trigger dispatch immediately after SQUELCH (including independent rolls per ratchet sub-hit and arpeggiator step) with exact 50/50 +1/-1 octave probability.',
      'P-Lock & Transatlantic Netcode Parity: Added stepped OCT P-Lock support (*OCT, right-click unlock, remote peer halos) and full P1/P2 WebRTC sync (discrete OCT transmission, clamped OCT/OCT INSTAB validation, P-lock serialization, and initial peer handshake parity) inside jamLink.ts.',
    ],
  },
  {
    version: 'v3.7.0',
    date: '2026-12-10',
    title: 'v3.7 Squelch, Rational Multipliers & Condition Polish: Per-Trigger SQUELCH Gate, Exact 4/3 Polyrhythms & 75% COND Default',
    highlights: [
      'Sequencer COND Default Polish: Initialized the sequencer utility bar COND probability brush to 75% by default while keeping COND mode toggled OFF until explicitly engaged, preserving all existing per-step probability edits and P-locks.',
      'Per-Instrument Radio-Inspired SQUELCH Gate (0–100%): Added a dedicated SQUELCH rotary knob to T1 Bass Drum, T2 FM Snare, T3 Hi-Hat, and T4 FM Synth; evaluated independently at each individual trigger dispatch (after ratchet and arpeggiator expansion) without choking ringing tails, with full P-lock and P1/P2 netcode sync.',
      'Rational Fraction Track Multipliers & Dedicated RESET: Upgraded the track timing popover with a high-contrast RESET button (16 steps × 1.0x), a "/" fraction keypad key, quick rational presets (4/3, 3/2, 2/3, 3/4, 5/4, 1x, 1.5x, 2x), exact double-precision polyrhythmic timing (0.25x–16x), clean fraction badge labels (e.g. 16 × 4/3x), and phase-accurate P1/P2 netcode sync.',
    ],
  },
  {
    version: 'v3.6.0',
    date: '2026-12-09',
    title: 'v3.6 Pro Dark Horizon & Precision Sync: Simplified Track Multipliers, Musical -14dB SC PUMP T1 & Restored 60fps Playhead',
    highlights: [
      'Removed Confusing M.BEAT Dropdown & Unified Track Multipliers: Eliminated the redundant global instrument selector above the sequencer tracks and replaced per-track selectors with crisp T1–T4 instrument badges paired with unified inline Step Count × Multiplier controls (e.g., 16 × 1.0x) opening an Apple-style popover (1–16 steps + 1.0x–4.0x presets + custom keypad).',
      'Re-Engineered SC PUMP T1 Sidechain Ducking: Rebuilt the Track 1 sidechain circuit with an ultra-fast 3 ms exponential attack, musical -14 dB maximum ducking depth on T2–T4 (bypassing T1 cleanly), tempo-synced 120–220 ms exponential recovery, and zero-re-render real-time SC ducking indicators on T2–T4 mixer faders and Master Bus FX.',
      'Restored 60fps GPU-Accelerated Playhead Animations: Fixed the data-playhead CSS selector mismatch and introduced per-track accent-matched GPU playhead sweep indicators and active-step brightness pulses across M.BEAT and T1–T4 with zero React re-renders.',
      'Apple Pro Dark Horizon Theme & +100ms Same Room Sync: Harmonized obsidian/space-gray surfaces (#07090F, #0C101A, #141A28, #1E2538, #262E42 borders), strict T1–T4 channel accents (#FF6200, #00D0FF, #9D4EDD, #10B981), ribbed anodized rotary encoders, and calibrated +100ms Same Room predictive launch.',
    ],
  },
  {
    version: 'v3.5.0',
    date: '2026-12-09',
    title: 'v3.5 Pro Dark & Resilient Jam: Apple Pro Hardware Theme, 1.2s Heartbeat Auto-Recovery & Uncapped FM Arp',
    highlights: [
      'Apple Pro Dark Hardware Overhaul: Unified obsidian and anodized space-gray surfaces (#080A10, #0E121D, #161B29, #22293A) with 1px hairline borders (#2C354A), frosted glass panels, flush Apple pill toggle sliders, anodized rotary knobs, and strict T1–T4 functional channel colors (Amber, Cyan, Violet, Emerald).',
      '1.2s Heartbeat & Instant Wake Handshake (<150ms): Added visibilitychange, pageshow, and navigator.connection recovery with background hibernation throttling, 3-miss RECONNECTING, 12s silent ICE auto-reconnect window with DISCONNECTED fallback, <100B delta chunking, and 4-tuple reSync catch-up.',
      'Specialized Sync Modes & +120ms Same Room Launch: Upgraded Same Room predictive launch offset to +120ms with -50ms..+50ms Room Delay micro-calibration, explicit SYNC TIME ONLY clock isolation, and SYNC PLAY (GRID LOCK) toggle.',
      'Audio Engine Polish: Removed artificial C8 upper ceiling on the FM Synth Arpeggiator (expanded to full MIDI 127 with Nyquist frequency guards) and maintained zero-re-render 60fps GPU-composited animations.',
    ],
  },
  {
    version: 'v3.4.0',
    date: '2026-12-09',
    title: 'v3.4 Resilient Jam & Neon UI: Sleep/Dropout Auto-Recovery, Neon Pulse Triggers & Tactile Controls',
    highlights: [
      'Fault-Tolerant P2P Auto-Reconnection & 1.5s Heartbeat: Added visibilitychange + pagehide/pageshow wake handshakes, 1.5s unordered WebRTC heartbeats, 3-miss RECONNECTING state with 15s ICE restart/auto-recovery window, and compact state-digest reSync catch-up without dropping audio.',
      'Background Clock Wake Guard: Hardened Web Worker clock and AudioContext wake recovery so mobile screen locks or background tab throttling resume cleanly without runaway bursts or tempo stalls.',
      'Neon Pulse Triggers & Tactile Hardware Variety: Added zero-re-render per-voice Neon Pulse LEDs (T1 Orange, T2 Cyan, T3 Violet, T4 Green), ribbed sweep/filter rotary knobs, slotted BD: KICK/TUNED hardware toggle switch, discrete rubberized Chorus (OFF/1/2/3) and SYNC PLAY push buttons, and glowing segmented LED readouts.',
      'Collaboration Halos & Live Latency Badges: Added 1.2s partner-colored neon halos (P1 Cyan, P2 Orange) around remotely adjusted controls and steps, plus 48px mobile P1/P2 touch targets with live SAME ROOM / STANDARD / TRANSATLANTIC / RECONNECTING status badges.',
    ],
  },
  {
    version: 'v3.0.0',
    date: '2026-12-06',
    title: 'v3.0 Flagship: Tuned Bass Drum, 3-Mode Track Chorus, 30s Line A Decay, Multi-Touch Arp & KAMI Overlay',
    highlights: [
      'Bass Drum Dual Mode (KICK / TUNED) + SWEEP AMT & SWEEP TIME: Added chromatic/scale-quantized TUNED mode alongside classic KICK mode, paired with exponential semitone sweep (0–48 st) and sweep time (4–450 ms) shaping.',
      'Global Scale ROOT Selector & Quantized Polymeter Safety: Added C–B root transposition synchronized across randomizer, FM keyboard, Tuned Bass Drum, and KAMI mode; eliminated bar-boundary beat drops when combining M > 1.0x multipliers with QNT ON.',
      '30.0s Line A Echo Decay & SC PUMP T1: Extended Line A delay decay ceiling to 30.0s with delay-compensated feedback clamping, sub-unity saturation, and explicit SC PUMP T1 sidechain labeling.',
      'Multi-Touch Glissando FM Keyboard, C8 Ceiling & Unified REC: Replaced duplicate Arp REC with master REC step capture, enabled 3+ finger chorded glissando holding into the Arpeggiator, raised FM upper range to C8, and added universal 3-mode per-voice Chorus (OFF / 1 / 2 / 3) plus fullscreen KAMI BLOCK theremin.',
    ],
  },
  {
    version: 'v1.23.0',
    date: '2026-12-06',
    title: 'Loop-Before-Reset Polymeters, Live/Recordable FM Arpeggiator, Level Lock & Rounded LED Glow',
    highlights: [
      'Loop-Before-Reset Track Length Multipliers: Fractional track multipliers (e.g., 1.5x, 2.7x) now wrap straight back into Step 1 across [M, ceil(M)) instead of sitting silent, then phase-lock back to Step 1 cleanly on every ceil(M) bar boundary.',
      'Compact Live & Recordable FM Synth Arpeggiator: Added a single-strip FM Arpeggiator (ARP, HOLD latch, UP/DN/UP-DN/RND, 1/8..1/32, 1/2 OCT, REC) supporting instant audio-clocked arpeggiation when stopped, M-Track QNT synchronization while playing, 1-cycle step recording with auto-disengage, and full silent priority for ROOT and PAINT NOTES.',
      'Randomize Protection on LEVEL Knobs: Excluded every voice Level parameter from Patch randomization and REC/P-Lock automation writes so mix headroom stays locked.',
      'Softened Hardware Radii & Tempo-Synced Red LED Glow: Rounded chassis, module cards, keycaps, step pads, and fader bars, and added a 140ms quarter-note hardware red LED pulse across armed REC, LOOP REC, FM HOLD, and FM ARP REC.',
    ],
  },
  {
    version: 'v1.22.0',
    date: '2026-12-05',
    title: 'Multi-Cycle Track Multipliers, Active Studio Defaults & Kick-Forward Gain Rebalance',
    highlights: [
      'Multi-Cycle Track Length Multiplier (1.0x–16x): Added a dedicated calculator-keypad multiplier control beside each track Div counter with quick presets (1x, 1.5x, 2x, 2.5x, 3x, 4x), bar-boundary phase-locked polymetric stretching (holding fractional remainders cleanly in silence until the next whole bar downbeat), and queued cycle-boundary updates during live playback.',
      'Updated Studio Init & Reset Defaults: Enabled Comp/Duck Bus FX active at -6 dB Thresh, enabled Plate + Echo active at 10% Mix, and defaulted per-track M-Track Quantize to OFF (keeping Master & mixer faders at 80% and Crunch at 0%).',
      'Kick-Forward Early Gain Staging & Channel Polish: Pulled FM Snare (0.83), Hi-Hat (1.02), and FM Synth (1.05) pre-resonator trims down ~2 dB while bringing Bass Drum slightly forward (0.96); locked explicit mono/stereo Web Audio channel counts, applied smooth suspend fade-out on Exit, and cleared fractional rest playheads cleanly.',
    ],
  },
  {
    version: 'v1.21.0',
    date: '2026-12-04',
    title: 'M-Track Polyrhythm Lock, Binary QNT ON/OFF Toggles, Fullscreen Hardening & Exit Action',
    highlights: [
      'M-Track Polyrhythm & Timing Engine Rework: Added phase-locked cursor horizon realignment on live Div (1–16) changes, same-slot M-Track trigger coalescing to stop duplicate triggers/chokes, and quantized ratchet pocket bounding before upcoming M-Track boundaries; slow M-Track divisions (<4) now snap cleanly across full grid cells.',
      'Binary ON / OFF Quantize Toggles: Replaced per-track 0–100% rotary quantize pots with tactile hardware ON / OFF keycaps (defaulting ON at 100% M-Track lock and toggling immediately to OFF free polyrhythm with zero clicks or stale slot latches).',
      'Fullscreen Stability & Dedicated Exit Action: Fixed vendor-prefixed fullscreen listeners, legacy WebView options rejection, rapid double-tap races, and mobile soft-keyboard focus drop-outs; renamed active fullscreen button to Exit FS and added a dedicated Exit button that cleanly silences all scheduled voices, suspends audio, exits fullscreen, and invokes native/browser close with an inline fallback notice.',
      'Bus, Channel & Voice Polish: Tracked future-scheduled drum triggers for immediate Stop/Reset silencing, damped Plate+Echo feedback loops to zero when bypassed, enabled seamless metallic hat wavetable looping for long decays at 200% Grain, and added synchronous touch-drag refs on channel faders.',
    ],
  },
  {
    version: 'v1.20.0',
    date: '2026-12-04',
    title: 'Zero-Dropout Solo Auto-Clear, Silent Track & FM Modes, Hi-Hat DSP Speedup & Resonator Stability',
    highlights: [
      'Smart 4-Track Solo Auto-Clear & Silent Navigation: Soloing the 4th active track automatically clears all solo flags with smooth 12ms Web Audio gain gating (zero clicks or dropouts); T1–T4 track selectors switch pages silently while Trig remains dedicated to auditioning; FM Synth ROOT and PAINT NOTES keyboard strip modes edit silently so keys only audition when both modes are OFF.',
      'Hi-Hat Zero-Spike Precomputed Bank: Eliminated 4.3M-sin/hit synchronous AudioBuffer generation inside triggerHiHat by precomputing a 2-band metallic wavetable bank once at AudioContext init and scaling playbackRate smoothly across Grain (50–200%).',
      'FM Synth Resonator Key + 1 Oct Default & Anti-Oscillation: Added Key + 1 Oct (+1 Oct) tracking mode as default, folded sub-quantum feedback delays cleanly above the 128-sample Web Audio block floor without detuning, clamped FM Resonator feedback <= 0.84 with pitch-compensated LP damping, reduced FM excitation trim (0.44), and added 22 Hz feedback-loop DC blockers.',
    ],
  },
  {
    version: 'v1.19.0',
    date: '2026-11-30',
    title: 'Early-Path Gain Staging, 80% Headroom Defaults, Snare Snap, 4-Color System & 5.7" Mobile Live UI',
    highlights: [
      'Early-Path Gain Staging & 80% Mixer/Master Defaults: Inserted per-voice early trim (`preTrim`) and soft-knee headroom ceiling (`preLimiter`: tanh(1.15x)/1.15) directly after each voice output BEFORE Resonators, channel faders, and Bus FX; boosted FM Synth (`1.32x`) and Hi-Hat (`1.28x`) presence; routed Bass Drum click through Kick `outGain` and fixed FM Chorus fader/mute bypass via per-track `fmChorusSends`; defaulted all 4 mixer faders & Master to `80%` with zero initial clipping.',
      'Tighter Rhythmic Defaults & Redesigned FM Snare: Shortened default drum/synth decays across all 4 voices (`kick: 240ms`, `snare: 135ms`, `hihat: 55ms`, `fmsynth: 175ms`) and rebuilt the default FM Snare around a fast 2-stage membrane pitch snap + tightly gated high-passed wires.',
      'Zero-Glitch Resonator UI & 4-Color Palette: Kept expanded & collapsed Resonator views mounted in the DOM and stabilized fixed badge widths (`32px`) so toggling Resonators never causes vertical layout bounce; expanded the dark obsidian theme to unified Cyan (`#22d3ee`), Punchy Orange (`#f97316`), Vivid Green (`#22c55e`), and Vivid Purple (`#a855f7`).',
      'Kami Block Pixel-Art Icon & 5.7" Smartphone 2-Page Switcher: Crafted a 24x24 brutalist Danchi apartment tower icon across TransportBar, favicon SVG, and PWA PNGs; added a persistent `< md` `[1 · SEQ & MIX]` / `[2 · SYNTH & FX]` switcher plus pointer-captured touch horizontal channel faders.',
    ],
  },
  {
    version: 'v1.18.0',
    date: '2026-11-29',
    title: 'Subdued Occult-Bauhaus UI, Zero Self-Oscillation DSP & Dual-Synced Reverb/Delay',
    highlights: [
      'Resonator Self-Oscillation Elimination: Hard-clamped feedback strictly <= 0.88 (0.86 Snare, 0.87 Hat, 0.88 Kick/FM) with smooth exponential tapers, added 0.62 input gain trim + soft-knee tanh(1.35x)/1.35 WaveShaper saturation inside every delay feedback loop, and placed a dedicated -2 dB safety DynamicsCompressor limiter at each voice resonator output.',
      'Dual-Synced Reverb/Delay Hybrid Engine: Replaced resonant plate combs with Line A (rhythmic Echo feedback <= 0.80) and Line B (polyrhythmic diffuse delay <= 0.82 feeding a non-resonant 4-stage staggered allpass cascade + 4 stereo feedforward taps), each with loop damping LPFs, soft-knee saturators, independent SYNC/FREE toggles, track targets, and 7 subdivisions (1/32, 1/16T, 1/16, 1/8T, 1/8, 1/8D, 1/4).',
      'Subdued Occult-Bauhaus & Futuristic Visual Identity: Restyled chassis onto matte obsidian/charcoal (#08090e / #0f111a / #12141e) with 1px hairline Bauhaus dividers (#222638), geometric Occult Phase Sigil emblem, calibrated 11-tick RotaryKnob & QuantizePot phase rings, and tactical neon blue (#22d3ee) / occult violet-magenta (#a855f7 / #d946ef) highlights reserved strictly for active states.',
    ],
  },
  {
    version: 'v1.17.0',
    date: '2026-11-28',
    title: 'Neon Blue & Vivid Purple Minimal Studio, Idle CPU Zeroing & DSP Maturation',
    highlights: [
      'Unified Neon Blue & Vivid Purple Obsidian Theme: Consolidated all voice strips, step pads, rotary dials, mixer bars, OLED readouts, and modals around `#070913`/`#0d1021` surfaces with electric neon blue (`#00d9ff`/`#38bdf8`) for transport/clock/active steps and vivid purple (`#a855f7`/`#c084fc`) for Bus FX, modulation, and locks.',
      'Performance-First Minimalism: Eliminated continuous `animate-pulse` keyframes, `backdrop-blur`, radial background dither, `drop-shadow`, `box-shadow` stacks, and live-meter transition bloat; gated oscilloscope `requestAnimationFrame` + GR polling so stopped idle CPU drops to zero.',
      'Hardware DSP Maturation: Added adaptive `2x` waveshaper oversampling when drive is active (`0x` when clean), skipped idle AudioParam automation when Resonator Mix is `0%`, tightened Bass Drum punch transient ramps, and smoothed Snare/FM modulator release tails.',
      'UI Deduplication & Clarity: Replaced 4-color/5-stripe brand clutter with a dual-tone Neon Blue/Purple badge and added an explicit `TGT` label beside the M.BEAT target selector.',
    ],
  },
  {
    version: 'v1.16.1',
    date: '2026-11-28',
    title: 'Black Seq Steps Header Placement, Explicit QNT% Pot, Color Polish & Bug Fixes',
    highlights: [
      'Relocated Seq Steps & Removed Redundant Number Line: Deleted the extra Div/1–16 ruler row below M.BEAT and placed a sharp black Seq Steps (1–16) bar directly in the [seq --4x16] header one line above M.BEAT, reclaiming vertical space for taller pads.',
      'Clarified Per-Track Quantize Pot (QNT %): Added explicit QNT + % readouts and crisp sky-blue/violet arc contrast to every track quantize pot, and eliminated washed-out gray dimming on bypassed Bus FX/Plate knobs with subtle BYP header tags.',
      'Sharper Nocturne Violet Contrast: Deepened obsidian-plum chassis/well surfaces (#090711 / #141022 / #100c1c), boosted 4-beat step pad grouping contrast, and refined RotaryKnob anodized cap gradients.',
      'Stability & Timing Bug Fixes: Fixed multi-click dropped updates on Seq Steps, Div, Bars, and BPM steppers via functional updaters; fixed FM Synth mono trigger timing when a live note precedes a future quantized note; and stopped TouchSelect backdrop synthetic click bubbling.',
    ],
  },
  {
    version: 'v1.16.0',
    date: '2026-11-28',
    title: 'Ear-Safe DSP Ceiling, Hybrid Plate + Echo, Hi-Hat Rework & Deduplicated Layout',
    highlights: [
      'Ear-Safe Feedback Ceiling (<=0.94): Hard-clamped Plate Reverb combs, Single-Tap Echo feedback, and all 4 per-voice Resonators strictly inside [0.92..0.94] with smooth squared tapers, per-comb internal lowpass damping filters, and a -1.0 dB master safety limiter.',
      'Hi-Hat Metallic & Q Calibration: Rebuilt band-limited metallic synthesis with 2–16 kHz harmonics + ring-mod partials so Metallic (0–100%) and Grain (50–200%) sweep unmistakably, and calibrated Reso (0.7–8.0 Q) with automatic gain compensation.',
      'Hybrid Plate + Single-Tap Tempo Echo: Enabled SYNC ON by default across 1/16T, 1/16, 1/8T, 1/8 (default), 1/8., and 1/4 subdivisions, added a dedicated stereo-panned/damped single-tap echo line beside the plate tank, and raised LoCut default to 660 Hz (20 Hz–3 kHz).',
      'Bus Dynamics, Sidechain & UI Cleanup: Defaulted Crunch to 0%, Thresh to -4 dB, and Makeup to 0 dB; re-engineered tempo-aware SC Pump ducking both non-kick tracks and the Plate+Echo wet return; unified 15ms AudioParam smoothing and full node cleanup; and removed duplicate mixer Mutes and M.Track/Seq Steps controls while consolidating Target and Seq Steps cleanly into the M.BEAT sequencer header.',
    ],
  },
  {
    version: 'v1.15.0',
    date: '2026-11-27',
    title: 'Per-Voice Native Harmonic Partial Resonators (Sub Body, Wire/Shell, Chime & Pipe/Reed)',
    highlights: [
      'Zero-Overhead Native Web Audio Resonator Stage: Added a persistent per-voice DelayNode (50ms) + Lowpass BiquadFilterNode + Feedback GainNode + Dry/Wet path right before each channel fader—allocated once at startup and smoothed via setTargetAtTime (15ms) with strict <=0.97 feedback clamping and true 0% Mix auto-bypass.',
      'Tailored Acoustic Resonators Across All 4 Humors: Bass Drum Sub-Harmonic Body (40–160 Hz, 450 Hz LP), FM Snare Wire/Shell Tension (120–450 Hz, 3.2 kHz LP), Hi-Hat Karplus-Strong Metallic Chime (300–2000 Hz, 8.5 kHz LP), and FM Synth Pipe/Reed Shaper (55–880 Hz, 2.4 kHz LP).',
      'FM Synth Resonator Key-Track: Added Key-Track selector (OFF, 1:1, -1 Oct, +5th) locking pipe/reed delay time dynamically to the played FM note frequency, with full P-Lock and REC automation support on all resonator parameters.',
    ],
  },
  {
    version: 'v1.14.0',
    date: '2026-11-27',
    title: 'Elektronauts-Inspired FM Transpose Recording, Forward Target Quantize & Clean Defaults',
    highlights: [
      'FM Root + REC Now Records Transposable Sequences: Dialing the Root potentiometer while REC is active commits dialed notes cleanly into the sequence melody (`fmNotes`) instead of locking per-step pitch P-locks, preserving the track baseline so the `Root` button (`Root: ON` + keys / `Oct-/Oct+`) transposes the entire recorded phrase.',
      'Forward-Only 1-Beat M.BEAT Target Quantization: Replaced nearest-neighbor snapping with lookahead-bounded future snapping (max 1 beat ahead) so sparse targets with disabled steps (e.g. `X _ _ _ X`) never trigger early into the past.',
      'Clean Studio Startup Defaults: Set both End-of-Chain Bus FX and Plate Reverb bypassed by default for dry initial monitoring, and defaulted the sequence randomizer scale (`Scl:`) to Chromatic (`CHR`).',
      'Audio & Sequencer Maturity Pass: Hardened mono FM voice-stealing against cancelling future-scheduled quantized notes before startTime and unified FM step note unlocking.',
    ],
  },
  {
    version: 'v1.13.0',
    date: '2026-11-27',
    title: 'Nocturne Violet Dark-Purple Hardware Theme',
    highlights: [
      'Re-themed the entire workstation into a purple-dominant dark hardware palette ("Nocturne Violet") grounded in Dracula, Catppuccin Mocha, VS Code Shades of Purple, and Arturia Pigments.',
      'Paired obsidian-plum chassis surfaces (#0d0a16, #161224, #1f1933, #282040) with glowing violet/magenta titlebar gradients and preserved Beige (#ebd094), Pink (#f58ab5), Blue (#86b8f7), Army Green (#a3cc66), and Purple (#b694f5) accents.',
      'Re-calibrated OLED displays, rotary dials, TouchSelect popovers, FM piano keys, mixer wells, sequencer keycaps/pads, status bar, and documentation modal for crisp dark-studio contrast while keeping the zero-scroll tablet layout.',
    ],
  },
  {
    version: 'v1.12.0',
    date: '2026-11-26',
    title: 'iPad / Touchscreen Ergonomic Rebalance, Touch Dropdowns & Unified Sequencer Keycaps',
    highlights: [
      'Replaced small native <select> dropdowns across Synth, Sequencer Tracks, M.Track, and Plate Pre-Delay sync with custom hardware-styled TouchSelect popovers featuring >=40px tappable option rows and humor color swatches.',
      'Trimmed the sequencer deck height by ~10% and redistributed vertical space into larger touch controls across Transport, Loop Recorder, Bus FX switches/pots, Synth modes, FM piano keys, and Channel Mixers.',
      'Rebuilt sequencer track utility buttons (M, S, RND, CLR) as unified hardware keycaps with top LED bars and aligned T1..T4 triggers, Div steppers, and Quantize pots onto one clean baseline.',
    ],
  },
  {
    version: 'v1.11.1',
    date: '2026-11-26',
    title: 'Full-Height Tablet Sequencer Expansion & Playable Touch Scaling',
    highlights: [
      'Expanded the workstation chassis to fill available tablet fullscreen width and height dynamically, routing extra vertical space into taller, easier-to-play step sequencer pads and track strips.',
      'Scaled up commonly used controls—Play, REC, Reset, Full/Exit, Mixer channel meters & Mutes, Track T1..T4 triggers, Div counters, and 6-knob drum dials—to eliminate dead space and improve finger playability.',
      'Preserved zero-scroll fit on smaller 1024x640 viewports including the FM Synth piano keyboard.',
    ],
  },
  {
    version: 'v1.11.0',
    date: '2026-11-26',
    title: 'Compact 10" Tablet Fullscreen Fit, Bright Daylight Studio Palette & Uniform Knobs',
    highlights: [
      'Compacted header transport, loop bar, middle synth/Bus FX rows, channel strip, and 16-step sequencer grid so the entire workstation—including the FM Synth piano keyboard—fits cleanly on a 10-inch landscape tablet screen with zero vertical scrolling.',
      'Kept the Full / Exit fullscreen toggle button permanently accessible even while running in fullscreen mode.',
      'Unified all rotary controls onto the shared RotaryKnob component (replacing the separate Plate Reverb mini-pots) and standardized panel borders, radii, and tablet md: breakpoints.',
      'Introduced a bright daylight hardware studio palette uniting Blue, Pink, Beige, Army Green, and Purple with crisp high-contrast ink and sunlit OLED bezels.',
    ],
  },
  {
    version: 'v1.10.0',
    date: '2026-11-26',
    title: 'Joined Seq Bar, Stage-Grouped Bus FX, Curved Reverb Mix & Harmonized Hardware Palette',
    highlights: [
      'Relocated M.Track target/length and global Seq Steps (1–16) from the transport bar into the channel mix/mute bar directly above the sequencer grid.',
      'Redesigned Bus FX into compact physical stages: Comp/Duck with integrated 2:1..16:1 ratio tabs, Bus Drive with stacked Tape/Fuzz/Fold beside Crunch & Tone, and Plate Reverb controls with zero dead vertical voids.',
      'Added a nonlinear potentiometer curve on Plate Reverb Mix so the lower dial half spans 0–22% for subtle ambience while sweeping cleanly up to 100% wet.',
      'Re-themed the entire hardware interface into a harmonized Blue, Pink, Beige, Army Green, and Purple visual language.',
    ],
  },
  {
    version: 'v1.9.0',
    date: '2026-11-26',
    title: 'Ripping Stereo Plate Reverb, Low Cut, Polyrhythmic Pre-Delay & PRE/POST Routing',
    highlights: [
      'Replaced reverb HiCut with a musical logarithmic Low Cut (20..1200 Hz, default 160 Hz) to carve mud while letting bright plate sheen ring out.',
      'Added Pre-Delay (0..250 ms FREE) plus polyrhythmic SYNC mode locking pre-delay to any track (M.BEAT or T1..T4, respecting each track step division) and note multiplier (1/4..4S).',
      'Added POST / PRE routing switch placing the Plate Reverb either at the end of the chain or behind Bus Effects (Crunch, Pump, Compressor & Tone).',
      'Upgraded plate tank to 3 staggered allpasses, 4 stereo-panned prime combs, hotter return trim, and soft-saturation plate drive.',
    ],
  },
  {
    version: 'v1.8.1',
    date: '2026-11-26',
    title: 'Wide-Open Master Filter, FM Root Preservation & Bug Fixes',
    highlights: [
      'Opened end-of-chain Master Tone filter all the way to 20 kHz (OPEN by default, flat Butterworth passband up to Nyquist) with a musical logarithmic sweep down to 800 Hz.',
      'Preserved FM Synth Root note when using Patch randomization (while keeping pitch randomization active on Bass Drum, FM Snare, and Hi-Hat) and prevented REC/P-Lock Patch writes from altering FM Root.',
      'Fixed instant Root-mode keyboard audition lag, Root octave bounds at C5, multi-touch pointerId isolation during Digitakt step swipes, and Loop Recorder preview cleanup on reset.',
    ],
  },
  {
    version: 'v1.8.0',
    date: '2026-11-26',
    title: 'Digitakt Swipe-Paint, Art Deco Brass Trim & Audio Polish',
    highlights: [
      'Added Digitakt-style finger/mouse drag-to-paint across 16-step and M.Beat pads with fast-swipe step interpolation and touch-action isolation.',
      'Polished sound engine: 1.25s band-limited metallic hat buffer (eliminates open-hat loop clicks), round-robin randomized noise offsets, true stereo Pajen FM chorus, and cleaner sub-bass kick headroom.',
      'Fixed edge-case bugs: stale P-Lock target clearing on track randomize, adaptive REC gesture capture at low BPM, rapid ratchet mono-choke safety, and M.Beat length clamp.',
      'Added selective Art Deco rounded/sharp chassis geometry with champagne-brass accents, plus Changelog, Roadmap, and portable Platform Port boundaries.',
    ],
  },
  {
    version: 'v1.7.0',
    date: '2026-11-24',
    title: 'htop/Neofetch Terminal Styling, Ratchet Overhaul & Groove Taper',
    highlights: [
      'Overhauled ratchet clearing with explicit 1x (Off) brush and toggle-off ratchet cleanup across all humors including FM Synth.',
      'Scoped swing to -50%..+50% with custom logarithmic/knee potentiometer taper giving fine pocket control across +/-12%.',
      'Calibrated bus compressor threshold (-6 dB) and crunch drive (10%) defaults plus Linux htop/Neofetch status aesthetics.',
    ],
  },
  {
    version: 'v1.6.0',
    date: '2026-11-22',
    title: 'Sample-Accurate Loop Recorder & Session Folders',
    highlights: [
      'Added bar-synchronized AudioWorklet loop recorder (1..64 bars) with Wait-Bar / Instant capture.',
      'Implemented deterministic session folder & WAV naming (KAMI_<date>_<bpm>BPM_<4-char>), local directory write, Auto DL, and uncompressed PKZIP bundle.',
    ],
  },
  {
    version: 'v1.5.0',
    date: '2026-11-20',
    title: 'Seq Steps Cap, Tap Tempo Keypad, Root Mode & Plate Reverb',
    highlights: [
      'Added global Seq Steps (1..16) cap, Tap Tempo + numeric BPM keypad, FM Keyboard Root transpose mode, and equal-size Swing Mixer pots.',
      'Added low-CPU end-of-chain Schroeder/Plate Reverb with true 100% wet crossfade and up to 60s RT60 tail.',
      'Added fullscreen standalone PWA manifest support and global Reset button.',
    ],
  },
];

export const ROADMAP_MILESTONES: readonly RoadmapMilestone[] = [
  {
    phase: 'NOW',
    target: 'Core Portability & Ergonomics',
    platform: 'Web / Engine',
    summary: 'Harden decoupled DSP/sequencer core and add gesture ergonomics.',
    items: [
      'Portable AudioEnginePort, ClockSchedulerPort, and LoopStoragePort interfaces isolating React UI from Web Audio.',
      'Swipe-to-paint sequencer rows + rotary pot curves + deterministic session WAV/ZIP export.',
      'Pattern bank snapshots (save/recall 4-part kits cleanly in IndexedDB / JSON).',
    ],
  },
  {
    phase: 'NEXT',
    target: 'Android 14+ Fast Iteration',
    platform: 'Android 14+',
    summary: 'Wrap via Trusted Web Activity / Capacitor first, then bind Oboe C++ low-latency engine.',
    items: [
      'Zero-rewrite Capacitor / TWA fullscreen shell writing WAV stems straight to Android MediaStore Downloads.',
      'Native Oboe (AAudio) C++ AudioEnginePort drop-in for <10ms touch-to-sound hardware latency on Android 14+.',
      'MIDI over USB-C / BLE MIDI clock sync.',
    ],
  },
  {
    phase: 'LATER',
    target: 'Linux Desktop Studio Target',
    platform: 'Linux Desktop',
    summary: 'Package with Tauri + PipeWire/JACK C++ backend and terminal IPC control.',
    items: [
      'Tauri native Linux binary keeping identical React/Tailwind UI at ~15 MB RAM.',
      'PipeWire & JACK AudioEnginePort with per-track stereo outputs (4 buses + master) and MIDI learn.',
      'Headless CLI / OSC companion (`kami-block --headless`) matching Neofetch/htop workflow.',
    ],
  },
];
