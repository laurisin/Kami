# Changelog

All notable changes to **Kami Block** (4-Part Drum Machine & FM Groovebox) are documented here.

## [v1.18.0] — 2026-11-29
### Changed & Fixed (Zero Self-Oscillation DSP, Dual-Synced Reverb/Delay & Subdued Occult-Bauhaus UI)
- **Resonator Self-Oscillation Elimination**: Hard-clamped Resonator feedback strictly `<= 0.88` (`0.86` Snare, `0.87` Hi-Hat, `0.88` Bass Drum & FM Synth) with smooth exponential tapers, added `0.62` wet-input attenuation trim plus an internal `tanh(1.35x)/1.35` soft-knee `WaveShaperNode` inside every delay loop, and routed each summed Resonator output through a dedicated `-2.0 dB` safety `DynamicsCompressorNode` limiter before the mixer channel.
- **Dual-Synced Hybrid Reverb/Delay Architecture**: Torn down the resonant comb tank in favor of two independent beat-synced feedback delay engines (**Line A** rhythmic echo `<= 0.80` and **Line B** diffuse polyrhythmic delay `<= 0.82` into a non-resonant 4-stage staggered allpass cascade + 4 stereo-panned feedforward delay taps) with internal lowpass damping, loop soft-knee saturators, independent `SYNC`/`FREE` toggles, per-line track targets, and 7 divisions (`1/32`, `1/16T`, `1/16`, `1/8T`, `1/8`, `1/8D`, `1/4`).
- **Subdued Occult-Bauhaus & Futuristic Studio Palette**: Reframed the workstation in matte obsidian/charcoal (`#08090e` / `#0f111a` / `#12141e`) with `1px` Bauhaus hairline dividers (`#222638`), a geometric Bauhaus Occult Phase Sigil logo, calibrated radial tick marks + inner phase rings on `RotaryKnob` and `QuantizePot`, and tactical splashes of subdued neon blue (`#22d3ee`) and occult violet/magenta (`#a855f7` / `#d946ef`) limited to active triggers and telemetry.

## [v1.17.0] — 2026-11-28
### Changed & Improved (Neon Blue & Vivid Purple Minimal UI, Idle Zeroing & DSP Maturation)
- **Unified Neon Blue & Vivid Purple Studio System**: Consolidated every surface onto dark obsidian (`#070913` / `#0d1021` / `#11162b` / `#161b36`) with electric neon blue (`#00d9ff` / `#38bdf8`) for active steps, clock, sync, and signal readouts, and vivid purple (`#a855f7` / `#c084fc`) for Bus FX, modulation, and parameter locks.
- **Performance-First Minimalism**: Stripped `animate-pulse`, `backdrop-blur`, radial gradient overlays, `drop-shadow`, multi-layer `box-shadow` blur stacks, and bar transition bloat; gated oscilloscope `requestAnimationFrame` + GR reduction polling to playback and a 1.6s audition window so idle CPU rests cleanly at zero.
- **Synth DSP Refinement**: Engaged adaptive `2x` oversampling only when saturation/drive is nonzero, bypassed idle Resonator `AudioParam` automation at `0% Mix`, sharpened Bass Drum `bodyGain`/`subGain` attack ramps (`1.8 ms` / `6.5 ms`), and added smooth exponential modulator decay tails before oscillator stop on FM Snare and FM Synth.
- **Clean Branding & Target Clarity**: Replaced multi-color 4-square/5-stripe titlebar clutter with a dual-tone Neon Blue/Purple emblem and clarified the `M.BEAT` quantize target selector with a `TGT` prefix.

## [v1.16.1] — 2026-11-28
### Changed & Fixed (Black `Seq Steps` Header Placement, Explicit `QNT%` Pot, Color Polish & Bug Fixes)
- **Relocated `Seq Steps` & Removed Redundant Number Line**: Deleted the extra `Div 1-16 · Q% · Utility` + `1..16` ruler row beneath `M.BEAT` and placed a black `Seq Steps` (`1–16`) control directly in the `[seq --4x16]` header one line above `M.BEAT`.
- **Clarified Track Quantize Pot (`QNT %`) & Eliminated Gray Knob Washout**: Added explicit `QNT` + `%` labeling and colorful sky-blue/violet arc contrast inside each per-track quantize pot, replaced `opacity-50` dimming on bypassed `Bus FX` / `Plate + Echo` sections with `opacity-85` + `BYP` tags, and updated key-tracked FM Resonator `Tune` accent to army green.
- **Nocturne Violet Contrast Polish**: Deepened obsidian-plum surfaces (`#090711` void, `#141022` chassis, `#1c1630` panels, `#100c1c` wells), refined `RotaryKnob` cap gradients, and sharpened 4-beat inactive step pad grouping contrast.
- **Bug Fixes**: Switched `Seq Steps`, `Div`, `Loop Bars`, and `BPM` `-`/`+` steppers to functional state updaters so rapid clicks never drop steps; prevented live FM Synth notes from being pushed past queued future-quantized notes; and stopped `TouchSelect` portal backdrop clicks from bubbling.

## [v1.16.0] — 2026-11-28
### Changed & Fixed (Ear-Safe DSP Ceiling, Hybrid Plate + Echo, Hi-Hat Rework & Deduplicated Layout)
- **Ear-Safe Non-Oscillating Decay Ceiling (`<= 0.94`)**: Clamped Plate Reverb combs, Single-Tap Echo feedback, and all 4 per-voice Resonators strictly inside `0.92..0.94` with smooth squared tapers, internal per-comb lowpass damping filters (`7.8 kHz`), and a `-1.0 dB` master brickwall safety limiter.
- **Hi-Hat Voice & `Reso` (`Q`) Calibration**: Rebuilt the precomputed metallic oscillator bank with band-limited harmonics (`2–16 kHz`) + ring-mod sidebands so `Metallic` (`0–100%`) and `Grain` (`50–200%`) produce unmistakable sweeps, and recalibrated `Reso` (`0.7–8.0 Q`, default `2.2 Q`) with automatic gain compensation.
- **Hybrid Plate Reverb + Single-Tap Tempo Delay**: Enabled `SYNC` ON by default across `[1/16T, 1/16, 1/8T, 1/8 (default), 1/8., 1/4]`, added a dedicated stereo-panned/damped single-tap echo branch alongside the diffuse stereo plate tank, and raised `LoCut` default to `660 Hz` (`20 Hz – 3 kHz`).
- **Master Dynamics, Clean Crunch Default & Tempo-Aware Sidechain Pump**: Reset `Crunch` default to `0%`, `Thresh` to `-4 dB`, and `Makeup` to `0 dB`; upgraded `SC Pump` to dynamically scale release with BPM and duck both non-kick channels (`duckBus`) and the `Plate + Echo` wet return (`reverbDuckGain`) clicklessly (`15 ms` smoothing, zero synchronous `.disconnect()` clicks).
- **UI Layout Deduplication & Node Cleanup**: Removed duplicate mixer `M` Mute buttons and the redundant right-side `M.Track` + `Seq Steps` box from `FourChannelMixer`, consolidated `Target` into the `M.BEAT` header and placed `Seq Steps` directly beneath `M.BEAT` in `StepSequencerGrid`, rebalanced internal voice headroom (`-4 dB`), and added full `onended` intermediate node disconnection plus finished FM voice cleanup.

## [v1.15.0] — 2026-11-27
### Added (Zero-Overhead Per-Voice Harmonic Partial Resonators)
- **Native Web Audio Resonator Stage (`DelayNode` + `BiquadFilterNode` + `GainNode`)**: Added a persistent per-voice comb-filter resonator immediately prior to each track's channel fader, instantiated once per voice at initialization and modulated smoothly (`setTargetAtTime`, `15 ms` time constant) on the native C++ audio thread with strict `<= 0.97` feedback safety clamping and true `0% Mix` auto-bypass (`wetGain = 0`, `feedbackGain = 0`).
- **Four Voice-Calibrated Resonator Modes**:
  - **Bass Drum (`Sub Body`)**: `40–160 Hz` Tune, `0.00–0.94` Decay, `0–100%` Mix, `450 Hz` internal lowpass damping for tuned sub-bass tails, tablas, and log drums.
  - **FM Snare (`Wire / Shell`)**: `120–450 Hz` Tune, `0.00–0.92` Decay, `0–100%` Mix, `3200 Hz` lowpass damping for physical drum shell and snare-wire ring.
  - **Hi-Hat (`Metallic Chime`)**: `300–2000 Hz` Tune, `0.00–0.97` Decay, `0–100%` Mix, `8500 Hz` lowpass damping for Karplus-Strong metallic chimes and cowbells.
  - **FM Synth (`Pipe / Reed`)**: `55–880 Hz` Tune, `0.00–0.95` Decay, `0–100%` Mix, `2400 Hz` lowpass damping, plus a **Key-Track** selector (`OFF` / `1:1` / `-1 Oct` / `+5th`) locking `delayTime` dynamically to played FM note frequencies.
- **Collapsible Resonator Mini-Panel & Automation**: Added a compact collapsible Resonator strip inside `PartSynthPanel` with logarithmic `Tune` tapers, `BYP`/`ON` status badge, P-Lock/unlock support, and live `REC` automation while preserving resonator settings across `Patch` randomization.

## [v1.14.0] — 2026-11-27
### Changed & Fixed (Elektronauts-Inspired Sequencer Maturity, FM Transpose & Forward Quantize)
- **Transposable FM Synth `Root` + `REC` Recording (Digitone Note vs. Transpose Architecture)**: Turning the `Root` potentiometer while `REC` + `PLAY` are running commits notes cleanly into the transposable `fmNotes` lane without writing rigid `pLocks.pitch` overrides or stranding the base transpose root—so engaging the `Root` button afterwards cleanly transposes the entire newly recorded sequence across octaves and keys.
- **Forward-Only, 1-Beat-Bounded `M.BEAT` Target Quantization**: Reworked target quantization so `100%` (and probabilistic `1–99%`) quantizing against sparse targets with disabled steps (e.g., `X _ _ _ X`) never snaps notes early into the past; instead, hits snap strictly forward onto the next active future target beat within a 1-beat lookahead cap.
- **Clean Bypassed FX & Chromatic Scale Defaults**: Both the End-of-Chain `Bus FX` circuit (`BYPASSED`) and `Plate Reverb` (`BYP`) now start bypassed by default for uncolored monitoring until manually engaged, and the pattern randomizer scale defaults to `Chromatic` (`Scl:CHR`) at startup and on `Reset`.
- **Voice-Stealing & Modal Polish**: Hardened FM mono voice choking for future-scheduled quantized notes cancelled on `Stop` or humor switch, plus unified FM `P-Lock` step-pitch unlocking and `Root`/`P-Lock` modal exclusivity.

## [v1.13.0] — 2026-11-27
### Changed (Nocturne Violet Dark-Purple Hardware Theme)
- **Purple-Dominant Dark Hardware Surfaces**: Rebuilt the entire chassis, panel frames, recessed wells, titlebar gradients, and OLED screens around a unified obsidian-plum and royal-violet palette (`#0d0a16`, `#161224`, `#1f1933`, `#282040`) inspired by Dracula, Catppuccin Mocha, VS Code Shades of Purple, and Arturia Pigments.
- **Preserved Multi-Humor Accent System & Gradients**: Kept signature titlebar gradients and all five hardware accent hues—Warm Beige (`#ebd094`), Berry Pink (`#f58ab5`), Sky Blue (`#86b8f7`), Army Green (`#a3cc66`), and Luminous Purple (`#b694f5`)—calibrated for high-contrast dark-studio legibility.
- **End-to-End Component Consistency**: Updated `RotaryKnob`, `QuantizePot`, `TouchSelect`, `TransportBar`, `LoopRecorderBar`, `PartSynthPanel` (including FM piano keys), `MasterFxPanel` oscilloscope, `FourChannelMixer`, `StepSequencerGrid`, `ChangelogRoadmapModal`, `PWAControls`, and the `tty-status-bar` footer while preserving the `v1.12.0` zero-scroll tablet layout.

## [v1.12.0] — 2026-11-26
### Changed & Improved (iPad / Touchscreen Rebalancing, Touch Dropdowns & Unified Keycaps)
- **Hardware-Styled Touch Dropdowns (`TouchSelect`)**: Replaced all 4 native `<select>` boxes (Active Humor, Track `T1..T4` Humor, `M.Track` Target, and Plate `PreDly` Sync Track) with a custom portal popover offering `>=40px` tall option rows, color swatches, active checkmarks, and keyboard/outside-tap handling.
- **~10% Shorter Sequencer & Rebalanced Touch Hierarchy**: Reduced vertical sequencer dominance by ~10% and reallocated that height into roomier `TransportBar` (`Play`, `REC`, `Tempo -/+`, `TAP`, `123`, `Reset`, `Full`), `LoopRecorderBar` (`Bars`, `Next Bar`, `LOOP REC`, `DIR`, `Auto DL`, `ZIP`, `Takes`), `Bus FX` switches (`2:1..16:1`, `Tape/Fuzz/Fold`, `BYP/POST/FREE`), `28px` `xs` dials with expanded touch hit-rings, `PartSynthPanel` modes/piano, and `FourChannelMixer` faders/mutes.
- **Unified Track Utility Keycaps (`M`, `S`, `RND`, `CLR`)**: Restyled Mute, Solo, Randomize, and Clear as matching hardware keycaps with top LED indicator strips aligned cleanly alongside `T1..T4`, `TouchSelect`, `Div`, and `Q%`.

## [v1.11.1] — 2026-11-26
### Changed (Tablet Fullscreen Sequencer Expansion & Playable Rescale)
- **Full-Viewport Tablet Expansion (`flex-1` Sequencer)**: Stretched the studio chassis to fill landscape tablet screens cleanly without unused top/bottom margin bands, expanding the 4 track rows and 16-step tactile pads vertically so they are taller and much easier to play by touch.
- **Scaled Common Controls**: Enlarged `Play`, `REC`, `Reset`, `Full`/`Exit`, channel mix bars, `T1..T4` triggers, `Div`/`Q%`/`M`/`S`/`Rnd`/`Clr` buttons, and 6-knob drum potentiometers (`size="md"`) while keeping compact `1024x640` compatibility intact.

## [v1.11.0] — 2026-11-26
### Changed & Polished (Compact 10" Tablet Fullscreen, Uniform Design Language & Bright Palette)
- **Zero-Scroll 10-Inch Tablet Fullscreen Layout**: Tightened vertical spacing, `md:` two-column middle deck breakpoints, side-by-side Oscilloscope + Gain Reduction meter, and `xs` rotary sizes so the full workstation (with FM Synth + Piano Keyboard active) fits comfortably inside a 10-inch landscape viewport without scrolling.
- **Persistent Fullscreen Toggle Button**: Always keeps the `Full` / `Exit` button visible in the transport bar, including when already running in fullscreen mode.
- **Uniform Component Language**: Unified every potentiometer (including all 4 Plate Reverb pots) onto the single `RotaryKnob` component with consistent tactile rings, value badges, and keyboard/wheel curves.
- **Bright Daylight Studio Palette**: Re-styled the chassis, panels, sequencer pads, and status bar around bright porcelain, warm beige, powder blue, army green, berry pink, and lavender-purple tones with crisp dark-navy typography.

## [v1.10.0] — 2026-11-26
### Changed & Added (Layout, Bus FX Ergonomics, Curved Reverb Mix & Palette)
- **Joined `mix / mute` + `M.Track` + `Seq Steps` Directly Above Sequencer**: Uncluttered the top transport bar by uniting `M.Track` target/length and global `Seq Steps` (`1–16`) inside the channel mix/mute strip immediately above the sequencer pads.
- **Stage-Grouped Bus Effects Layout**: Eliminated vertical dead space in `Bus FX` by physically grouping `[2:1..16:1]` ratio tabs above the Comp/Duck pots, stacking `[Tape | Fuzz | Fold]` right beside `Crunch` and `Tone` on one compact row, and aligning `BYP/ON`, `POST/PRE`, and `FREE/SYNC` over the 4 Plate Reverb pots.
- **Potentiometer Taper for Reverb `Mix`**: Added an exponential dial curve (`^2.2`) so half of the rotary travel resolves fine early reverb amounts (`0%..22%`) while still reaching full `100%` wet cleanly.
- **Blue, Pink, Beige, Army Green & Purple Visual Language**: Replaced harsh neon VGA colors across chassis bevels, track accents, knobs, mixer meters, Bus FX stages, and sequencer pads with a cohesive five-tone hardware palette.

## [v1.9.0] — 2026-11-26
### Added & Changed (Plate Reverb Overhaul)
- **Variable Low Cut (`20..1200 Hz`)**: Replaced High Cut with a musical logarithmic Low Cut highpass (`160 Hz` default) so bass/mud can be carved out cleanly while keeping crisp highs intact.
- **Pre-Delay + Polyrhythmic Track Sync**: Added a variable Pre-Delay delay line (`0..250 ms` in `FREE` mode) and `SYNC` mode slaved to any track (`M.BEAT` or `T1..T4`, following that track's live polyrhythmic step count & `Seq Steps`) with `1/4` to `4S` step multipliers.
- **Switchable `POST` / `PRE` Bus FX Routing**: Added a `POST`/`PRE` routing switch to run the Plate Reverb either at the very end of the chain (`POST`) or behind Bus Effects (`PRE` — feeding Crunch, Compressor, Pump, and Tone).
- **Stereo Ripping Plate Tank**: Rebuilt the plate DSP with 3 staggered allpass diffusers, stereo-panned prime comb lines, hotter send/wet staging, wide `13.5 kHz` air, and soft `tanh` plate saturation.

## [v1.8.1] — 2026-11-26
### Changed & Fixed
- **Wide-Open End-of-Chain Filter (`OPEN` = 20 kHz)**: Master `Tone` lowpass now defaults all the way open (`20000 Hz` / `OPEN`), sweeps musically on a logarithmic curve (`800 Hz..20 kHz`), and keeps a maximally flat Butterworth passband (`Q = 0.707`) up near Nyquist when open.
- **Preserve FM Synth Root on Patch Randomize**: Randomizing an FM Synth patch preserves the track's current `Root` note (`pitch`) instead of transposing it, and omits `Root` from REC/P-Lock patch snapshots while keeping drum pitch randomization active on Kick, Snare, and Hi-Hat.
- **Root Audition, Multi-Touch & Preview Fixes**: Instantaneous Root audition when tapping FM keys in `Root` mode, clean `C4..C5` keyboard bounds at max Root `C5`, strict `pointerId` isolation for multi-touch Digitakt step swipes, and automatic loop-preview cleanup when takes are cleared or reset.

## [v1.8.0] — 2026-11-26
### Added
- **Digitakt-Style Swipe-to-Paint**: Sweep a finger or mouse across any track's 16 steps (and the 5th `M.BEAT` track) to toggle, paint `Ratch`, `Cond`, or FM `Pitch` notes smoothly without gaps via automatic intermediate-step interpolation and `touch-action: none` lock.
- **Selective Rounded Corners & Art Deco Trim**: Softly framed outer chassis (`12px`), module panels (`8px`), and bottom-rounded tactile step pads paired with razor-sharp CRT numeric wells and subtle champagne-brass Art Deco border accents.
- **In-App Changelog, Roadmap & Architecture Drawer**: Compact `[v1.8]` status-bar drawer displaying release notes, platform roadmap, and Android/Linux port boundaries without cluttering the 1-page workspace.
- **Portable Cross-Platform Ports (`src/platform/ports.ts`)**: Explicit `AudioEnginePort`, `ClockSchedulerPort`, and `LoopStoragePort` contracts separating pure TypeScript sequencing math from Web Audio/Browser APIs.

### Changed & Optimized (Audio & Engine)
- **Band-Limited Metallic Hi-Hat Buffer**: Extended cached buffer from `0.72s` to `1.25s` (eliminating open-hat loop seams completely) using additive band-limited harmonics (1st, 3rd, 5th) at zero runtime CPU overhead.
- **Round-Robin Noise Starting Offset**: Kick beater clicks, snare wires, and hi-hat noise bursts now start at randomized noise-buffer offsets to eliminate robotic flanging on 16th-note rolls and ratchets.
- **Stereo Pajen FM Chorus**: Added dual opposite-panned stereo return nodes (`-0.68` / `+0.68`) on the shared chorus bus for wide FM stereo depth without mono comb cancellation.
- **Kick & Bus Headroom Calibration**: Tuned Bass Drum `lowShelf` boost and output level staging to avoid pre-bus overshoot while skipping redundant `WaveShaperNode` allocations when drive is `0%`.

### Fixed
- **Slow-Tempo `REC` Mode Drop**: Discrete wave/mode switches now use tempo-adaptive capture windows (`computeRecGestureWindowMs`) so parameter toggles aren't lost at slow BPMs (`3–80 BPM`).
- **Stale P-Lock Target on Randomize**: Randomizing a part or all parts clears any open `P-Lock` target whose step was deactivated.
- **Master Target Length Clamp**: Keyboard `ArrowUp` and wheel events on Master Target Length now clamp cleanly to `seqLength`.
- **`ScriptProcessorNode` Fallback Alignment**: Uses `ev.playbackTime` when AudioWorklet isn't available for tighter frame sync.

## [v1.7.0] — 2026-11-24
- Added explicit `1x` (Off) ratchet clear brush and automatic ratchet cleanup when toggling steps off.
- Re-scaled global & track Swing to `-50%..+50%` with fine logarithmic/knee taper inside `+/-12%`.
- Tuned Master FX defaults (`thresh: -6 dB`, `crunch: 10%`) and added `htop`/`Neofetch` terminal accents.

## [v1.6.0] — 2026-11-22
- Added bar-synced `AudioWorklet` Loop Recorder (1–64 bars), `KAMI_<date>_<bpm>BPM_<4-char>` session naming, local folder write, and PKZIP export.

## [v1.5.0] — 2026-11-20
- Added global `Seq Steps` length (`1–16`), Tap Tempo + numeric BPM keypad, FM Keyboard `Root` transpose mode, Plate Reverb (with true `100%` wet & `60s` RT60), fullscreen standalone PWA config, and global `Reset`.
