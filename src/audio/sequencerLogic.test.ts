import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ActiveFmRecNoteGesture,
  ActiveRecGesture,
  alignPartStepToBarPhase,
  applyRatchetBrushToStep,
  applySubtleAggressiveCurve,
  bpmToBarDurationSec,
  bpmToStepDurationMs,
  buildArpNotePool,
  calculateDuckMinGain,
  calculateMultiplierStepHitTimeSec,
  calculatePartStepHitTimeSec,
  calculatePhaseLockedRatchetTimesSec,
  calculateRatchetSubHitTimesSec,
  calculateSwingDelayMs,
  CHORUS_MODES,
  clampBpm,
  clampFeedbackDelaySec,
  clampGlideTimeMs,
  clampMixerLevel,
  clampMixerPan,
  clampOctaveOffset,
  clampOctInstabilityPercent,
  clampParamValue,
  clampPartStepCount,
  clampQuantizeGridMode,
  clampQuantizePercent,
  clampRatchetCount,
  clampReverbLowCut,
  clampReverbPreDelayMs,
  clampScaleRoot,
  clampSquelchPercent,
  clampStepMultiplier,
  clampSwing,
  clampVoiceFrequencyHz,
  clearPartConditions,
  clearPartFmNotes,
  clearPartInGrid,
  clearPartPLocks,
  clearPartRatchets,
  collectActiveFmRecNote,
  collectActiveGestureLocks,
  commitRecordedFmStepNote,
  computeAdaptiveOversampleMode,
  computeArpStepDurationSec,
  computeBandlimitedMetallicSample,
  computeBassDrumPitchEnvelope,
  computeChassisViewportScale,
  computeClockBeatPulseActive,
  computeDistortionOutputTrim,
  computeDistortionSample,
  computeEchoDelayParams,
  computeEffectiveMasterToneFilter,
  computeEndOfChainMixGains,
  computeFmKeyScaleFactor,
  computeHiHatFilterTargets,
  computeInstantaneousGlideFreq,
  computeLineADecaySec,
  computeLineBReverbParams,
  computeLateStepSkipThresholdSec,
  computeLookaheadHorizonSec,
  computeMaxQuantizeLookaheadSec,
  computeProactiveMBeatLookaheadSec,
  computeWakeResumeAnchorSec,
  computeOctaveFreqScale,
  computePlateFeedbackGain,
  computePlateInputTrim,
  computePlateReverbMixGains,
  computePlateRt60Sec,
  computePlateSaturationSample,
  computePreResonatorCeilingSample,
  computeRecGestureWindowMs,
  computeResonatorLoopSaturationSample,
  computeReverbLoopSaturationSample,
  computeReverbPreDelayDivIndex,
  computeReverbPreDelaySec,
  computeSidechainEnvelopeParams,
  computeStoredFmNoteForTargetMidi,
  computeTapTempoBpm,
  computeTunedKickPitchFromNoteOctave,
  computeVoiceChorusTargets,
  computeVoicePreGainTrim,
  computeVoiceResonatorBaseFreqHz,
  computeVoiceResonatorTargets,
  countActiveSteps,
  countStepPLocks,
  createInitialSequencerState,
  dbToGain,
  DEFAULT_BPM,
  DEFAULT_FM_NOTE,
  evaluateSidechainDuck,
  ECHO_DELAY_NODE_MAX_SEC,
  ECHO_MAX_DECAY_SEC,
  ECHO_MAX_DELAY_SEC,
  ECHO_MAX_FEEDBACK,
  ECHO_WHOLE_NOTE_AT_MIN_BPM_SEC,
  findNearestMasterGridTimeSec,
  findNextMasterGridTimeSec,
  formatLineADecaySec,
  formatMasterFxValue,
  formatMixerPan,
  formatParamValue,
  formatPlateRt60,
  formatReverbPreDelayDiv,
  formatStepMultiplier,
  formatStepMultiplierWithLabel,
  formatSwingValue,
  getArpModeLabel,
  getCarrierShortTag,
  getChorusModeLabel,
  getEffectiveStepCount,
  getFmCarrierGainCompensation,
  getFmModWaveShortLabel,
  getFmRandomScaleShortLabel,
  getFmResKeyTrackLabel,
  getKnobDefinition,
  getMultiplierCycleBars,
  getMultiplierCycleEventCount,
  getMultiplierStepAtBarPhase,
  getRandomizeScopeShortLabel,
  getScaleRootLabel,
  interpolateStepIndices,
  isMasterToneFilterOpen,
  isMidiInScale,
  isPartAudible,
  isTrackQuantizeEnabled,
  knobNormToLogFreq,
  knobNormToReverbLowCut,
  knobNormToReverbMix,
  knobNormToSwing,
  knobNormToToneHz,
  logFreqToKnobNorm,
  mapTimeToTrackStepIndex,
  MAX_FM_MIDI,
  mergeArpActiveNotes,
  mergeStepPLock,
  midiToFreq,
  midiToNoteName,
  MIN_BPM,
  MIN_FM_MIDI,
  nextArpMode,
  nextArpRate,
  nextChorusMode,
  nextFmModWave,
  nextFmResKeyTrackMode,
  nextFmRandomScale,
  nextRandomizeScope,
  nextRatchetCount,
  nextScaleRoot,
  nextTrigCondition,
  normalizeBinaryQuantize,
  normalizeStepMultiplierLabel,
  paintMasterStepRange,
  paintTrackStepRange,
  parseStepMultiplierInput,
  partStepDurationSec,
  PLATE_DELAYS_SEC,
  PLATE_MAX_FEEDBACK,
  RESONATOR_FM_INPUT_TRIM,
  RESONATOR_FM_MAX_FEEDBACK,
  RESONATOR_GLOBAL_MAX_FEEDBACK,
  RESONATOR_INPUT_TRIM,
  RESONATOR_MAX_DELAY_SEC,
  RESONATOR_RENDER_QUANTUM_SAMPLES,
  REVERB_LOWCUT_MAX_HZ,
  REVERB_PRE_DELAY_DIVS,
  resolveChorusMode,
  resolveReverbPositionInChain,
  reverbLowCutToKnobNorm,
  reverbMixToKnobNorm,
  quantizeHitTimeToMasterTrack,
  randomizeFmNotes,
  randomizeHumorParams,
  randomizePartSteps,
  randomizePartTrackData,
  realignCursorAfterHorizon,
  realignMultiplierCursorAfterHorizon,
  registerPatchRecGestures,
  removeParamFromStepPLock,
  resolveEffectiveFmMidi,
  resolveEffectiveStepParams,
  resolveEffectiveTrackSwing,
  resolveMasterTargetConfig,
  resolveNextKeyboardBaseOctave,
  resolvePeerStepWriteAllowed,
  resolveQuantizedTrackStepTiming,
  selectNextArpNote,
  setStepRatchetInGrid,
  shiftTunedKickOctave,
  shouldAnimateScope,
  shouldFireScheduledTrigger,
  shouldPassSquelchGate,
  shouldSkipInactiveResonatorUpdate,
  shouldSkipLateScheduledStep,
  shouldTriggerCondition,
  getPulseGridFraction,
  snapMidiToScale,
  snapTimeToBeatPulseGridSec,
  snapTimeToGridBoundarySec,
  snapTimeToNext16thBoundarySec,
  swingToKnobNorm,
  toggleArpLatchedNote,
  toggleBinaryQuantize,
  toggleMasterStep,
  toggleStepInGrid,
  toggleStepWithRatchetCleanup,
  toggleTrackSoloWithAutoClear,
  toneHzToKnobNorm,
  warpBarPhase,
} from './sequencerLogic';
import {
  DISTORTION_MODES,
  EXPANDED_SLOT_PALETTE,
  HUMOR_DEFINITIONS,
  MASTER_FX_KNOBS,
  PLATE_REVERB_KNOBS,
  RESONATOR_DEFINITIONS,
  resolveTrackAccentColors,
  STEP_COUNT,
} from './synthConfig';

test('initial sequencer state starts clear with all 4x16 steps off, Four Humors defaults, 5th Master Beat Track at 16 steps, 1.0x multipliers, OFF quantize, Active Bus FX (-6 dB), and Active Plate+Echo (10%)', () => {
  const state = createInitialSequencerState();
  assert.equal(state.bpm, 127);
  assert.equal(state.swing, 0);
  assert.deepEqual(state.trackSwings, { track1: 0, track2: 0, track3: 0, track4: 0 });
  assert.equal(state.masterFx.bypass, false);
  assert.equal(state.masterFx.reverbBypass, false);
  assert.equal(state.masterFx.reverbMix, 10);
  assert.equal(state.masterFx.scPump, 10);
  assert.equal(state.masterFx.compThresh, -6);
  assert.equal(state.masterFx.compRatio, 2);
  assert.equal(state.masterFx.distDrive, 0);
  assert.equal(state.masterFx.makeupGain, 0);
  assert.equal(state.masterTarget, 'master');
  assert.equal(state.masterStepCount, 16);
  assert.equal(state.masterSteps.length, STEP_COUNT);
  assert.ok(state.masterSteps.every(Boolean));
  assert.deepEqual(state.quantize, { track1: 0, track2: 0, track3: 0, track4: 0 });
  assert.deepEqual(state.stepMultipliers, { track1: 1, track2: 1, track3: 1, track4: 1 });
  assert.deepEqual(state.trackHumors, {
    track1: 'kick',
    track2: 'snare',
    track3: 'hihat',
    track4: 'fmsynth',
  });
  assert.equal(state.masterVolume, 80);
  assert.equal(state.mixerLevels.track1, 80);
  assert.equal(state.mixerLevels.track2, 80);
  assert.equal(state.mixerLevels.track3, 80);
  assert.equal(state.mixerLevels.track4, 80);
  assert.equal(state.steps.track1.length, STEP_COUNT);
  assert.equal(state.steps.track2.length, STEP_COUNT);
  assert.equal(state.steps.track3.length, STEP_COUNT);
  assert.equal(state.steps.track4.length, STEP_COUNT);
  assert.equal(state.fmNotes.track1.length, STEP_COUNT);
  assert.equal(state.fmNotes.track4.length, STEP_COUNT);
  assert.ok(state.fmNotes.track4.every((n) => n === DEFAULT_FM_NOTE));
  assert.equal(state.stepCounts.track1, 16);
  assert.equal(state.stepCounts.track2, 16);
  assert.equal(state.stepCounts.track3, 16);
  assert.equal(state.stepCounts.track4, 16);
  assert.ok(state.ratchets.track1.every((r) => r === 1));
  assert.ok(state.conditions.track1.every((c) => c === '100%'));
  assert.ok(state.pLocks.track1.every((p) => p === null));
  assert.equal(countActiveSteps(state.steps, 'track1'), 0);
  assert.equal(countActiveSteps(state.steps, 'track2'), 0);
  assert.equal(countActiveSteps(state.steps, 'track3'), 0);
  assert.equal(countActiveSteps(state.steps, 'track4'), 0);
});

test('5th Master Beat Track forward-only 1-beat quantization snaps polyrhythms & sparse targets without ever firing early', () => {
  assert.equal(clampQuantizePercent(-10), 0);
  assert.equal(clampQuantizePercent(49.6), 50);
  assert.equal(clampQuantizePercent(150), 100);
  assert.equal(computeMaxQuantizeLookaheadSec(120, 16), 0.5);

  const state = createInitialSequencerState();
  const toggledMaster = toggleMasterStep(state.masterSteps, 1);
  assert.equal(toggledMaster[1], false);
  assert.equal(state.masterSteps[1], true);

  // At 120 BPM (bar = 2.0s), 16-step Master Track ticks every 0.125s: 0.0, 0.125, 0.25, 0.375...
  // A 14-tuplet step 1 hits at 2/14 = 0.142857s -> NEVER fires early at 0.125s; snaps forward to 0.25s!
  const step1Of14 = calculatePartStepHitTimeSec(0, 0, 1, 14, 120, 0);
  const next16 = findNextMasterGridTimeSec(step1Of14, 0, 16, state.masterSteps, 120, 0);
  assert.ok(Math.abs(next16 - 0.25) < 1e-9);
  assert.equal(findNearestMasterGridTimeSec(step1Of14, 0, 16, state.masterSteps, 120, 0), next16);

  // Exact match stays on its beat without skipping ahead
  const exactStep4 = calculatePartStepHitTimeSec(0, 0, 4, 16, 120, 0);
  assert.ok(Math.abs(findNextMasterGridTimeSec(exactStep4, 0, 16, state.masterSteps, 120, 0) - 0.5) < 1e-9);

  // 0% quantize leaves raw polyrhythm untouched even if rng = 0
  assert.equal(
    quantizeHitTimeToMasterTrack(step1Of14, 0, 0, 16, state.masterSteps, 120, 0, () => 0),
    step1Of14
  );

  // 100% quantize always snaps forward even if rng = 0.999
  assert.ok(
    Math.abs(
      quantizeHitTimeToMasterTrack(step1Of14, 100, 0, 16, state.masterSteps, 120, 0, () => 0.999) -
        0.25
    ) < 1e-9
  );

  // 50% quantize snaps forward when rng < 0.5 and preserves raw time when rng >= 0.5 (staggered groove)
  assert.ok(
    Math.abs(
      quantizeHitTimeToMasterTrack(step1Of14, 50, 0, 16, state.masterSteps, 120, 0, () => 0.49) -
        0.25
    ) < 1e-9
  );
  assert.equal(
    quantizeHitTimeToMasterTrack(step1Of14, 50, 0, 16, state.masterSteps, 120, 0, () => 0.51),
    step1Of14
  );

  // Master Beat Track set to 7 steps snaps 16th-note step 2 (0.25s) forward to 7-tuplet step 1 (2/7 = 0.285714s)
  const step2Of16 = calculatePartStepHitTimeSec(0, 0, 2, 16, 120, 0);
  const snappedTo7 = findNextMasterGridTimeSec(step2Of16, 0, 7, state.masterSteps, 120, 0);
  assert.ok(Math.abs(snappedTo7 - 2 / 7) < 1e-9);

  // Sparse target `X _ _ _ X` (beat 1 at 0.0s, 3 empty steps, beat 2 at 0.5s):
  // Steps inside the 3-step gap (0.125s, 0.25s, 0.375s) NEVER snap early to 0.0s — they snap forward to 0.5s
  const sparseThreeEmpty = Array(STEP_COUNT).fill(false);
  sparseThreeEmpty[0] = true;
  sparseThreeEmpty[4] = true;
  sparseThreeEmpty[8] = true;
  sparseThreeEmpty[12] = true;
  for (const rawTime of [0.125, 0.25, 0.375]) {
    const qTime = quantizeHitTimeToMasterTrack(
      rawTime,
      100,
      0,
      16,
      sparseThreeEmpty,
      120,
      0,
      () => 0.99
    );
    assert.ok(Math.abs(qTime - 0.5) < 1e-9, `expected ${rawTime}s -> 0.5s, got ${qTime}`);
  }

  // Gaps longer than 1 beat lookahead (e.g., X at 0.0s and X at 1.0s = 2 beats apart) only pull steps within 1 beat ahead
  const twoBeatGapMask = Array(STEP_COUNT).fill(false);
  twoBeatGapMask[0] = true;
  twoBeatGapMask[8] = true;
  assert.equal(findNextMasterGridTimeSec(0.125, 0, 16, twoBeatGapMask, 120, 0), 0.125);
  assert.ok(Math.abs(findNextMasterGridTimeSec(0.5, 0, 16, twoBeatGapMask, 120, 0) - 1.0) < 1e-9);

  // All target steps disabled leaves triggers untouched
  const allDisabled = Array(STEP_COUNT).fill(false);
  assert.equal(findNextMasterGridTimeSec(0.125, 0, 16, allDisabled, 120, 0), 0.125);

  // Track target mode respects track1 step count and active steps
  state.masterTarget = 'track1';
  state.stepCounts.track1 = 8;
  state.steps.track1[0] = true;
  state.steps.track1[4] = true;
  const resolved = resolveMasterTargetConfig(state);
  assert.equal(resolved.stepCount, 8);
  const nearBarMiddle = findNextMasterGridTimeSec(0.85, 0, resolved.stepCount, resolved.activeMask, 120, 0);
  assert.ok(Math.abs(nearBarMiddle - 1.0) < 1e-9);
});

test('Four Humors allows assigning any humor to all 4 track slots independently', () => {
  const state = createInitialSequencerState();
  state.trackHumors = {
    track1: 'fmsynth',
    track2: 'fmsynth',
    track3: 'fmsynth',
    track4: 'fmsynth',
  };
  state.params.track1.fmsynth.carrierWave = 'supersaw';
  state.params.track2.fmsynth.carrierWave = 'triangle';
  assert.equal(state.params.track1.fmsynth.carrierWave, 'supersaw');
  assert.equal(state.params.track2.fmsynth.carrierWave, 'triangle');
  assert.equal(state.params.track4.fmsynth.glideOn, 'off');
  assert.equal(state.params.track4.fmsynth.glideTime, 35);
});

test('FM Synth monophonic portamento math clamps 0-150ms and computes exponential pitch trajectory', () => {
  assert.equal(clampGlideTimeMs(-25), 0);
  assert.equal(clampGlideTimeMs(0), 0);
  assert.equal(clampGlideTimeMs(82.4), 82);
  assert.equal(clampGlideTimeMs(150), 150);
  assert.equal(clampGlideTimeMs(400), 150);

  // Midpoint of 100ms exponential glide from 220 Hz to 440 Hz should be geometric mean ~311.13 Hz
  const mid = computeInstantaneousGlideFreq(220, 440, 1.0, 0.1, 1.05);
  assert.ok(Math.abs(mid - 220 * Math.SQRT2) < 1e-6);

  // Completed glide returns target frequency; zero glide returns target frequency
  assert.equal(computeInstantaneousGlideFreq(220, 440, 1.0, 0.1, 1.15), 440);
  assert.equal(computeInstantaneousGlideFreq(220, 440, 1.0, 0, 1.02), 440);

  // Carrier short tags for per-step P-Lock display
  assert.equal(getCarrierShortTag('supersaw'), 'SS');
  assert.equal(getCarrierShortTag('triangle'), 'TR');
  assert.equal(getCarrierShortTag('sawtooth'), 'SW');
  assert.equal(getCarrierShortTag('square'), 'SQ');
  assert.equal(getCarrierShortTag('sine'), 'SN');
});

test('BPM 3..333 timing and -50 to +50 swing calculations + fine +/-12% knob curve are accurate', () => {
  assert.equal(clampBpm(1), 3);
  assert.equal(clampBpm(3), 3);
  assert.equal(clampBpm(333), 333);
  assert.equal(clampBpm(500), 333);
  assert.equal(clampSwing(-150), -50);
  assert.equal(clampSwing(-50), -50);
  assert.equal(clampSwing(50), 50);
  assert.equal(clampSwing(150), 50);
  assert.equal(formatSwingValue(-50), '-50%');
  assert.equal(formatSwingValue(0), '0%');
  assert.equal(formatSwingValue(50), '+50%');

  // Fine lower +/-12% pocket takes up 56% of normalized knob travel and round-trips all integers [-50..+50]
  assert.equal(swingToKnobNorm(-50), 0);
  assert.equal(swingToKnobNorm(0), 0.5);
  assert.equal(swingToKnobNorm(50), 1);
  assert.ok(swingToKnobNorm(12) - 0.5 >= 0.27); // >= 54% of upper half travel for 0..12%
  for (let s = -50; s <= 50; s++) {
    assert.equal(knobNormToSwing(swingToKnobNorm(s)), s);
  }

  assert.equal(bpmToStepDurationMs(120), 125); // 60000 / 120 / 4 = 125ms
  assert.equal(bpmToStepDurationMs(3), 5000); // 60000 / 3 / 4 = 5000ms
  assert.equal(bpmToBarDurationSec(120), 2.0); // 4 beats at 120 BPM = 2.0s
  assert.equal(calculateSwingDelayMs(0, 125, 20), 0);
  assert.equal(calculateSwingDelayMs(1, 125, 20), 25);
  assert.equal(calculateSwingDelayMs(1, 125, -50), -62.5);
  assert.equal(calculateSwingDelayMs(2, 125, 50), 0);
  assert.equal(calculateSwingDelayMs(3, 125, 140), 62.5); // clamped at +50%

  // Lookahead horizon expands for negative swing so slow BPMs don't miss step 1
  const horizon = computeLookaheadHorizonSec(0, 0.1, 3, -50);
  assert.ok(horizon > 2.5 && horizon < 3.0);
});

test('polyrhythmic bar distribution (1-16) evenly divides 1 bar and stays monotonic across all swing values', () => {
  assert.equal(clampPartStepCount(0), 1);
  assert.equal(clampPartStepCount(20), 16);
  assert.equal(clampPartStepCount(11), 11);

  // At 120 BPM, 1 bar = 2.0s. With 11 steps, each step = 2/11 sec; with 9 steps, 2/9 sec
  assert.ok(Math.abs(partStepDurationSec(120, 11) - 2 / 11) < 1e-9);
  assert.ok(Math.abs(partStepDurationSec(120, 9) - 2 / 9) < 1e-9);

  // Across all divisions 1..16 and extreme swings (-50, 0, +50), step times are strictly monotonic
  for (const division of [1, 3, 5, 7, 9, 11, 12, 16]) {
    for (const swing of [-50, -25, 0, 25, 50]) {
      let prev = -1;
      for (let bar = 0; bar < 2; bar++) {
        for (let step = 0; step < division; step++) {
          const t = calculatePartStepHitTimeSec(0, bar, step, division, 120, swing);
          assert.ok(
            t > prev,
            `Expected monotonic time for div=${division}, swing=${swing}, bar=${bar}, step=${step}`
          );
          prev = t;
        }
      }
      // Step 0 of bar 1 always lands cleanly on bar boundary (2.0s) regardless of division or swing
      const bar1Start = calculatePartStepHitTimeSec(0, 1, 0, division, 120, swing);
      assert.ok(Math.abs(bar1Start - 2.0) < 1e-9);
    }
  }

  // Bar-phase alignment when switching divisions mid-playback
  const aligned = alignPartStepToBarPhase(2.5, 9);
  assert.deepEqual(aligned, { barIndex: 2, stepIndex: 5 });

  // Groove consistency across tuplets
  assert.equal(warpBarPhase(0.25, 40), 0.25);
  assert.equal(warpBarPhase(0.5, -45), 0.5);
  assert.ok(Math.abs(calculatePartStepHitTimeSec(0, 0, 1, 8, 120, 40) - 0.25) < 1e-9);
  assert.ok(Math.abs(calculatePartStepHitTimeSec(0, 0, 2, 16, 120, 40) - 0.25) < 1e-9);
  assert.ok(Math.abs(calculatePartStepHitTimeSec(0, 0, 3, 12, 120, 40) - 0.5) < 1e-9);
  assert.ok(Math.abs(calculatePartStepHitTimeSec(0, 0, 1, 16, 120, 50) - 0.1875) < 1e-9);
});

test('step ratchets subdivide swung step pockets cleanly and clear properly', () => {
  assert.equal(clampRatchetCount(5), 4);
  assert.equal(nextRatchetCount(1), 2);
  assert.equal(nextRatchetCount(4), 6);
  assert.equal(nextRatchetCount(8), 1);

  const hitsNoSwing = calculateRatchetSubHitTimesSec(1.0, 0, 16, 120, 0, 4);
  assert.equal(hitsNoSwing.length, 4);
  assert.ok(Math.abs(hitsNoSwing[0] - 1.0) < 1e-9);
  assert.ok(Math.abs(hitsNoSwing[3] - 1.09375) < 1e-9);

  const hitsSwung16 = calculateRatchetSubHitTimesSec(0, 0, 16, 120, 50, 3);
  assert.equal(hitsSwung16.length, 3);
  assert.ok(Math.abs(hitsSwung16[1] - 0.0625) < 1e-9);
  assert.ok(Math.abs(hitsSwung16[2] - 0.125) < 1e-9);

  const step0Time = calculatePartStepHitTimeSec(0, 0, 0, 9, 120, 50);
  const step1Time = calculatePartStepHitTimeSec(0, 0, 1, 9, 120, 50);
  const hitsSwung9 = calculateRatchetSubHitTimesSec(step0Time, 0, 9, 120, 50, 3);
  assert.equal(hitsSwung9.length, 3);
  assert.ok(Math.abs(hitsSwung9[1] - (step0Time + (step1Time - step0Time) / 3)) < 1e-9);
  assert.ok(hitsSwung9[2] < step1Time);

  const state = createInitialSequencerState();
  const withRatchet = setStepRatchetInGrid(state.ratchets, 'track3', 2, 6);
  assert.equal(withRatchet.track3[2], 6);
  assert.equal(state.ratchets.track3[2], 1);
  const cleared = clearPartRatchets(withRatchet, 'track3');
  assert.equal(cleared.track3[2], 1);

  // Ratchet 1x brush turns off locked FM ratchets while keeping active step ON, and step toggle-off cleans stale ratchets
  const fmStepOn = toggleStepInGrid(state.steps, 'track4', 3);
  const painted4x = applyRatchetBrushToStep(fmStepOn, state.ratchets, 'track4', 3, 4);
  assert.equal(painted4x.steps.track4[3], true);
  assert.equal(painted4x.ratchets.track4[3], 4);
  const clearedBy1xBrush = applyRatchetBrushToStep(painted4x.steps, painted4x.ratchets, 'track4', 3, 1);
  assert.equal(clearedBy1xBrush.steps.track4[3], true);
  assert.equal(clearedBy1xBrush.ratchets.track4[3], 1);
  const toggledOff = toggleStepWithRatchetCleanup(painted4x.steps, painted4x.ratchets, 'track4', 3);
  assert.equal(toggledOff.steps.track4[3], false);
  assert.equal(toggledOff.ratchets.track4[3], 1);
});

test('step toggling, division step counting, and clearing work immutably', () => {
  const state = createInitialSequencerState();
  const withSnare = toggleStepInGrid(state.steps, 'track2', 4);
  const withSnareOutOfRange = toggleStepInGrid(withSnare, 'track2', 12);
  const toggled = toggleStepInGrid(withSnareOutOfRange, 'track1', 0);
  assert.equal(toggled.track1[0], true);
  assert.equal(state.steps.track1[0], false);
  assert.equal(countActiveSteps(toggled, 'track2', 9), 1);
  assert.equal(countActiveSteps(toggled, 'track2', 16), 2);

  const cleared = clearPartInGrid(toggled, 'track1');
  assert.equal(countActiveSteps(cleared, 'track1'), 0);
  assert.equal(countActiveSteps(cleared, 'track2', 9), 1);
});

test('mute and solo audibility rules resolve correctly', () => {
  const muted = { track1: true, track2: false, track3: false, track4: false };
  const soloed = { track1: false, track2: false, track3: false, track4: false };

  assert.equal(isPartAudible('track1', muted, soloed), false);
  assert.equal(isPartAudible('track2', muted, soloed), true);

  const soloSnare = { track1: false, track2: true, track3: false, track4: false };
  assert.equal(isPartAudible('track1', muted, soloSnare), false);
  assert.equal(isPartAudible('track2', muted, soloSnare), true);
  assert.equal(isPartAudible('track3', muted, soloSnare), false);
});

test('parameter clamping, formatting, and FM saw wave gain compensation', () => {
  const kickPitch = getKnobDefinition('kick', 'pitch')!;
  assert.equal(clampParamValue(kickPitch, 10), 34);
  assert.equal(clampParamValue(kickPitch, 120), 80);
  assert.equal(formatParamValue(kickPitch, 46), '46 Hz');

  const snareRatio = getKnobDefinition('snare', 'ratio')!;
  assert.equal(clampParamValue(snareRatio, 2.74), 2.7);
  assert.equal(formatParamValue(snareRatio, 2.7), '2.7x');

  const hihatCutoff = getKnobDefinition('hihat', 'cutoff')!;
  assert.equal(formatParamValue(hihatCutoff, 7200), '7.2kHz');

  const fmRoot = getKnobDefinition('fmsynth', 'pitch')!;
  assert.equal(formatParamValue(fmRoot, 48), 'C3');
  assert.equal(midiToNoteName(69), 'A4');
  assert.equal(Math.round(midiToFreq(69)), 440);

  // Sawtooth carrier is attenuated relative to sine/triangle to prevent loudness jump
  assert.ok(
    getFmCarrierGainCompensation('sawtooth') < getFmCarrierGainCompensation('triangle')
  );
  assert.ok(
    getFmCarrierGainCompensation('triangle') < getFmCarrierGainCompensation('sine')
  );

  // Kick has 9 knobs (with Swp Amt, Swp Time, Squelch & Oct Instab); Snare & Hi-Hat have 8; FM Synth has 10 (including Drive, Glide, Squelch & Oct Instab)
  assert.equal(HUMOR_DEFINITIONS.kick.knobs.length, 9);
  assert.equal(HUMOR_DEFINITIONS.snare.knobs.length, 8);
  assert.equal(HUMOR_DEFINITIONS.hihat.knobs.length, 8);
  assert.equal(HUMOR_DEFINITIONS.fmsynth.knobs.length, 10);
  assert.ok(getKnobDefinition('kick', 'squelch'));
  assert.ok(getKnobDefinition('snare', 'squelch'));
  assert.ok(getKnobDefinition('hihat', 'squelch'));
  assert.ok(getKnobDefinition('fmsynth', 'squelch'));
  assert.ok(getKnobDefinition('kick', 'octInstability'));
  assert.ok(getKnobDefinition('snare', 'octInstability'));
  assert.ok(getKnobDefinition('hihat', 'octInstability'));
  assert.ok(getKnobDefinition('fmsynth', 'octInstability'));
  assert.ok(getKnobDefinition('fmsynth', 'drive'));
  const glideDef = getKnobDefinition('fmsynth', 'glideTime')!;
  assert.equal(glideDef.min, 0);
  assert.equal(glideDef.max, 150);
  assert.equal(formatParamValue(glideDef, 75), '75 ms');
});

test('randomizePartSteps returns 16 booleans deterministically with seeded rng', () => {
  let seed = 0.2;
  const deterministicRng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const pattern = randomizePartSteps('kick', deterministicRng);
  assert.equal(pattern.length, 16);
  assert.ok(pattern.every((v) => typeof v === 'boolean'));
});

test('Elektron trig conditions, per-step carrier waveform parameter locks, mixer clamping, and square/supersaw FM carrier compensation', () => {
  assert.equal(clampMixerLevel(-10), 0);
  assert.equal(clampMixerLevel(140), 100);
  assert.equal(nextTrigCondition('100%'), '75%');
  assert.equal(nextTrigCondition('4:4'), '100%');

  // Cycle A:B conditions
  assert.equal(shouldTriggerCondition('1:2', 0), true);
  assert.equal(shouldTriggerCondition('1:2', 1), false);
  assert.equal(shouldTriggerCondition('2:2', 1), true);
  assert.equal(shouldTriggerCondition('1:4', 0), true);
  assert.equal(shouldTriggerCondition('1:4', 2), false);
  assert.equal(shouldTriggerCondition('4:4', 3), true);
  assert.equal(shouldTriggerCondition('4:4', 2), false);

  // Probability conditions
  assert.equal(shouldTriggerCondition('50%', 0, () => 0.49), true);
  assert.equal(shouldTriggerCondition('50%', 0, () => 0.51), false);
  assert.equal(shouldTriggerCondition('25%', 0, () => 0.2), true);
  assert.equal(shouldTriggerCondition('25%', 0, () => 0.3), false);

  // Parameter Locks merge cleanly per step without mutating base track params
  const state = createInitialSequencerState();
  const step0 = resolveEffectiveStepParams(state.params.track4.fmsynth, {
    carrierWave: 'supersaw',
    drive: 65,
  });
  const step2 = resolveEffectiveStepParams(state.params.track4.fmsynth, {
    carrierWave: 'triangle',
  });
  assert.equal(step0.carrierWave, 'supersaw');
  assert.equal(step0.drive, 65);
  assert.equal(step2.carrierWave, 'triangle');
  assert.equal(state.params.track4.fmsynth.drive, 0);
  assert.equal(countStepPLocks(null), 0);
  assert.equal(countStepPLocks({ drive: 65, pitch: 55 }), 2);

  state.conditions.track2[4] = '4:4';
  const clearedConds = clearPartConditions(state.conditions, 'track2');
  assert.equal(clearedConds.track2[4], '100%');

  state.pLocks.track1[0] = { decay: 700 };
  const clearedLocks = clearPartPLocks(state.pLocks, 'track1');
  assert.equal(clearedLocks.track1[0], null);

  // Square & Supersaw FM carrier modes exist and stay gain-compensated
  const fmModes = HUMOR_DEFINITIONS.fmsynth.modeOptions.map((m) => m.value);
  assert.deepEqual(fmModes, ['sine', 'triangle', 'sawtooth', 'square', 'supersaw']);
  assert.ok(getFmCarrierGainCompensation('supersaw') < getFmCarrierGainCompensation('sawtooth'));
  assert.ok(getFmCarrierGainCompensation('square') < getFmCarrierGainCompensation('triangle'));
});

test('end-of-chain Master FX math computes distortion, sidechain ducking, and formatting', () => {
  assert.equal(Math.round(dbToGain(0) * 100) / 100, 1);
  assert.ok(dbToGain(6) > 1.9);
  assert.equal(calculateDuckMinGain(0), 1);
  // 100% SC PUMP T1 targets musical -14 dB (~0.1995 linear gain)
  assert.equal(Number(calculateDuckMinGain(100).toFixed(2)), 0.2);

  assert.equal(computeDistortionSample(0.5, 0, 'tape'), 0.5);
  const tapeMid = computeDistortionSample(0.35, 80, 'tape');
  assert.ok(tapeMid > 0.7 && tapeMid <= 1.0);
  assert.ok(Math.abs(computeDistortionSample(0.8, 90, 'fuzz')) <= 0.92);
  assert.ok(Math.abs(computeDistortionSample(0.8, 90, 'fold')) <= 1);

  const threshDef = MASTER_FX_KNOBS.find((k) => k.key === 'compThresh')!;
  const makeupDef = MASTER_FX_KNOBS.find((k) => k.key === 'makeupGain')!;
  const toneDef = MASTER_FX_KNOBS.find((k) => k.key === 'distTone')!;
  assert.equal(formatMasterFxValue(threshDef, -18), '-18 dB');
  assert.equal(formatMasterFxValue(makeupDef, 4), '+4 dB');
  assert.equal(formatMasterFxValue(toneDef, 9800), '9.8k');

  assert.deepEqual(computeEndOfChainMixGains(false), {
    fxReturnGain: 1,
    dryBypassGain: 0,
    sidechainActive: true,
  });
  assert.deepEqual(computeEndOfChainMixGains(true), {
    fxReturnGain: 0,
    dryBypassGain: 1,
    sidechainActive: false,
  });
});

test('per-step sample-and-hold automation recording captures active gestures per trigger without overwriting later bars', () => {
  const gestures = new Map<string, ActiveRecGesture>();
  gestures.set('track4:cutoff', {
    trackId: 'track4',
    humorId: 'fmsynth',
    key: 'cutoff',
    value: 1450,
    expiresAt: 1360,
  });
  gestures.set('track4:modIndex', {
    trackId: 'track4',
    humorId: 'fmsynth',
    key: 'modIndex',
    value: 620,
    expiresAt: 1100, // expired by t=1200
  });
  gestures.set('track1:cutoff', {
    trackId: 'track1',
    humorId: 'kick',
    key: 'cutoff',
    value: 320,
    expiresAt: 1500,
  });

  // Only active gestures matching (track4, fmsynth) at nowMs=1200 are captured; expired entries are pruned
  const captured = collectActiveGestureLocks(gestures, 'track4', 'fmsynth', 1200);
  assert.deepEqual(captured, { cutoff: 1450 });
  assert.equal(gestures.has('track4:modIndex'), false);
  assert.equal(gestures.has('track1:cutoff'), true);

  // When gesture expires, subsequent triggers capture null so earlier step locks stay untouched
  const afterExpiry = collectActiveGestureLocks(gestures, 'track4', 'fmsynth', 1500);
  assert.equal(afterExpiry, null);

  // Merging captured snapshots immutably locks only the triggered step
  const state = createInitialSequencerState();
  const lockStep0 = mergeStepPLock(state.pLocks, 'track4', 0, { cutoff: 1450 });
  const lockStep2 = mergeStepPLock(lockStep0, 'track4', 2, { cutoff: 780, modWave: 'triangle' });
  assert.deepEqual(lockStep2.track4[0], { cutoff: 1450 });
  assert.equal(lockStep2.track4[1], null);
  assert.deepEqual(lockStep2.track4[2], { cutoff: 780, modWave: 'triangle' });
  assert.equal(state.pLocks.track4[0], null);
});

test('Pajen/Digitone FM extensions preserve subtle previous defaults and provide clean modulator/key-scale behavior', () => {
  const state = createInitialSequencerState();
  assert.equal(state.params.track4.fmsynth.chorusMode, 'off');
  assert.equal(state.params.track4.fmsynth.modWave, 'sine');

  assert.equal(nextFmModWave('sine'), 'triangle');
  assert.equal(nextFmModWave('triangle'), 'sawtooth');
  assert.equal(nextFmModWave('sawtooth'), 'sine');
  assert.equal(getFmModWaveShortLabel('sine'), 'SIN');
  assert.equal(getFmModWaveShortLabel('triangle'), 'TRI');
  assert.equal(getFmModWaveShortLabel('sawtooth'), 'SAW');

  // Bass notes preserve 100% FM index while upper octaves gently scale down to avoid digital aliasing/mud
  assert.equal(computeFmKeyScaleFactor(110), 1.0);
  assert.equal(computeFmKeyScaleFactor(260), 1.0);
  const highFactor = computeFmKeyScaleFactor(1040);
  assert.ok(highFactor > 0.45 && highFactor < 0.7);
});

test('Swing Mixer combines global and per-track swing offsets within [-50, +50] and propagates target swing', () => {
  assert.equal(resolveEffectiveTrackSwing(0, 0), 0);
  assert.equal(resolveEffectiveTrackSwing(0, 24), 24);
  assert.equal(resolveEffectiveTrackSwing(15, 24), 39);
  assert.equal(resolveEffectiveTrackSwing(35, 30), 50);
  assert.equal(resolveEffectiveTrackSwing(-35, -30), -50);
  assert.equal(resolveEffectiveTrackSwing(30, -30), 0);

  const state = createInitialSequencerState();
  state.swing = 15;
  state.trackSwings.track3 = 20;
  state.masterTarget = 'track3';
  const cfg = resolveMasterTargetConfig(state);
  assert.equal(cfg.targetSwing, 35);
});

test('End-of-Chain FX curve gives fine subtle resolution in lower 30% and steep aggressive pump in upper 70%', () => {
  assert.equal(applySubtleAggressiveCurve(0), 0);
  assert.equal(applySubtleAggressiveCurve(100), 1);

  const at15 = applySubtleAggressiveCurve(15);
  const at30 = applySubtleAggressiveCurve(30);
  const at65 = applySubtleAggressiveCurve(65);
  const at90 = applySubtleAggressiveCurve(90);

  // Lower 30% occupies only 16% of total depth for fine subtle control
  assert.ok(Math.abs(at15 - 0.08) < 1e-6);
  assert.ok(Math.abs(at30 - 0.16) < 1e-6);
  // Upper 70% ramps progressively up to full intensity
  assert.ok(at65 > at30 && at65 < at90 && at90 < 1.0);

  // v3.6 SC PUMP T1 perceptual dB curve: 0% OFF -> 100% -14 dB (~0.1995)
  const duck15 = calculateDuckMinGain(15);
  const duck30 = calculateDuckMinGain(30);
  const duck75 = calculateDuckMinGain(75);
  const duck100 = calculateDuckMinGain(100);
  assert.ok(duck15 > 0.8 && duck15 < 0.92);
  assert.ok(duck30 > 0.6 && duck30 < 0.78);
  assert.ok(duck75 > 0.25 && duck75 < 0.42);
  assert.equal(Number(duck100.toFixed(2)), 0.2);
});

test('FM Synth starts flat on neutral C3, randomizes FM notes by scale & scope, and randomizes synth patches cleanly', () => {
  const state = createInitialSequencerState();
  assert.ok(state.fmNotes.track4.every((n) => n === 48));
  assert.equal(resolveEffectiveFmMidi(48, 48), 48);
  assert.equal(resolveEffectiveFmMidi(48, 60), 60);
  assert.equal(resolveEffectiveFmMidi(36, 36), 24);
  assert.equal(resolveEffectiveFmMidi(undefined, 55), 55);

  assert.equal(nextFmRandomScale('minor'), 'penta');
  assert.equal(nextFmRandomScale('chrom'), 'minor');
  assert.equal(getFmRandomScaleShortLabel('phryg'), 'PHR');

  assert.equal(nextRandomizeScope('pattern'), 'groove');
  assert.equal(nextRandomizeScope('chaos'), 'pattern');
  assert.equal(getRandomizeScopeShortLabel('groove'), '+LCK');

  let seed = 0.37;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  // Randomizing FM track in 'pattern' scope produces varied scale notes & at least 1 active step within division
  const fmGen = randomizePartTrackData({
    humorId: 'fmsynth',
    stepCount: 7,
    scale: 'penta',
    scope: 'pattern',
    rng,
  });
  assert.ok(fmGen.steps.slice(0, 7).some(Boolean));
  assert.ok(fmGen.steps.slice(7).every((s) => !s));
  assert.ok(fmGen.fmNotes && new Set(fmGen.fmNotes).size > 2);
  const pentaSet = new Set([0, 3, 5, 7, 10]);
  assert.ok(fmGen.fmNotes!.every((n) => pentaSet.has(((n % 12) + 12) % 12)));

  // Clearing FM notes returns all 16 steps back to neutral C3 (48)
  const modifiedLanes = { ...state.fmNotes, track4: fmGen.fmNotes! };
  const resetLanes = clearPartFmNotes(modifiedLanes, 'track4');
  assert.ok(resetLanes.track4.every((n) => n === 48));

  // Chaos mode populates wider range notes + P-locks / ratchets / conditions
  const fmNotesChaos = randomizeFmNotes('chrom', 'chaos', rng);
  assert.equal(fmNotesChaos.length, 16);
  assert.ok(fmNotesChaos.every((n) => n >= 36 && n <= 72));

  const chaosGen = randomizePartTrackData({
    humorId: 'fmsynth',
    stepCount: 16,
    scale: 'minor',
    scope: 'chaos',
    rng,
  });
  assert.ok(chaosGen.pLocks.some((lock) => lock !== null));

  // Synth patch randomizer produces valid clamped parameters for every Humor
  for (const humorId of ['kick', 'snare', 'hihat', 'fmsynth'] as const) {
    const patch = randomizeHumorParams(humorId, rng);
    const def = HUMOR_DEFINITIONS[humorId];
    assert.ok(def.modeOptions.some((o) => o.value === patch[def.modeKey]));
    for (const knob of def.knobs) {
      const val = Number(patch[knob.key]);
      assert.ok(val >= knob.min && val <= knob.max, `${humorId}.${knob.key} out of range: ${val}`);
    }
  }
});

test('Patch REC captures one-shot randomized patch onto next trigger, single-param P-lock unlock works cleanly, and FM ribbon compensates transposed Root', () => {
  const gestures = new Map<string, ActiveRecGesture>();
  const patch = randomizeHumorParams('fmsynth', () => 0.42);
  registerPatchRecGestures(gestures, 'track4', 'fmsynth', patch, 1000, 2500);

  // First step trigger captures the full randomized patch and consumes the one-shot entries
  const firstCapture = collectActiveGestureLocks(gestures, 'track4', 'fmsynth', 1200);
  assert.ok(firstCapture !== null);
  assert.equal(firstCapture.carrierWave, patch.carrierWave);
  assert.equal(firstCapture.fmIndex, patch.fmIndex);
  assert.equal(gestures.size, 0);

  // Next trigger does not re-capture the consumed Patch snapshot
  const secondCapture = collectActiveGestureLocks(gestures, 'track4', 'fmsynth', 1325);
  assert.equal(secondCapture, null);

  // Single-parameter unlock removes only that key and resets step lock to null when empty
  const state = createInitialSequencerState();
  const locked = mergeStepPLock(state.pLocks, 'track4', 2, {
    carrierWave: 'supersaw',
    drive: 65,
  });
  const unlockedDrive = removeParamFromStepPLock(locked, 'track4', 2, 'drive');
  assert.deepEqual(unlockedDrive.track4[2], { carrierWave: 'supersaw' });
  const unlockedAll = removeParamFromStepPLock(unlockedDrive, 'track4', 2, 'carrierWave');
  assert.equal(unlockedAll.track4[2], null);

  // Tapping E3 (52) when Root is transposed to D3 (50) compensates stored step note so audio & display resolve to E3 (52)
  const stored = computeStoredFmNoteForTargetMidi(52, 50);
  assert.equal(stored, 50);
  assert.equal(resolveEffectiveFmMidi(stored, 50), 52);
});

test('Dual-Synced Reverb & Echo supports 660Hz Low Cut, PRE/POST Bus FX, independent Line A & Line B sync divisions (1/32..1/4), and strict <=0.82 safety ceiling', () => {
  const fresh = createInitialSequencerState();
  assert.equal(fresh.masterFx.reverbBypass, false);
  assert.equal(fresh.masterFx.reverbPosition, 'post');
  assert.equal(fresh.masterFx.reverbMix, 10);
  assert.equal(fresh.masterFx.reverbDecay, 48);
  assert.equal(fresh.masterFx.reverbLowCut, 660);
  assert.equal(fresh.masterFx.reverbPreDelaySync, true);
  assert.equal(fresh.masterFx.reverbPreDelayMs, 12);
  assert.equal(fresh.masterFx.reverbPreDelayTrack, 'track1');
  assert.equal(fresh.masterFx.reverbPreDelayDiv, 2); // 1/8
  assert.equal(fresh.masterFx.reverbLineBSync, true);
  assert.equal(fresh.masterFx.reverbLineBMs, 42);
  assert.equal(fresh.masterFx.reverbLineBTrack, 'master');
  assert.equal(fresh.masterFx.reverbLineBDiv, 3); // 1/8D polyrhythmic default

  // When bypassed (or mix <= 0.5), dryGain=1, wetGain=0, and active=false
  assert.deepEqual(computePlateReverbMixGains(true, 50), { dryGain: 1, wetGain: 0, active: false });
  assert.deepEqual(computePlateReverbMixGains(false, 0), { dryGain: 1, wetGain: 0, active: false });

  // True 0..100% Dry/Wet crossfade: at 100% mix, dryGain drops to literal 0.0 (100% pure wet)
  const midMix = computePlateReverbMixGains(false, 50);
  assert.equal(midMix.active, true);
  assert.ok(midMix.dryGain > 0.65 && midMix.dryGain < 0.75);
  assert.ok(midMix.wetGain > 0.65 && midMix.wetGain < 0.72);
  const fullWet = computePlateReverbMixGains(false, 100);
  assert.equal(fullWet.active, true);
  assert.equal(fullWet.dryGain, 0);
  assert.equal(fullWet.wetGain, 0.96);

  // Decay scales smoothly up to 18.0s on Line A Echo (feedback <= 0.84) and <= 0.78 on Line B Plate tank (anti-self-oscillation)
  assert.equal(PLATE_MAX_FEEDBACK, 0.78);
  assert.equal(ECHO_MAX_FEEDBACK, 0.84);
  assert.equal(ECHO_MAX_DECAY_SEC, 18.0);
  assert.ok(computePlateRt60Sec(0) >= 0.25);
  const maxRt60 = computePlateRt60Sec(100);
  assert.ok(maxRt60 > 2.0 && maxRt60 <= 4.8);
  assert.equal(formatPlateRt60(100), `${maxRt60.toFixed(1)}s`);
  const decayDef = PLATE_REVERB_KNOBS.find((k) => k.key === 'reverbDecay')!;
  assert.equal(formatMasterFxValue(decayDef, 100), '18.0s');
  for (const delaySec of PLATE_DELAYS_SEC) {
    const fb = computePlateFeedbackGain(100, delaySec);
    assert.ok(fb >= 0.68 && fb <= PLATE_MAX_FEEDBACK, `tap/tank fb ${fb} exceeded 0.78`);
  }
  const lineBMax = computeLineBReverbParams(100);
  assert.ok(lineBMax.feedbackGain <= 0.78 && lineBMax.inputTrim < 1);
  assert.ok(computePlateInputTrim(100) < computePlateInputTrim(48));

  // Low-cut clamps [20..3000 Hz] in 10 Hz steps and sweeps logarithmically
  assert.equal(REVERB_LOWCUT_MAX_HZ, 3000);
  assert.equal(clampReverbLowCut(5), 20);
  assert.equal(clampReverbLowCut(4500), 3000);
  assert.equal(clampReverbLowCut(664), 660);
  assert.equal(reverbLowCutToKnobNorm(20), 0);
  assert.equal(reverbLowCutToKnobNorm(3000), 1);
  assert.equal(knobNormToReverbLowCut(0), 20);
  assert.equal(knobNormToReverbLowCut(1), 3000);
  const lowMid = knobNormToReverbLowCut(0.5);
  assert.ok(lowMid >= 230 && lowMid <= 260, `log midpoint ~245 Hz, got ${lowMid}`);

  const lowCutDef = PLATE_REVERB_KNOBS.find((k) => k.key === 'reverbLowCut')!;
  assert.equal(formatMasterFxValue(lowCutDef, 660), '660 Hz');
  assert.equal(formatMasterFxValue(lowCutDef, 3000), '3.0k');

  // Reverb Mix nonlinear potentiometer taper spreads 0..22% across the first 50% of dial travel and reaches 100% cleanly
  assert.equal(reverbMixToKnobNorm(0), 0);
  assert.equal(reverbMixToKnobNorm(100), 1);
  assert.equal(knobNormToReverbMix(0), 0);
  assert.equal(knobNormToReverbMix(1), 100);
  assert.ok(knobNormToReverbMix(0.5) >= 18 && knobNormToReverbMix(0.5) <= 25);
  assert.ok(reverbMixToKnobNorm(10) >= 0.32 && reverbMixToKnobNorm(10) <= 0.4);
  for (let mix = 0; mix <= 100; mix++) {
    assert.equal(knobNormToReverbMix(reverbMixToKnobNorm(mix)), mix);
  }

  // PRE / POST / BYPASS chain resolution
  assert.equal(resolveReverbPositionInChain(false, 'post'), 'post');
  assert.equal(resolveReverbPositionInChain(false, 'pre'), 'pre');
  assert.equal(resolveReverbPositionInChain(true, 'post'), 'bus-bypassed');
  assert.equal(resolveReverbPositionInChain(true, 'pre'), 'bus-bypassed');

  // Polyrhythmic beat-synced Dual Delay divisions cover [1/32, 1/16T, 1/16, 1/8T, 1/8, 1/8D, 1/4]
  assert.equal(clampReverbPreDelayMs(-10), 0);
  assert.equal(clampReverbPreDelayMs(400), 250);
  assert.equal(computeReverbPreDelayDivIndex(2), 4);
  assert.equal(formatReverbPreDelayDiv(REVERB_PRE_DELAY_DIVS[0]), '1/32');
  assert.equal(formatReverbPreDelayDiv(REVERB_PRE_DELAY_DIVS[1]), '1/16T');
  assert.equal(formatReverbPreDelayDiv(REVERB_PRE_DELAY_DIVS[2]), '1/16');
  assert.equal(formatReverbPreDelayDiv(REVERB_PRE_DELAY_DIVS[3]), '1/8T');
  assert.equal(formatReverbPreDelayDiv(REVERB_PRE_DELAY_DIVS[4]), '1/8');
  assert.equal(formatReverbPreDelayDiv(REVERB_PRE_DELAY_DIVS[5]), '1/8D');
  assert.equal(formatReverbPreDelayDiv(REVERB_PRE_DELAY_DIVS[6]), '1/4');

  // Manual mode uses freeMs
  assert.equal(
    computeReverbPreDelaySec({
      sync: false,
      freeMs: 36,
      track: 'track2',
      stepDiv: 1,
      bpm: 120,
      seqLength: 16,
      masterStepCount: 16,
      stepCounts: { track1: 16, track2: 8, track3: 16, track4: 16 },
    }),
    0.036
  );

  // At 120 BPM (bar=2.0s), Track 2 set to 8 polyrhythmic steps -> 1 step = 250ms, 1/32 (0.5S) = 125ms
  assert.equal(
    computeReverbPreDelaySec({
      sync: true,
      freeMs: 12,
      track: 'track2',
      stepDiv: 0.5,
      bpm: 120,
      seqLength: 16,
      masterStepCount: 16,
      stepCounts: { track1: 16, track2: 8, track3: 16, track4: 16 },
    }),
    0.125
  );

  // When seqLength = 12 at 120 BPM (bar = 1.5s), M.BEAT clamped to 12 steps -> 1/8D (3S) = 375ms
  assert.equal(
    computeReverbPreDelaySec({
      sync: true,
      freeMs: 12,
      track: 'master',
      stepDiv: 3,
      bpm: 120,
      seqLength: 12,
      masterStepCount: 16,
      stepCounts: { track1: 16, track2: 8, track3: 16, track4: 16 },
    }),
    0.375
  );

  // Soft plate & loop saturators stay strictly bounded and sub-unity inside feedback paths
  assert.equal(computePlateSaturationSample(0), 0);
  assert.ok(Math.abs(computePlateSaturationSample(1) - 1) < 1e-6);
  assert.ok(Math.abs(computePlateSaturationSample(-1) + 1) < 1e-6);
  assert.ok(Math.abs(computePlateSaturationSample(4.5)) <= 1.2);
  assert.equal(computeReverbLoopSaturationSample(0), 0);
  assert.ok(Math.abs(computeReverbLoopSaturationSample(3.0)) < 1.0);
  assert.equal(computeResonatorLoopSaturationSample(0), 0);
  assert.ok(Math.abs(computeResonatorLoopSaturationSample(3.0)) < 1.0);
});

test('Global seqLength shortens sequencer loop duration, preserves swing, and caps effective steps, plus Tap Tempo averaging', () => {
  const fresh = createInitialSequencerState();
  assert.equal(fresh.seqLength, 16);
  assert.equal(getEffectiveStepCount(16, 13), 13);
  assert.equal(getEffectiveStepCount(7, 13), 7);

  // At 120 BPM, 13 steps = 13/16 of 2.0s = 1.625s loop duration
  assert.ok(Math.abs(bpmToBarDurationSec(120, 13) - 1.625) < 1e-9);

  // Step 12 (the 13th step) lands at 1.5s, and bar 1 step 0 loops at 1.625s even with swing engaged
  const step12 = calculatePartStepHitTimeSec(0, 0, 12, 16, 120, 50, 13);
  const bar1Step0 = calculatePartStepHitTimeSec(0, 1, 0, 16, 120, 50, 13);
  assert.ok(Math.abs(step12 - 1.5) < 1e-9);
  assert.ok(Math.abs(bar1Step0 - 1.625) < 1e-9);

  // Odd step 1 in 13-step mode still swings cleanly; even step 2 stays un-swung
  const step1Swung = calculatePartStepHitTimeSec(0, 0, 1, 16, 120, 50, 13);
  const step2Unswung = calculatePartStepHitTimeSec(0, 0, 2, 16, 120, 50, 13);
  assert.ok(Math.abs(step1Swung - 0.1875) < 1e-9);
  assert.ok(Math.abs(step2Unswung - 0.25) < 1e-9);

  // resolveMasterTargetConfig respects global seqLength cap
  fresh.seqLength = 13;
  const masterCfg = resolveMasterTargetConfig(fresh);
  assert.equal(masterCfg.stepCount, 13);

  // Tap tempo requires >= 2 taps within gap, averages intervals, and resets after long pause
  const tap1 = computeTapTempoBpm([], 1000);
  assert.equal(tap1.bpm, null);
  const tap2 = computeTapTempoBpm(tap1.timestamps, 1500); // 500ms = 120 BPM
  assert.equal(tap2.bpm, 120);
  const tap3 = computeTapTempoBpm(tap2.timestamps, 2000); // avg 500ms = 120 BPM
  assert.equal(tap3.bpm, 120);
  const tapStale = computeTapTempoBpm(tap3.timestamps, 6000); // >3s gap resets tap history
  assert.equal(tapStale.bpm, null);
  assert.equal(tapStale.timestamps.length, 1);
  const tapFast = computeTapTempoBpm(tapStale.timestamps, 6250); // 250ms = 240 BPM
  assert.equal(tapFast.bpm, 240);
});

test('Digitakt-style drag-to-paint interpolates fast swipes across steps, obeys stepLimit, and paints ratchets/conds/FM pitch cleanly', () => {
  // Fast forward & backward swipe interpolation stays bounded to maxAllowedIndex
  assert.deepEqual(interpolateStepIndices(1, 5, 15), [1, 2, 3, 4, 5]);
  assert.deepEqual(interpolateStepIndices(7, 2, 5), [5, 4, 3, 2]);

  const fresh = createInitialSequencerState();

  // Painting step ON across fast swipe 0..6 activates all intermediate steps within limit=6 (indices 0..5)
  const stepOn = paintTrackStepRange({
    state: fresh,
    partId: 'track1',
    fromIndex: 0,
    toIndex: 10,
    stepLimit: 6,
    brush: { mode: 'step', activeValue: true },
  });
  assert.deepEqual(stepOn.changedIndices, [0, 1, 2, 3, 4, 5]);
  assert.ok(stepOn.steps.track1.slice(0, 6).every(Boolean));
  assert.ok(stepOn.steps.track1.slice(6).every((s) => !s));

  // Painting 4x ratchet across steps 1..3 enables inactive steps & sets 4x ratchet; painting step OFF resets ratchets back to 1x
  const ratchPaint = paintTrackStepRange({
    state: { ...fresh, steps: stepOn.steps },
    partId: 'track1',
    fromIndex: 1,
    toIndex: 3,
    stepLimit: 16,
    brush: { mode: 'ratchet', ratchet: 4 },
  });
  assert.deepEqual(ratchPaint.ratchets.track1.slice(1, 4), [4, 4, 4]);

  const stepErase = paintTrackStepRange({
    state: { ...fresh, steps: ratchPaint.steps, ratchets: ratchPaint.ratchets },
    partId: 'track1',
    fromIndex: 3,
    toIndex: 1,
    stepLimit: 16,
    brush: { mode: 'step', activeValue: false },
  });
  assert.deepEqual(stepErase.steps.track1.slice(1, 4), [false, false, false]);
  assert.deepEqual(stepErase.ratchets.track1.slice(1, 4), [1, 1, 1]);

  // Painting Trig Condition across steps 4..6 activates steps and locks '50%'
  const condPaint = paintTrackStepRange({
    state: fresh,
    partId: 'track2',
    fromIndex: 4,
    toIndex: 6,
    stepLimit: 16,
    brush: { mode: 'cond', condition: '50%' },
  });
  assert.deepEqual(condPaint.steps.track2.slice(4, 7), [true, true, true]);
  assert.deepEqual(condPaint.conditions.track2.slice(4, 7), ['50%', '50%', '50%']);

  // Painting FM pitch across steps 0..2 compensates for transposed track root (50 = D3)
  fresh.params.track4.fmsynth.pitch = 50;
  const pitchPaint = paintTrackStepRange({
    state: fresh,
    partId: 'track4',
    fromIndex: 0,
    toIndex: 2,
    stepLimit: 16,
    brush: { mode: 'pitch', targetMidi: 55 },
  });
  assert.deepEqual(pitchPaint.steps.track4.slice(0, 3), [true, true, true]);
  assert.equal(resolveEffectiveFmMidi(pitchPaint.fmNotes.track4[1], 50), 55);

  // Master track drag-paint clears steps 0..4 while respecting stepLimit
  const nextMaster = paintMasterStepRange(fresh.masterSteps, 0, 7, 5, false);
  assert.deepEqual(nextMaster.slice(0, 6), [false, false, false, false, false, true]);
});

test('Adaptive REC gesture window scales with slow BPMs and discrete flags, and band-limited hat math stays bounded', () => {
  // Slow 40 BPM (375ms step) widens discrete toggle capture window so single clicks reliably latch
  assert.ok(computeRecGestureWindowMs(40, true) > computeRecGestureWindowMs(120, true));
  assert.ok(computeRecGestureWindowMs(120, true) >= 900);
  assert.ok(computeRecGestureWindowMs(180, false) >= 360);

  // Band-limited metallic hat oscillator bank stays strictly bounded [-1.1, +1.1]
  const ratios = [1.0, 1.34, 1.67, 2.04, 2.63, 3.16];
  for (let i = 0; i < 64; i++) {
    const sample = computeBandlimitedMetallicSample(i * 0.00023, ratios, 263);
    assert.ok(Number.isFinite(sample) && Math.abs(sample) <= 1.1);
  }
});

test('End-of-chain Tone filter defaults all the way OPEN (20 kHz), logs cleanly across 800..20kHz, and preserves FM Root on Patch Randomize', () => {
  const fresh = createInitialSequencerState();
  assert.equal(fresh.masterFx.distTone, 20000);
  const toneDef = MASTER_FX_KNOBS.find((k) => k.key === 'distTone')!;
  assert.equal(toneDef.defaultValue, 20000);
  assert.equal(toneDef.max, 20000);
  assert.equal(formatMasterFxValue(toneDef, 20000), 'OPEN');
  assert.equal(formatMasterFxValue(toneDef, 19800), 'OPEN');
  assert.equal(formatMasterFxValue(toneDef, 11200), '11.2k');

  assert.equal(isMasterToneFilterOpen(20000), true);
  assert.equal(isMasterToneFilterOpen(14000), false);
  assert.equal(toneHzToKnobNorm(800), 0);
  assert.equal(toneHzToKnobNorm(20000), 1);
  assert.equal(knobNormToToneHz(0), 800);
  assert.equal(knobNormToToneHz(1), 20000);
  const midHz = knobNormToToneHz(0.5);
  assert.ok(midHz >= 3600 && midHz <= 4400, `log midpoint expected ~4kHz, got ${midHz}`);

  // When OPEN, filter frequency sits near Nyquist with flat Q=0.707; when closed down, tracks cutoff cleanly
  const open48k = computeEffectiveMasterToneFilter(20000, 48000);
  assert.equal(open48k.isOpen, true);
  assert.ok(open48k.frequency >= 21000 && open48k.frequency <= 22000);
  assert.equal(open48k.q, 0.707);

  const open44k = computeEffectiveMasterToneFilter(20000, 44100);
  assert.equal(open44k.isOpen, true);
  assert.ok(open44k.frequency >= 20000 && open44k.frequency < 22050);

  const warm = computeEffectiveMasterToneFilter(3200, 48000);
  assert.equal(warm.isOpen, false);
  assert.equal(warm.frequency, 3200);
  assert.equal(warm.q, 0.7);

  // Randomizing FM Synth patch NEVER changes Root pitch across any RNG roll, while kick/snare/hihat still randomize pitch
  const fmCurrent = { ...fresh.params.track4.fmsynth, pitch: 55 };
  for (const r of [0.05, 0.25, 0.5, 0.75, 0.95]) {
    const patch = randomizeHumorParams('fmsynth', () => r, fmCurrent);
    assert.equal(patch.pitch, 55);
  }
  const lowKick = randomizeHumorParams('kick', () => 0.05, { pitch: 46 });
  const highKick = randomizeHumorParams('kick', () => 0.95, { pitch: 46 });
  assert.notEqual(lowKick.pitch, highKick.pitch);

  // REC patch capture respects excludeKeys so FM Root is omitted when desired
  const gestures = new Map<string, ActiveRecGesture>();
  const fmPatch = randomizeHumorParams('fmsynth', () => 0.35, fmCurrent);
  registerPatchRecGestures(gestures, 'track4', 'fmsynth', fmPatch, 1000, 2500, ['pitch']);
  const captured = collectActiveGestureLocks(gestures, 'track4', 'fmsynth', 1200);
  assert.ok(captured !== null);
  assert.equal('pitch' in captured, false);
  assert.equal(captured.fmIndex, fmPatch.fmIndex);
});

test('FM Synth Root+REC commits notes to a transposable sequence without pitch P-locks, and default random scale is Chromatic', () => {
  const state = createInitialSequencerState();
  // Seed legacy stale pLock.pitch to ensure commitRecordedFmStepNote strips it cleanly
  state.pLocks.track4[0] = { pitch: 55, fmIndex: 80 };
  state.steps.track4[0] = true;
  state.steps.track4[4] = true;

  const fmRecGestures = new Map<typeof state.selectedPart, ActiveFmRecNoteGesture>();
  fmRecGestures.set('track4', { trackId: 'track4', dialedMidi: 55, expiresAt: 2000 });
  assert.equal(collectActiveFmRecNote(fmRecGestures, 'track4', 1500), 55);

  // Commit Root knob dialed notes (G3=55 on step 0, E3=52 on step 4) at neutral base root C3=48
  const c1 = commitRecordedFmStepNote({
    steps: state.steps,
    fmNotes: state.fmNotes,
    pLocks: state.pLocks,
    trackId: 'track4',
    stepIndex: 0,
    dialedMidi: 55,
    baseRootPitch: 48,
  });
  const c2 = commitRecordedFmStepNote({
    steps: c1.steps,
    fmNotes: c1.fmNotes,
    pLocks: c1.pLocks,
    trackId: 'track4',
    stepIndex: 4,
    dialedMidi: 52,
    baseRootPitch: 48,
  });

  // Recorded notes live in fmNotes, stale pitch P-Lock was cleared while keeping fmIndex lock intact
  assert.equal(c2.fmNotes.track4[0], 55);
  assert.equal(c2.fmNotes.track4[4], 52);
  assert.equal(c2.pLocks.track4[0]?.pitch, undefined);
  assert.equal(c2.pLocks.track4[0]?.fmIndex, 80);

  // Transposing via Root button (+5 semitones to F3=53) transposes the ENTIRE recorded sequence cleanly!
  assert.equal(resolveEffectiveFmMidi(c2.fmNotes.track4[0], 53), 60); // G3 -> C4
  assert.equal(resolveEffectiveFmMidi(c2.fmNotes.track4[4], 53), 57); // E3 -> A3

  // Recording while already transposed (+5 at F3=53): dialing D4 (62) stores 57 so returning Root to C3 (48) yields G3 (57)
  const c3 = commitRecordedFmStepNote({
    steps: c2.steps,
    fmNotes: c2.fmNotes,
    pLocks: c2.pLocks,
    trackId: 'track4',
    stepIndex: 8,
    dialedMidi: 62,
    baseRootPitch: 53,
    activateStep: true,
  });
  assert.equal(c3.steps.track4[8], true);
  assert.equal(resolveEffectiveFmMidi(c3.fmNotes.track4[8], 53), 62);
  assert.equal(resolveEffectiveFmMidi(c3.fmNotes.track4[8], 48), 57);

  // Expired gesture returns null and clears entry
  assert.equal(collectActiveFmRecNote(fmRecGestures, 'track4', 2500), null);
  assert.equal(fmRecGestures.size, 0);

  // Default FM randomizer scale is Chromatic (all 12 pitch classes available without passing scale arg)
  let r = 0;
  const steppedRng = () => {
    const val = (r % 25) / 25;
    r += 1;
    return val;
  };
  const defaultTrack = randomizePartTrackData({
    humorId: 'fmsynth',
    stepCount: 16,
    rng: steppedRng,
  });
  assert.ok(defaultTrack.fmNotes && defaultTrack.fmNotes.some((n) => [1, 4, 6, 9, 11].includes(n % 12)));
});

test('Per-voice Harmonic Partial Resonator enforces damping, strict FM <=0.84 clamp, 128-sample delay floor, Key + 1 Oct default, and 0% bypass', () => {
  const init = createInitialSequencerState();

  // Voice-specific defaults (0% Mix auto-bypassed) & internal lowpass damping frequencies
  assert.equal(RESONATOR_GLOBAL_MAX_FEEDBACK, 0.88);
  assert.equal(RESONATOR_FM_MAX_FEEDBACK, 0.84);
  assert.equal(RESONATOR_INPUT_TRIM, 0.62);
  assert.equal(RESONATOR_FM_INPUT_TRIM, 0.44);
  assert.equal(RESONATOR_DEFINITIONS.kick.dampingHz, 450);
  assert.equal(RESONATOR_DEFINITIONS.kick.maxFeedback, 0.88);
  assert.equal(RESONATOR_DEFINITIONS.snare.dampingHz, 3200);
  assert.equal(RESONATOR_DEFINITIONS.snare.maxFeedback, 0.86);
  assert.equal(RESONATOR_DEFINITIONS.hihat.dampingHz, 8500);
  assert.equal(RESONATOR_DEFINITIONS.hihat.maxFeedback, 0.87);
  assert.equal(RESONATOR_DEFINITIONS.fmsynth.dampingHz, 2400);
  assert.equal(RESONATOR_DEFINITIONS.fmsynth.maxFeedback, 0.84);
  assert.equal(init.params.track1.kick.resKeyTrack, '1:1');
  assert.equal(init.params.track2.snare.resKeyTrack, '1:1');
  assert.equal(init.params.track3.hihat.resKeyTrack, '1:1');
  assert.equal(init.params.track4.fmsynth.resKeyTrack, '1:1');

  // Auto-bypass at 0% Mix sets wetGain=0, feedbackGain=0, wetInputGain=0, dryGain=1
  const kickBypass = computeVoiceResonatorTargets('kick', init.params.track1.kick);
  assert.equal(kickBypass.active, false);
  assert.equal(kickBypass.dryGain, 1);
  assert.equal(kickBypass.wetGain, 0);
  assert.equal(kickBypass.feedbackGain, 0);
  assert.equal(kickBypass.wetInputGain, 0);
  assert.equal(kickBypass.dampingHz, 450);

  // Bass Drum in FIXED mode tuned at 80 Hz -> delayTime = 1/80 = 0.0125s, feedback clamped to <= 0.88 with wetInputGain < 1
  const kickActive = computeVoiceResonatorTargets('kick', {
    ...init.params.track1.kick,
    resKeyTrack: 'off',
    resTune: 80,
    resDecay: 0.99, // over voice max 0.88
    resMix: 50,
  });
  assert.equal(kickActive.active, true);
  assert.equal(kickActive.wetInputGain, 0.62);
  assert.ok(Math.abs(kickActive.delayTimeSec - 0.0125) < 1e-6);
  assert.equal(kickActive.feedbackGain, 0.88);
  assert.ok(kickActive.feedbackGain <= RESONATOR_GLOBAL_MAX_FEEDBACK);
  assert.ok(kickActive.delayTimeSec <= RESONATOR_MAX_DELAY_SEC);

  // Snare max feedback strictly capped at 0.86 even at extreme inputs
  const snareMax = computeVoiceResonatorTargets('snare', {
    ...init.params.track2.snare,
    resDecay: 1.5,
    resMix: 100,
  });
  assert.equal(snareMax.feedbackGain, 0.86);

  // Hi-Hat in FIXED mode max feedback clamped strictly <= 0.87 and folds delay cleanly above 128-sample Web Audio floor (1000 Hz -> 250 Hz = 0.004s at 48kHz)
  const hatActive = computeVoiceResonatorTargets(
    'hihat',
    {
      ...init.params.track3.hihat,
      resKeyTrack: 'off',
      resTune: 1000,
      resDecay: 1.0,
      resMix: 100,
    },
    undefined,
    48000
  );
  assert.equal(hatActive.feedbackGain, 0.87);
  assert.equal(hatActive.dryGain, 0);
  assert.equal(hatActive.wetGain, 1);
  assert.ok(hatActive.delayTimeSec >= RESONATOR_RENDER_QUANTUM_SAMPLES / 48000);
  assert.ok(Math.abs(hatActive.delayTimeSec - 0.004) < 1e-6);
  assert.equal(hatActive.dampingHz, 8500);

  // Unified Resonator pitch-tracking cycles 1:1 -> octUp -> octDown -> off -> 1:1
  assert.equal(nextFmResKeyTrackMode('1:1'), 'octUp');
  assert.equal(nextFmResKeyTrackMode('octUp'), 'octDown');
  assert.equal(nextFmResKeyTrackMode('octDown'), 'off');
  assert.equal(nextFmResKeyTrackMode('off'), '1:1');
  assert.equal(getFmResKeyTrackLabel('1:1'), '1:1');
  assert.equal(getFmResKeyTrackLabel('octUp'), '+1 OCT');
  assert.equal(getFmResKeyTrackLabel('octDown'), '-1 OCT');
  assert.equal(getFmResKeyTrackLabel('off'), 'FIXED');

  // Default 1:1 tracks note frequency directly (C3 130.81Hz -> 130.81Hz), and +1 OCT tracks 2x (261.63Hz) with lower FM excitation gain (0.44) & max feedback 0.84
  const fmDefault1to1 = computeVoiceResonatorTargets(
    'fmsynth',
    { ...init.params.track4.fmsynth, resMix: 50, resDecay: 0.99 },
    130.8128,
    48000
  );
  assert.equal(fmDefault1to1.wetInputGain, RESONATOR_FM_INPUT_TRIM);
  assert.equal(fmDefault1to1.feedbackGain, 0.84);
  assert.ok(Math.abs(fmDefault1to1.effectiveTuneHz - 130.8128) < 1e-2);
  assert.ok(Math.abs(fmDefault1to1.delayTimeSec - 1 / 130.8128) < 1e-5);

  const fmOctUp = computeVoiceResonatorTargets(
    'fmsynth',
    { ...init.params.track4.fmsynth, resKeyTrack: 'octUp', resMix: 50, resDecay: 0.99 },
    130.8128,
    48000
  );
  assert.ok(Math.abs(fmOctUp.effectiveTuneHz - 261.6256) < 1e-2);
  assert.ok(Math.abs(fmOctUp.delayTimeSec - 1 / 261.6256) < 1e-5);

  // High note in Key + 1 Oct (A4 440Hz -> 880Hz) stays strictly >= 128/48000 floor via exact octave folding (1/220s) without detuning
  const fmHighOctUp = computeVoiceResonatorTargets(
    'fmsynth',
    { ...init.params.track4.fmsynth, resKeyTrack: 'octUp', resMix: 40, resDecay: 0.99 },
    440,
    48000
  );
  assert.ok(fmHighOctUp.delayTimeSec >= RESONATOR_RENDER_QUANTUM_SAMPLES / 48000);
  assert.ok(Math.abs(fmHighOctUp.delayTimeSec - 1 / 220) < 1e-6);
  assert.ok(fmHighOctUp.dampingHz > fmOctUp.dampingHz); // frequency-compensated LP damping

  // Key-Track -1 Oct (440 * 0.5 = 220 Hz) and legacy +5th compatibility (440 * 1.5 = 660 Hz -> octave folded cleanly to 330 Hz)
  const fmKeyOctDown = computeVoiceResonatorTargets(
    'fmsynth',
    { ...init.params.track4.fmsynth, resKeyTrack: 'octDown', resMix: 40 },
    440,
    48000
  );
  assert.ok(Math.abs(fmKeyOctDown.delayTimeSec - 1 / 220) < 1e-6);
  const fmKeyFifth = computeVoiceResonatorTargets(
    'fmsynth',
    { ...init.params.track4.fmsynth, resKeyTrack: 'fifthUp', resMix: 40 },
    440,
    48000
  );
  assert.ok(Math.abs(fmKeyFifth.delayTimeSec - 1 / 330) < 1e-6);

  // Two-decimal precision for 0.01 step feedback & getKnobDefinition lookup
  const kickDecayDef = getKnobDefinition('kick', 'resDecay');
  assert.ok(kickDecayDef);
  assert.equal(clampParamValue(kickDecayDef, 0.654), 0.65);
  assert.equal(formatParamValue(kickDecayDef, 0.88), '0.88');

  // Logarithmic Tune knob curve round-trip
  const midNorm = logFreqToKnobNorm(220, 55, 880);
  assert.ok(Math.abs(midNorm - 0.5) < 1e-6);
  assert.ok(Math.abs(knobNormToLogFreq(midNorm, 55, 880) - 220) < 1e-6);

  // Patch randomizer preserves Resonator state instead of randomly un-bypassing resonators
  const customKick = {
    ...init.params.track1.kick,
    resTune: 92,
    resDecay: 0.77,
    resMix: 28,
  };
  const rndKick = randomizeHumorParams('kick', () => 0.5, customKick);
  assert.equal(rndKick.resTune, 92);
  assert.equal(rndKick.resDecay, 0.77);
  assert.equal(rndKick.resMix, 28);
});

test('Hi-Hat Reso (Q), Metallic & Grain sweep, Dual-Synced Echo/Line B, and BPM-aware Sidechain Pump calibrate cleanly', () => {
  const resoDef = getKnobDefinition('hihat', 'resonance')!;
  assert.equal(resoDef.min, 0.7);
  assert.equal(resoDef.max, 8.0);
  assert.equal(resoDef.defaultValue, 2.2);
  assert.equal(formatParamValue(resoDef, 2.2), '2.2 Q');

  // Metallic 0% vs 100% creates unmistakable metallic/noise balance shift, while high Q applies gain compensation
  const lowQ = computeHiHatFilterTargets({
    cutoffHz: 7200,
    resonance: 0.7,
    hatMode: 'closed',
    metallicAmt: 0,
    pitchPercent: 106,
  });
  const highQ = computeHiHatFilterTargets({
    cutoffHz: 7200,
    resonance: 8.0,
    hatMode: 'closed',
    metallicAmt: 1.0,
    pitchPercent: 106,
  });
  assert.equal(lowQ.metallicGain, 0);
  assert.ok(lowQ.noiseGain > 0.8);
  assert.ok(highQ.metallicGain > 1.0 && highQ.noiseGain < 0.25);
  assert.ok(highQ.bpQ > lowQ.bpQ && highQ.bpQ === 7.0);
  assert.ok(highQ.hpQ > lowQ.hpQ && highQ.hpQ === 4.9);
  assert.ok(highQ.qGainComp < lowQ.qGainComp && highQ.qGainComp >= 0.65);

  // Grain sweep (50% vs 200%) audibly shifts HP/BP formants
  const lowGrain = computeHiHatFilterTargets({
    cutoffHz: 7200,
    resonance: 2.2,
    hatMode: 'closed',
    metallicAmt: 0.74,
    pitchPercent: 50,
  });
  const highGrain = computeHiHatFilterTargets({
    cutoffHz: 7200,
    resonance: 2.2,
    hatMode: 'sizzle',
    metallicAmt: 0.74,
    pitchPercent: 200,
  });
  assert.ok(highGrain.hpFreq > lowGrain.hpFreq);
  assert.ok(highGrain.bpFreq > lowGrain.bpFreq * 1.5);

  // Band-limited metallic partials deliver genuine energy at 2..16 kHz harmonics without blowing Nyquist
  const ratios = [1.0, 1.34, 1.67, 2.04, 2.63, 3.16];
  let rms = 0;
  for (let i = 0; i < 256; i++) {
    const s = computeBandlimitedMetallicSample(i / 48000, ratios, 520, 17500);
    assert.ok(Number.isFinite(s) && Math.abs(s) <= 1.2);
    rms += s * s;
  }
  assert.ok(Math.sqrt(rms / 256) > 0.05);

  // Line A Tempo Echo scales smoothly up to 18.0s with strict anti-self-oscillation feedback <= ECHO_MAX_FEEDBACK (0.84)
  const echo0 = computeEchoDelayParams(0, 0.25);
  const echoDefault = computeEchoDelayParams(48, 0.25);
  const echo100Long = computeEchoDelayParams(100, 0.25);
  const echo100Short = computeEchoDelayParams(100, 0.05);
  assert.ok(echo0.feedbackGain >= 0.08 && echo0.feedbackGain < echoDefault.feedbackGain);
  assert.ok(echoDefault.feedbackGain < echo100Long.feedbackGain);
  assert.ok(echo0.inputTrim < 1);
  assert.ok(echo100Long.feedbackGain <= ECHO_MAX_FEEDBACK);
  assert.ok(echo100Short.feedbackGain <= ECHO_MAX_FEEDBACK);
  assert.equal(echo100Long.decaySec, 18.0);

  // v3.6 SC PUMP T1 envelope: 3 ms attack, -14 dB max depth, tempo-synced 120–220 ms exponential recovery
  const slowSc = computeSidechainEnvelopeParams(80, 100, 200);
  const fastSc = computeSidechainEnvelopeParams(170, 100, 200);
  assert.equal(slowSc.minGain, fastSc.minGain);
  assert.ok(Math.abs(slowSc.maxDuckDb - 14) < 0.05);
  assert.equal(fastSc.attackSec, 0.003);
  assert.ok(fastSc.releaseSec >= 0.12 && fastSc.releaseSec <= 0.22);
  assert.ok(slowSc.releaseSec >= 0.12 && slowSc.releaseSec <= 0.22);
  assert.ok(fastSc.releaseSec < slowSc.releaseSec);

  const atPeak = evaluateSidechainDuck(0.004, slowSc);
  const midRelease = evaluateSidechainDuck(0.009 + slowSc.releaseSec * 0.5, slowSc);
  const afterDone = evaluateSidechainDuck(0.009 + slowSc.releaseSec + 0.02, slowSc);
  assert.ok(atPeak.depth > 0.98 && Math.abs(atPeak.reductionDb - 14) < 0.1);
  assert.ok(midRelease.depth > 0.35 && midRelease.depth < 0.65);
  assert.equal(afterDone.depth, 0);
  assert.equal(afterDone.gain, 1);
});

test('Maturation helpers: 2x saturation oversampling, idle resonator skip, and scope idle gating', () => {
  assert.equal(computeAdaptiveOversampleMode(true), '2x');
  assert.equal(computeAdaptiveOversampleMode(false), 'none');

  // Never skip initial setup or active/bypass transitions, skip repeated idle updates
  assert.equal(shouldSkipInactiveResonatorUpdate(false, false, false), false);
  assert.equal(shouldSkipInactiveResonatorUpdate(true, false, false), true);
  assert.equal(shouldSkipInactiveResonatorUpdate(true, false, true), false);
  assert.equal(shouldSkipInactiveResonatorUpdate(true, true, false), false);
  assert.equal(shouldSkipInactiveResonatorUpdate(true, true, true), false);

  // Oscilloscope wakes only during playback or short manual audition/FX activity window
  assert.equal(shouldAnimateScope(true, 5000, 0), true);
  assert.equal(shouldAnimateScope(false, 1000, 2500), true);
  assert.equal(shouldAnimateScope(false, 2500, 2500), false);
  assert.equal(shouldAnimateScope(false, 3000, 2500), false);
});

test('Early-path gain staging, 80% mixer/master defaults, tightened decays, redesigned snare, and 4-color scheme calibrate cleanly', () => {
  assert.equal(clampMixerLevel(Number.NaN), 80);
  assert.equal(clampMixerLevel(80), 80);

  // v3.6 functional channel highlights: T1 Terracotta Orange, T2 Precision Ice Cyan, T3 Electric Violet, T4 Acid Emerald Green
  assert.equal(HUMOR_DEFINITIONS.kick.accentHex, '#FF6200');
  assert.equal(HUMOR_DEFINITIONS.snare.accentHex, '#00D0FF');
  assert.equal(HUMOR_DEFINITIONS.hihat.accentHex, '#9D4EDD');
  assert.equal(HUMOR_DEFINITIONS.fmsynth.accentHex, '#10B981');

  // Tighter rhythmic defaults + redesigned FM Snare
  const fresh = createInitialSequencerState();
  assert.equal(fresh.params.track1.kick.decay, 240);
  assert.equal(fresh.params.track2.snare.pitch, 196);
  assert.equal(fresh.params.track2.snare.fmDepth, 74);
  assert.equal(fresh.params.track2.snare.ratio, 2.3);
  assert.equal(fresh.params.track2.snare.snappy, 76);
  assert.equal(fresh.params.track2.snare.decay, 135);
  assert.equal(fresh.params.track3.hihat.decay, 55);
  assert.equal(fresh.params.track4.fmsynth.decay, 175);

  // Early-path pre-Resonator trims balance Bass Drum forward punch against balanced Snare, Hi-Hat, and FM Synth
  const kickTrim = computeVoicePreGainTrim('kick');
  const snareTrim = computeVoicePreGainTrim('snare');
  const hatTrim = computeVoicePreGainTrim('hihat');
  const fmTrim = computeVoicePreGainTrim('fmsynth');
  assert.ok(fmTrim > hatTrim && hatTrim > kickTrim && kickTrim > snareTrim);
  assert.equal(kickTrim, 0.96);
  assert.equal(snareTrim, 0.83);
  assert.equal(hatTrim, 1.02);
  assert.equal(fmTrim, 1.05);

  // Pre-Resonator soft ceiling curve keeps 0 silent, passes unity smoothly, and saturates hot spikes below 1.0
  assert.equal(computePreResonatorCeilingSample(0), 0);
  const lowSample = computePreResonatorCeilingSample(0.25);
  assert.ok(lowSample > 0.23 && lowSample < 0.25);
  const hotSample = computePreResonatorCeilingSample(3.5);
  assert.ok(hotSample > 0.85 && hotSample <= 1 / 1.15 + 1e-9);
  assert.equal(computePreResonatorCeilingSample(-3.5), -hotSample);
});

test('Smart 4-track solo auto-clear, sub-unity resonator saturator, and NaN bounds hygiene', () => {
  // Soloing tracks 1, 2, 3 keeps those 3 soloed
  let soloed = { track1: false, track2: false, track3: false, track4: false };
  soloed = toggleTrackSoloWithAutoClear(soloed, 'track1');
  soloed = toggleTrackSoloWithAutoClear(soloed, 'track2');
  soloed = toggleTrackSoloWithAutoClear(soloed, 'track3');
  assert.deepEqual(soloed, { track1: true, track2: true, track3: true, track4: false });

  // Engaging Solo on the 4th track automatically clears all 4 solo flags
  soloed = toggleTrackSoloWithAutoClear(soloed, 'track4');
  assert.deepEqual(soloed, { track1: false, track2: false, track3: false, track4: false });

  // Disengaging an already-soloed track works normally without clearing others
  const twoSolo = { track1: true, track2: true, track3: false, track4: false };
  assert.deepEqual(toggleTrackSoloWithAutoClear(twoSolo, 'track1'), {
    track1: false,
    track2: true,
    track3: false,
    track4: false,
  });

  // Resonator loop waveshaper maintains strictly sub-unity small-signal gain (< 1.0) & zero NaN
  const tiny = computeResonatorLoopSaturationSample(0.01);
  assert.ok(tiny > 0 && tiny < 0.0095);
  assert.equal(computeResonatorLoopSaturationSample(Number.NaN), 0);

  // NaN / non-finite sanitization across clamps & Hi-Hat targets
  assert.equal(clampBpm(Number.NaN), 127);
  const hatDecayDef = getKnobDefinition('hihat', 'decay')!;
  assert.equal(clampParamValue(hatDecayDef, Number.NaN), hatDecayDef.defaultValue);
  const safeHat = computeHiHatFilterTargets({
    cutoffHz: Number.NaN,
    resonance: Number.POSITIVE_INFINITY,
    hatMode: 'closed',
    metallicAmt: Number.NaN,
    pitchPercent: Number.NaN,
  });
  assert.ok(
    Number.isFinite(safeHat.hpFreq) &&
      Number.isFinite(safeHat.bpFreq) &&
      Number.isFinite(safeHat.metallicGain) &&
      Number.isFinite(safeHat.noiseGain)
  );
});

test('M-Track binary ON/OFF quantize, sparse Div<4 lookahead, horizon realignment, collision coalescing, and bounded ratchets', () => {
  // Binary quantize toggle & normalization helpers
  assert.equal(isTrackQuantizeEnabled(100), true);
  assert.equal(isTrackQuantizeEnabled(1), true);
  assert.equal(isTrackQuantizeEnabled(0), false);
  assert.equal(isTrackQuantizeEnabled(Number.NaN), false);
  assert.equal(normalizeBinaryQuantize(45), 100);
  assert.equal(normalizeBinaryQuantize(0), 0);
  assert.equal(toggleBinaryQuantize(100), 0);
  assert.equal(toggleBinaryQuantize(0), 100);

  // Sparse M-Track Div < 4 expands max quantize lookahead from 1 beat (0.5s) to one M-Track cell (1.0s at Div=2, 120 BPM)
  assert.equal(computeMaxQuantizeLookaheadSec(120, 16, 16), 0.5);
  assert.equal(computeMaxQuantizeLookaheadSec(120, 16, 2), 1.0);
  assert.equal(computeMaxQuantizeLookaheadSec(120, 16, 1), 2.0);

  // Realigning cursor after horizon prevents double-scheduling or dropping steps inside lookahead
  // At 120 BPM (bar=2.0s), last scheduled step at 0.25s while currentTime=0.18s -> new Div=5 aligns to >= 0.2505s (step 1 of 5 = 0.4s)
  const cursor = realignCursorAfterHorizon(0.18, 0.25, 0, 2.0, 5);
  assert.deepEqual(cursor, { barIndex: 0, stepIndex: 1 });
  const nonFiniteCursor = realignCursorAfterHorizon(0.1, Number.NaN, 0, 2.0, 4);
  assert.deepEqual(nonFiniteCursor, { barIndex: 0, stepIndex: 1 });

  // Phase-locked quantized step resolution + collision coalescing + bounded ratchet span
  const allOnMask = Array(STEP_COUNT).fill(true);
  // Track Div=7 quantized onto sparse M-Track Div=4 (grid ticks every 0.5s at 120 BPM)
  // Step 0 at 0.0s -> snaps to 0.0s; Step 1 at 2/7=0.2857s -> snaps to 0.5s; Step 2 at 4/7=0.5714s -> snaps to 1.0s
  const r0 = resolveQuantizedTrackStepTiming({
    rawHitSec: 0,
    nextRawHitSec: 2 / 7,
    quantizeEnabled: true,
    barOriginSec: 0,
    targetStepCount: 4,
    targetActiveMask: allOnMask,
    targetSwing: 0,
    bpm: 120,
    minPlayableSec: 0,
    lastScheduledSlotSec: -Infinity,
  });
  assert.equal(r0.scheduledRawSec, 0);
  assert.equal(r0.collidesWithPreviousSlot, false);

  const r1 = resolveQuantizedTrackStepTiming({
    rawHitSec: 2 / 7,
    nextRawHitSec: 4 / 7,
    quantizeEnabled: true,
    barOriginSec: 0,
    targetStepCount: 4,
    targetActiveMask: allOnMask,
    targetSwing: 0,
    bpm: 120,
    minPlayableSec: 0,
    lastScheduledSlotSec: r0.scheduledRawSec,
  });
  assert.ok(Math.abs(r1.scheduledRawSec - 0.5) < 1e-6);
  assert.equal(r1.collidesWithPreviousSlot, false);

  // Two dense 16th-note steps (0.125s and 0.25s) snapping to the same M-Track Div=4 slot (0.5s):
  // second step flags collidesWithPreviousSlot=true so audio voices coalesce without stacking
  const d1 = resolveQuantizedTrackStepTiming({
    rawHitSec: 0.125,
    nextRawHitSec: 0.25,
    quantizeEnabled: true,
    barOriginSec: 0,
    targetStepCount: 4,
    targetActiveMask: allOnMask,
    targetSwing: 0,
    bpm: 120,
    minPlayableSec: 0,
    lastScheduledSlotSec: 0.0,
  });
  const d2 = resolveQuantizedTrackStepTiming({
    rawHitSec: 0.25,
    nextRawHitSec: 0.375,
    quantizeEnabled: true,
    barOriginSec: 0,
    targetStepCount: 4,
    targetActiveMask: allOnMask,
    targetSwing: 0,
    bpm: 120,
    minPlayableSec: 0,
    lastScheduledSlotSec: d1.scheduledRawSec,
  });
  assert.ok(Math.abs(d1.scheduledRawSec - 0.5) < 1e-6);
  assert.ok(Math.abs(d2.scheduledRawSec - 0.5) < 1e-6);
  assert.equal(d2.collidesWithPreviousSlot, true);

  // Switching quantize OFF (false) immediately yields raw polyrhythmic timing and never coalesces
  const freeStep = resolveQuantizedTrackStepTiming({
    rawHitSec: 0.25,
    nextRawHitSec: 0.375,
    quantizeEnabled: false,
    barOriginSec: 0,
    targetStepCount: 4,
    targetActiveMask: allOnMask,
    targetSwing: 0,
    bpm: 120,
    minPlayableSec: 0,
    lastScheduledSlotSec: 0.25,
  });
  assert.equal(freeStep.scheduledRawSec, 0.25);
  assert.equal(freeStep.collidesWithPreviousSlot, false);

  // Phase-locked ratchets fit strictly inside [anchorSec, anchorSec + ratchetSpanSec)
  const subHits = calculatePhaseLockedRatchetTimesSec(d1.anchorSec, d1.ratchetSpanSec, 4);
  assert.equal(subHits.length, 4);
  assert.equal(subHits[0], d1.anchorSec);
  assert.ok(subHits[subHits.length - 1] < d1.anchorSec + d1.ratchetSpanSec);
});

test('Multi-cycle Track Length Multiplier enforces >=0.25x floor, exact double precision, bar-boundary relock for integer & fractional values, swing monotonicity, and cursor realignment', () => {
  // Floor >= 0.25x, max <= 16.0x, full IEEE-754 precision preserved for rational polyrhythms
  assert.equal(clampStepMultiplier(0.1), 0.25);
  assert.equal(clampStepMultiplier(-3), 0.25);
  assert.equal(clampStepMultiplier(Number.NaN), 1);
  assert.equal(clampStepMultiplier(0.4), 0.4);
  assert.equal(clampStepMultiplier(2.7), 2.7);
  assert.equal(clampStepMultiplier(4 / 3), 4 / 3);
  assert.equal(clampStepMultiplier(25), 16);
  assert.equal(formatStepMultiplier(1), '1x');
  assert.equal(formatStepMultiplier(1.5), '1.5x');
  assert.equal(formatStepMultiplier(2.7), '2.7x');

  // Cycle bars = ceil(M - 1e-9): integer repeats on M+1, fractional relocks on next whole bar downbeat
  assert.equal(getMultiplierCycleBars(1), 1);
  assert.equal(getMultiplierCycleBars(3), 3);
  assert.equal(getMultiplierCycleBars(1.5), 2);
  assert.equal(getMultiplierCycleBars(2.7), 3);

  // At 120 BPM (barDurSec = 2.0s), 16 steps @ 3x stretch evenly across 3 bars (6.0s -> 0.375s per step)
  const step0At3x = calculateMultiplierStepHitTimeSec(0, 0, 0, 16, 3, 120, 0);
  const step1At3x = calculateMultiplierStepHitTimeSec(0, 0, 1, 16, 3, 120, 0);
  const step15At3x = calculateMultiplierStepHitTimeSec(0, 0, 15, 16, 3, 120, 0);
  const nextCycle3x = calculateMultiplierStepHitTimeSec(
    0,
    getMultiplierCycleBars(3),
    0,
    16,
    3,
    120,
    0
  );
  assert.equal(step0At3x, 0);
  assert.ok(Math.abs(step1At3x - 0.375) < 1e-9);
  assert.ok(Math.abs(step15At3x - (15 / 16) * 6.0) < 1e-9);
  assert.equal(nextCycle3x, 6.0);

  // Fractional 1.5x: 16 steps play over 1.5 bars (3.0s -> 0.1875s per step),
  // immediately wrap back to Step 1 at 1.5 bars and continue (22 events total in 2 bars),
  // then hard-reset phase-locked on Bar 2 downbeat (4.0s)
  assert.equal(getMultiplierCycleEventCount(16, 1.5, 16), 22);
  assert.equal(getMultiplierCycleEventCount(16, 2.7, 16), 18);
  // Exact boundary factor (15 steps @ 1.5x -> bar 2.0 lands on step 20) does NOT double-trigger beat 0
  assert.equal(getMultiplierCycleEventCount(15, 1.5, 15), 20);

  const s15Frac = calculateMultiplierStepHitTimeSec(0, 0, 15, 16, 1.5, 120, 0);
  const wrapStep0Frac = calculateMultiplierStepHitTimeSec(0, 0, 16, 16, 1.5, 120, 0);
  const relockBar2 = calculateMultiplierStepHitTimeSec(
    0,
    getMultiplierCycleBars(1.5),
    0,
    16,
    1.5,
    120,
    0
  );
  assert.ok(Math.abs(s15Frac - (15 / 16) * 3.0) < 1e-9);
  assert.ok(Math.abs(wrapStep0Frac - 3.0) < 1e-9);
  assert.equal(relockBar2, 4.0);

  // Modulo wrap playhead formula check: floor(((phi % M) / M) * N)
  assert.equal(getMultiplierStepAtBarPhase(0, 16, 1.5, 16), 0);
  assert.equal(getMultiplierStepAtBarPhase(1.499, 16, 1.5, 16), 15);
  assert.equal(getMultiplierStepAtBarPhase(1.5, 16, 1.5, 16), 0);
  assert.equal(getMultiplierStepAtBarPhase(1.9, 16, 1.5, 16), 4);

  // Fractional 2.7x: active span wraps at 2.7 bars (5.4s) for 2 extra steps, relocks on Bar 3 downbeat (6.0s)
  const end27Frac = calculateMultiplierStepHitTimeSec(0, 0, 16, 16, 2.7, 120, 0);
  const relockBar3 = calculateMultiplierStepHitTimeSec(
    0,
    getMultiplierCycleBars(2.7),
    0,
    16,
    2.7,
    120,
    0
  );
  assert.ok(Math.abs(end27Frac - 5.4) < 1e-9);
  assert.equal(relockBar3, 6.0);

  // Multi-bar swing remains strictly monotonic across bar crossings and wrapped tail
  let prevSwung = -1;
  for (let s = 0; s < getMultiplierCycleEventCount(16, 2.7, 16); s++) {
    const t = calculateMultiplierStepHitTimeSec(0, 0, s, 16, 2.7, 120, 45);
    assert.ok(t > prevSwung, `expected step ${s} (${t}) > ${prevSwung}`);
    prevSwung = t;
  }

  // Realignment inside wrapped [1.5, 2.0) span (t = 3.4s on 1.5x cycle) continues in wrapped tail
  const alignedWrapped = realignMultiplierCursorAfterHorizon(3.4, -Infinity, 0, 2.0, 0, 1.5, 16);
  assert.deepEqual(alignedWrapped, {
    cycleStartBar: 0,
    cycleStepIndex: 19,
    stepIndex: 3,
    wrappedCycle: false,
  });

  // Realignment past final wrapped event (t = 3.98s on 1.5x cycle) snaps cleanly to Bar 2 downbeat
  const alignedBar2 = realignMultiplierCursorAfterHorizon(3.98, -Infinity, 0, 2.0, 0, 1.5, 16);
  assert.deepEqual(alignedBar2, {
    cycleStartBar: 2,
    cycleStepIndex: 0,
    stepIndex: 0,
    wrappedCycle: true,
  });

  // Realignment mid-active span (t = 1.6s on 1.5x cycle) stays in cycle 0 with next step index
  const alignedMid = realignMultiplierCursorAfterHorizon(1.6, 1.5, 0, 2.0, 0, 1.5, 16);
  assert.equal(alignedMid.cycleStartBar, 0);
  assert.equal(alignedMid.wrappedCycle, false);
  assert.ok(alignedMid.stepIndex >= 8 && alignedMid.stepIndex < 16);
});

test('Feedback delay clamping enforces 1-quantum Web Audio floor and step-0 cycle downbeats remain multiplier-invariant', () => {
  const q48 = 128 / 48000;
  const q44 = 128 / 44100;
  assert.ok(Math.abs(clampFeedbackDelaySec(0, 3.95, 48000) - q48) < 1e-9);
  assert.ok(Math.abs(clampFeedbackDelaySec(0.001, 3.95, 44100) - q44) < 1e-9);
  assert.ok(Math.abs(clampFeedbackDelaySec(Number.NaN, 3.95, 48000) - q48) < 1e-9);
  assert.equal(clampFeedbackDelaySec(0.042, 3.95, 48000), 0.042);
  assert.equal(clampFeedbackDelaySec(8.5, 3.95, 48000), 3.95);

  // Step 0 of any cycleStartBar lands identically regardless of multiplier M (enables lookahead promotion at step 0)
  for (const m of [1, 1.5, 2.7, 3, 4]) {
    const downbeat = calculateMultiplierStepHitTimeSec(0.5, 3, 0, 16, m, 120, 25, 16);
    assert.ok(Math.abs(downbeat - (0.5 + 3 * 2.0)) < 1e-9);
  }
});

test('randomizeHumorParams preserves every instrument Level knob and FM Synth Root pitch across randomization', () => {
  const state = createInitialSequencerState();
  const humors = ['kick', 'snare', 'hihat', 'fmsynth'] as const;
  const customLevels: Record<(typeof humors)[number], number> = {
    kick: 64,
    snare: 71,
    hihat: 92,
    fmsynth: 53,
  };

  for (const humorId of humors) {
    const baseTrack = humorId === 'kick' ? 'track1' : humorId === 'snare' ? 'track2' : humorId === 'hihat' ? 'track3' : 'track4';
    const current = {
      ...state.params[baseTrack][humorId],
      level: customLevels[humorId],
      ...(humorId === 'fmsynth' ? { pitch: 55 } : {}),
    };
    for (let run = 0; run < 6; run++) {
      const randomized = randomizeHumorParams(humorId, () => (run * 0.17 + 0.11) % 1, current);
      assert.equal(randomized.level, customLevels[humorId], `Level changed on ${humorId}`);
      if (humorId === 'fmsynth') {
        assert.equal(randomized.pitch, 55, 'FM Synth Root pitch must stay preserved');
      }
    }
  }
});

test('Universal Arpeggiator pure logic supports 9 modes, rates, 1..4 OCT expansion, hold latching, step mapping, and beat LED pulse', () => {
  assert.equal(nextArpMode('up'), 'down');
  assert.equal(nextArpMode('down'), 'updown');
  assert.equal(nextArpMode('updown'), 'downup');
  assert.equal(nextArpMode('downup'), 'converge');
  assert.equal(nextArpMode('converge'), 'diverge');
  assert.equal(nextArpMode('diverge'), 'random');
  assert.equal(nextArpMode('random'), 'order');
  assert.equal(nextArpMode('order'), 'chord');
  assert.equal(nextArpMode('chord'), 'up');
  assert.equal(getArpModeLabel('updown'), 'UP/DN');
  assert.equal(getArpModeLabel('chord'), 'CHORD');
  assert.equal(nextArpRate('1/16'), '1/16T');
  assert.equal(nextArpRate('1/32'), '1/8');

  // Timing calculations @ 120 BPM (quarter beat = 0.5s)
  assert.ok(Math.abs(computeArpStepDurationSec(120, '1/8') - 0.25) < 1e-9);
  assert.ok(Math.abs(computeArpStepDurationSec(120, '1/16') - 0.125) < 1e-9);
  assert.ok(Math.abs(computeArpStepDurationSec(120, '1/16T') - 0.5 / 6) < 1e-9);
  assert.ok(Math.abs(computeArpStepDurationSec(120, '1/32') - 0.0625) < 1e-9);

  // Pool sorting & octave expansion
  assert.deepEqual(buildArpNotePool([55, 48, 52, 48], 1), [48, 52, 55]);
  assert.deepEqual(buildArpNotePool([48, 52], 2), [48, 52, 60, 64]);

  const pool = [48, 52, 55];
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => selectNextArpNote(pool, i, 'up')),
    [48, 52, 55, 48]
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => selectNextArpNote(pool, i, 'down')),
    [55, 52, 48, 55]
  );
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((i) => selectNextArpNote(pool, i, 'updown')),
    [48, 52, 55, 52, 48]
  );
  const rndPick = selectNextArpNote(pool, 0, 'random', 52, () => 0.1);
  assert.notEqual(rndPick, 52);

  // Hold latch toggling and held+latched merging
  const latch1 = toggleArpLatchedNote([], 48);
  const latch2 = toggleArpLatchedNote(latch1, 55);
  assert.deepEqual(latch2, [48, 55]);
  assert.deepEqual(toggleArpLatchedNote(latch2, 48), [55]);
  assert.deepEqual(mergeArpActiveNotes([60], latch2, true), [48, 55, 60]);
  assert.deepEqual(mergeArpActiveNotes([60], latch2, false), [60]);

  // Recording timestamp maps back to wrapped track step index
  assert.equal(mapTimeToTrackStepIndex(0, 0, 16, 1.5, 120, 16), 0);
  assert.equal(mapTimeToTrackStepIndex(3.0, 0, 16, 1.5, 120, 16), 0);
  assert.equal(mapTimeToTrackStepIndex(3.75, 0, 16, 1.5, 120, 16), 4);

  // Clock beat pulse flashes crisply on quarter-note downbeats and turns off between beats
  assert.equal(computeClockBeatPulseActive(0.01, 120), true);
  assert.equal(computeClockBeatPulseActive(0.25, 120), false);
  assert.equal(computeClockBeatPulseActive(0.51, 120), true);
  assert.equal(computeClockBeatPulseActive(-0.1, 120), false);
});

test('v3.0 Bass Drum dual mode (KICK / TUNED), sweepAmt/sweepTime envelope, and SC PUMP T1 label calibrate cleanly', () => {
  assert.equal(MASTER_FX_KNOBS[0].label, 'SC PUMP T1');

  const init = createInitialSequencerState();
  assert.equal(init.params.track1.kick.kickMode, 'kick');
  assert.equal(init.params.track1.kick.tunedNote, 36);

  // Kick mode uses Hz Pitch (46 Hz) + 30 st exponential sweep -> ~260.4 Hz startHz over 44ms
  const kickEnv = computeBassDrumPitchEnvelope(init.params.track1.kick);
  assert.equal(kickEnv.kickMode, 'kick');
  assert.equal(kickEnv.baseHz, 46);
  assert.equal(kickEnv.sweepSemitones, 30);
  assert.ok(Math.abs(kickEnv.sweepTimeSec - 0.044) < 1e-9);
  assert.ok(Math.abs(kickEnv.startHz - 46 * Math.pow(2, 30 / 12)) < 1e-3);

  // Tuned mode uses MIDI note (A2 = 45 -> 110 Hz) + 12 st sweep -> 220 Hz over 120ms
  const tunedEnv = computeBassDrumPitchEnvelope({
    ...init.params.track1.kick,
    kickMode: 'tuned',
    tunedNote: 45,
    sweepAmt: 12,
    sweepTime: 120,
  });
  assert.equal(tunedEnv.kickMode, 'tuned');
  assert.equal(tunedEnv.tunedMidi, 45);
  assert.ok(Math.abs(tunedEnv.baseHz - 110) < 1e-6);
  assert.ok(Math.abs(tunedEnv.startHz - 220) < 1e-6);
  assert.ok(Math.abs(tunedEnv.sweepTimeSec - 0.12) < 1e-9);
});

test('v3.0 Global Scale Root (C..B) cycles cleanly, snaps MIDI pitches, and filters randomized FM notes', () => {
  assert.equal(clampScaleRoot(-1), 11);
  assert.equal(clampScaleRoot(13), 1);
  assert.equal(getScaleRootLabel(0), 'C');
  assert.equal(getScaleRootLabel(2), 'D');
  assert.equal(nextScaleRoot(11), 0);

  // D Minor (root=2): intervals [0,2,3,5,7,8,10] -> pitch classes [2,4,5,7,9,10,0] (D,E,F,G,A,Bb,C)
  assert.equal(isMidiInScale(62, 'minor', 2), true); // D4
  assert.equal(isMidiInScale(63, 'minor', 2), false); // D#4 is outside D Minor
  assert.equal(snapMidiToScale(63, 'minor', 2), 62); // snaps cleanly to D4

  // D Minor randomized FM notes strictly belong to D Minor pitch classes
  let seed = 17;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const dMinorNotes = randomizeFmNotes('minor', 'pattern', rng, 2);
  assert.ok(dMinorNotes.every((n) => isMidiInScale(n, 'minor', 2)));
});

test('v3.0 Quantize + Multi-Cycle Track Multiplier deconfliction prevents wrapped tail steps from dropping Bar 2 downbeats', () => {
  // M = 1.5x at 120 BPM (bar=2.0s), cycleBars = 2 -> cycleEndSec = 4.0s
  // Trailing wrapped step near 3.92s snaps inside [0, 3.998s] instead of overflowing onto Bar 2 Step 0 (4.0s)!
  const allOnMask = Array(STEP_COUNT).fill(true);
  const cycleEndSec = 4.0;
  const maxAllowedSec = cycleEndSec - 0.002;

  // Suppose a wrapped step rawHitSec = 3.92s (between 16th slots 3.875s and 4.0s) with activeMask only on beats 0,4,8,12 (slots at 3.5s and 4.0s)
  const beatMask = Array(STEP_COUNT).fill(false);
  beatMask[0] = true;
  beatMask[4] = true;
  beatMask[8] = true;
  beatMask[12] = true;

  const trailingWrapped = resolveQuantizedTrackStepTiming({
    rawHitSec: 3.92,
    nextRawHitSec: 4.0,
    quantizeEnabled: true,
    barOriginSec: 0,
    targetStepCount: 16,
    targetActiveMask: beatMask,
    targetSwing: 0,
    bpm: 120,
    minPlayableSec: 0,
    lastScheduledSlotSec: 3.5,
    maxAllowedSec,
  });

  // Because 4.0s > maxAllowedSec (3.998s), it stays at rawHitSec (3.92s < 4.0s) and NEVER steals Bar 2 Step 0 (4.0s)
  assert.ok(trailingWrapped.scheduledRawSec < cycleEndSec);
  assert.equal(trailingWrapped.scheduledRawSec, 3.92);

  // Bar 2 Step 0 (4.0s) then checks against trailingWrapped.scheduledRawSec and NEVER collides!
  const bar2Downbeat = resolveQuantizedTrackStepTiming({
    rawHitSec: 4.0,
    nextRawHitSec: 4.1875,
    quantizeEnabled: true,
    barOriginSec: 0,
    targetStepCount: 16,
    targetActiveMask: allOnMask,
    targetSwing: 0,
    bpm: 120,
    minPlayableSec: 0,
    lastScheduledSlotSec: trailingWrapped.scheduledRawSec,
  });
  assert.equal(bar2Downbeat.scheduledRawSec, 4.0);
  assert.equal(bar2Downbeat.collidesWithPreviousSlot, false);
});

test('v3.0/v3.9 Line A 18.0s anti-runaway decay curve, universal 3-mode Chorus (OFF/1/2/3), and C8/C9 keyboard MIDI ceiling', () => {
  // Line A exponential decay mapping: 0% -> 0.15s, 48% -> ~1.77s, 100% -> 18.0s
  assert.equal(computeLineADecaySec(0), 0.15);
  assert.equal(formatLineADecaySec(0), '0.1s');
  const defaultDecay = computeLineADecaySec(48);
  assert.ok(defaultDecay >= 1.65 && defaultDecay <= 1.9, `expected ~1.77s, got ${defaultDecay}`);
  assert.equal(computeLineADecaySec(100), 18.0);
  assert.equal(formatLineADecaySec(100), '18.0s');

  // Universal 3-mode Chorus cycling & DSP targets
  assert.deepEqual(CHORUS_MODES, ['off', '1', '2', '3']);
  assert.equal(resolveChorusMode({ chorusOn: 'on' }), '1');
  assert.equal(nextChorusMode('off'), '1');
  assert.equal(nextChorusMode('1'), '2');
  assert.equal(nextChorusMode('2'), '3');
  assert.equal(nextChorusMode('3'), 'off');
  assert.equal(getChorusModeLabel('off'), 'OFF');
  assert.equal(getChorusModeLabel('3'), '3');
  const offT = computeVoiceChorusTargets('off');
  const c1T = computeVoiceChorusTargets('1');
  const c2T = computeVoiceChorusTargets('2');
  const c3T = computeVoiceChorusTargets('3');
  assert.equal(offT.active, false);
  assert.equal(offT.wetGain, 0);
  assert.ok(c1T.active && c2T.active && c3T.active);
  assert.ok(c2T.wetGain > c1T.wetGain);
  assert.ok(c3T.lfoRateHz > c2T.lfoRateHz && c3T.feedbackGain > c2T.feedbackGain);

  // Uncapped FM Synth MIDI 127 ceiling across notes & Arpeggiator octave expansion (Nyquist clamped in DSP)
  assert.equal(MIN_FM_MIDI, 24);
  assert.equal(MAX_FM_MIDI, 127);
  assert.equal(midiToNoteName(12), 'C0');
  assert.equal(midiToNoteName(108), 'C8');
  assert.equal(midiToNoteName(120), 'C9');
  assert.equal(midiToNoteName(127), 'G9');
  assert.equal(resolveEffectiveFmMidi(108, 48), 108);
  assert.equal(resolveEffectiveFmMidi(120, 48), 120);
  assert.deepEqual(buildArpNotePool([96, 108], 2), [96, 108, 120]);
  assert.deepEqual(buildArpNotePool([108, 112], 2), [108, 112, 120, 124]);
});

test('mixerPans initialize centered and clamp/format bipolar stereo values with REC lock write guard', () => {
  const initial = createInitialSequencerState();
  assert.deepEqual(initial.mixerPans, { track1: 0, track2: 0, track3: 0, track4: 0 });
  assert.equal(clampMixerPan(-150), -100);
  assert.equal(clampMixerPan(150), 100);
  assert.equal(clampMixerPan(2), 2);
  assert.equal(clampMixerPan(0), 0);
  assert.equal(formatMixerPan(0), 'C');
  assert.equal(formatMixerPan(-45), 'L45');
  assert.equal(formatMixerPan(60), 'R60');

  assert.equal(resolvePeerStepWriteAllowed({ track4: true }, 'track4'), false);
  assert.equal(resolvePeerStepWriteAllowed({ track4: true }, 'track1'), true);
});

test('BD TUNED pitch-class & octave selector helpers preserve octave, clamp A0..C5, and quantize to global scale + root', () => {
  // C2 (36) -> select G pitch class (7) in C minor -> G2 (43)
  assert.equal(computeTunedKickPitchFromNoteOctave(36, 7, 'minor', 0), 43);
  // C2 (36) -> select E pitch class (4) in C minor -> snaps to scale (Eb2 = 39 or F2 = 41)
  const snappedMajor3rdInMinor = computeTunedKickPitchFromNoteOctave(36, 4, 'minor', 0);
  assert.ok(snappedMajor3rdInMinor === 39 || snappedMajor3rdInMinor === 41);
  // Octave shifting preserves scale membership and clamps within 21..72
  assert.equal(shiftTunedKickOctave(43, 1, 'minor', 0), 55); // G2 -> G3
  assert.equal(shiftTunedKickOctave(24, -1, 'chrom', 0), 21); // C1 down clamps to A0 (21)
  assert.equal(shiftTunedKickOctave(68, 1, 'chrom', 0), 72); // G#4 up clamps to C5 (72)
});

test('v3.7 per-instrument SQUELCH gate defaults to 0%, obeys inverted probability independently per ratchet sub-hit, and is preserved by patch randomization', () => {
  const initial = createInitialSequencerState();
  for (const tid of ['track1', 'track2', 'track3', 'track4'] as const) {
    for (const hid of ['kick', 'snare', 'hihat', 'fmsynth'] as const) {
      assert.equal(initial.params[tid][hid].squelch, 0);
    }
  }

  assert.equal(clampSquelchPercent(-15), 0);
  assert.equal(clampSquelchPercent(140), 100);
  assert.equal(clampSquelchPercent(Number.NaN), 0);

  // 0% squelch: 100% pass; 100% squelch: 0% pass
  assert.equal(shouldPassSquelchGate(0, 0.999), true);
  assert.equal(shouldPassSquelchGate(100, 0.0), false);

  // 50% squelch evaluated independently across 4 ratchet sub-hits: partial pass without all-or-nothing
  const rolls = [0.12, 0.78, 0.41, 0.92];
  const passedSubHits = rolls.map((r) => shouldPassSquelchGate(50, r));
  assert.deepEqual(passedSubHits, [true, false, true, false]);

  // 75% squelch passes only draws < 0.25
  assert.equal(shouldPassSquelchGate(75, 0.24), true);
  assert.equal(shouldPassSquelchGate(75, 0.26), false);

  // Patch randomization must preserve existing squelch setting cleanly
  for (const hid of ['kick', 'snare', 'hihat', 'fmsynth'] as const) {
    const patch = randomizeHumorParams(hid, () => 0.85, { squelch: 35, level: 82 });
    assert.equal(patch.squelch, 35);
    assert.equal(patch.level, 82);
  }
});

test('v3.7 rational fraction multipliers parse safely, format cleanly (4/3x), reject div-by-zero, and stay phase-accurate without decimal drift', () => {
  const fourThirds = parseStepMultiplierInput('4/3');
  assert.ok(fourThirds);
  assert.equal(fourThirds.value, 4 / 3);
  assert.equal(fourThirds.label, '4/3');
  assert.equal(formatStepMultiplierWithLabel(fourThirds.value, fourThirds.label, true), '4/3x');

  const twoThirds = parseStepMultiplierInput('2/3');
  assert.ok(twoThirds);
  assert.equal(twoThirds.value, 2 / 3);
  assert.equal(twoThirds.label, '2/3');
  assert.equal(formatStepMultiplierWithLabel(twoThirds.value, twoThirds.label, true), '2/3x');

  const sevenFourths = parseStepMultiplierInput('7/4');
  assert.ok(sevenFourths);
  assert.equal(sevenFourths.value, 1.75);
  assert.equal(sevenFourths.label, '7/4');
  assert.equal(formatStepMultiplierWithLabel(sevenFourths.value, sevenFourths.label, true), '7/4x');

  // Exact integer ratio simplifies cleanly without redundant fraction label
  const fourHalves = parseStepMultiplierInput('4/2');
  assert.ok(fourHalves);
  assert.equal(fourHalves.value, 2);
  assert.equal(fourHalves.label, null);
  assert.equal(formatStepMultiplierWithLabel(fourHalves.value, fourHalves.label, true), '2.0x');

  // Invalid inputs & division-by-zero rejected safely
  assert.equal(parseStepMultiplierInput('4/0'), null);
  assert.equal(parseStepMultiplierInput('0/3'), null);
  assert.equal(parseStepMultiplierInput('4/'), null);
  assert.equal(parseStepMultiplierInput('/3'), null);
  assert.equal(parseStepMultiplierInput('4/3/2'), null);
  assert.equal(parseStepMultiplierInput('-4/3'), null);
  assert.equal(parseStepMultiplierInput('abc'), null);
  assert.equal(normalizeStepMultiplierLabel('4/0'), null);

  // Out-of-bounds fraction clamps cleanly to [0.25 .. 16] and drops misleading label
  const tooSmall = parseStepMultiplierInput('1/10');
  assert.ok(tooSmall);
  assert.equal(tooSmall.value, 0.25);
  assert.equal(tooSmall.label, null);
  assert.equal(tooSmall.clamped, true);

  // Phase accuracy check: 16 steps @ exact 4/3 across 2 bars at 120 BPM (barDur = 2.0s)
  // Step 12 lands on exact Bar 1 downbeat (2.0s), total 24 events with ZERO ghost 25th step!
  assert.equal(getMultiplierCycleBars(4 / 3), 2);
  assert.equal(getMultiplierCycleEventCount(16, 4 / 3, 16), 24);
  const step12Sec = calculateMultiplierStepHitTimeSec(0, 0, 12, 16, 4 / 3, 120, 0);
  const step24Sec = calculateMultiplierStepHitTimeSec(0, 0, 24, 16, 4 / 3, 120, 0);
  assert.ok(Math.abs(step12Sec - 2.0) < 1e-12);
  assert.ok(Math.abs(step24Sec - 4.0) < 1e-12);

  // Sub-1 ratio 2/3: 16 steps loop 1.5x inside 1 bar (24 exact events, relocks cleanly at Bar 1)
  assert.equal(getMultiplierCycleBars(2 / 3), 1);
  assert.equal(getMultiplierCycleEventCount(16, 2 / 3, 16), 24);
  const sub1WrapSec = calculateMultiplierStepHitTimeSec(0, 0, 16, 16, 2 / 3, 120, 0);
  assert.ok(Math.abs(sub1WrapSec - (4 / 3)) < 1e-12);
});

test('v3.8 unified OCT (-2..+2) & OCT INSTAB (0..100%) pure logic, per-voice scaling, Nyquist & 128-sample quantum safety', async () => {
  const { rollOctaveInstabilityShift, randomizeHumorParams } = await import('./sequencerLogic');

  // 1. Default octave = 0 and octInstability = 0 across all 4 instruments
  const init = createInitialSequencerState();
  for (const tid of ['track1', 'track2', 'track3', 'track4'] as const) {
    for (const hid of ['kick', 'snare', 'hihat', 'fmsynth'] as const) {
      assert.equal(init.params[tid][hid].octave, 0);
      assert.equal(init.params[tid][hid].octInstability, 0);
    }
  }

  // 2. Clamping helpers
  assert.equal(clampOctaveOffset(-9), -2);
  assert.equal(clampOctaveOffset(9), 2);
  assert.equal(clampOctaveOffset(1.4), 1);
  assert.equal(clampOctaveOffset(Number.NaN), 0);
  assert.equal(clampOctInstabilityPercent(-10), 0);
  assert.equal(clampOctInstabilityPercent(150), 100);
  assert.equal(clampOctInstabilityPercent(37.6), 38);

  // 3. rollOctaveInstabilityShift exact probability & 50/50 split
  assert.equal(rollOctaveInstabilityShift(0, 0.0, 0.0), 0);
  assert.equal(rollOctaveInstabilityShift(0, 0.99, 0.99), 0);
  assert.equal(rollOctaveInstabilityShift(100, 0.99, 0.25), 1);
  assert.equal(rollOctaveInstabilityShift(100, 0.99, 0.75), -1);
  assert.equal(rollOctaveInstabilityShift(10, 0.09, 0.2), 1);
  assert.equal(rollOctaveInstabilityShift(10, 0.09, 0.8), -1);
  assert.equal(rollOctaveInstabilityShift(10, 0.11, 0.2), 0);

  // Independent per-ratchet sub-hit rolls at 50% instability
  const ratchetSubShifts = [
    rollOctaveInstabilityShift(50, 0.1, 0.2), // +1
    rollOctaveInstabilityShift(50, 0.7, 0.2), // 0
    rollOctaveInstabilityShift(50, 0.2, 0.8), // -1
    rollOctaveInstabilityShift(50, 0.9, 0.9), // 0
  ];
  assert.deepEqual(ratchetSubShifts, [1, 0, -1, 0]);

  // 4. Unified octave frequency scale & Nyquist / 20 Hz guards
  const scaleUp2 = computeOctaveFreqScale(2, 1);
  assert.equal(scaleUp2.totalOctShift, 3);
  assert.equal(scaleUp2.freqScale, 8);
  assert.equal(clampVoiceFrequencyHz(5, 48000, 20), 20);
  assert.equal(clampVoiceFrequencyHz(99999, 48000, 20), 48000 * 0.45);
  assert.equal(clampVoiceFrequencyHz(99999, 44100, 20), 44100 * 0.45);

  // 5. T1 Bass Drum: proportional fundamental + sweep scaling + >=20 Hz sub floor
  const kickBase = computeBassDrumPitchEnvelope({ ...init.params.track1.kick, pitch: 50, octave: 0 }, 0, 48000);
  const kickUp1 = computeBassDrumPitchEnvelope({ ...init.params.track1.kick, pitch: 50, octave: 1 }, 0, 48000);
  const kickDown2 = computeBassDrumPitchEnvelope({ ...init.params.track1.kick, pitch: 40, octave: -2 }, -1, 48000);
  assert.equal(kickUp1.baseHz, kickBase.baseHz * 2);
  assert.ok(Math.abs(kickUp1.startHz - kickBase.startHz * 2) < 1e-6);
  assert.equal(kickDown2.baseHz, 20); // safely clamped above DC thump

  // 6. T3 Hi-Hat: resonant filter cutoffs track octave proportionally & stay strictly <= 0.45 * sr
  const hatBase = computeHiHatFilterTargets({
    cutoffHz: 6000,
    resonance: 2.2,
    hatMode: 'closed',
    metallicAmt: 0.74,
    pitchPercent: 100,
    octaveFreqScale: 1,
    sampleRate: 48000,
  });
  const hatDown2 = computeHiHatFilterTargets({
    cutoffHz: 6000,
    resonance: 2.2,
    hatMode: 'closed',
    metallicAmt: 0.74,
    pitchPercent: 100,
    octaveFreqScale: 0.25,
    sampleRate: 48000,
  });
  const hatUp3 = computeHiHatFilterTargets({
    cutoffHz: 13000,
    resonance: 2.2,
    hatMode: 'sizzle',
    metallicAmt: 0.74,
    pitchPercent: 200,
    octaveFreqScale: 8,
    sampleRate: 44100,
  });
  assert.ok(Math.abs(hatDown2.bpFreq - hatBase.bpFreq * 0.25) < 1e-6);
  assert.ok(hatUp3.bpFreq <= 44100 * 0.45);
  assert.ok(hatUp3.hpFreq <= 44100 * 0.45);

  // 7. Resonators track octave & fold cleanly above 128-sample Web Audio render quantum at +2/+3 octaves
  const resSnareBase = computeVoiceResonatorTargets('snare', { ...init.params.track2.snare, resMix: 50, resTune: 220, octave: 0 }, undefined, 48000, 0);
  const resSnareUp1 = computeVoiceResonatorTargets('snare', { ...init.params.track2.snare, resMix: 50, resTune: 220, octave: 1 }, undefined, 48000, 0);
  assert.equal(resSnareUp1.effectiveTuneHz, resSnareBase.effectiveTuneHz * 2);
  const resFmExtreme = computeVoiceResonatorTargets('fmsynth', { ...init.params.track4.fmsynth, resMix: 60, resKeyTrack: 'octUp', octave: 2 }, 4186, 48000, 1);
  assert.ok(resFmExtreme.delayTimeSec >= 128 / 48000);
  assert.ok(resFmExtreme.feedbackGain <= 0.84);

  // 8. Patch randomization preserves user's octave & octInstability across all 4 voices
  const customKick = { ...init.params.track1.kick, octave: -1, octInstability: 42 };
  const rndKick = randomizeHumorParams('kick', () => 0.5, customKick);
  assert.equal(rndKick.octave, -1);
  assert.equal(rndKick.octInstability, 42);
});

test('v3.9 16th-note quantization snaps every non-standard multiplier (4/3, 3/2, 2/3, 2.5x, 7/4) & arp cleanly onto exact 16th grid with zero off-grid hits', () => {
  const bpm = 127;
  const barDur = bpmToBarDurationSec(bpm, 16);
  const step16Sec = barDur / 16;
  const all16Master = Array.from({ length: 16 }, () => true);

  for (const mult of [4 / 3, 3 / 2, 2 / 3, 2.5, 7 / 4, 1.35]) {
    const cycleBars = getMultiplierCycleBars(mult);
    const totalEvents = getMultiplierCycleEventCount(16, mult, 16);
    let prevSlot = -Infinity;

    for (let cycleIdx = 0; cycleIdx < 2; cycleIdx++) {
      const cycleBaseBar = cycleIdx * cycleBars;
      for (let evt = 0; evt < totalEvents; evt++) {
        const rawSec = calculateMultiplierStepHitTimeSec(0, cycleBaseBar, evt, 16, mult, bpm, 0, 16);
        const nextRawSec = calculateMultiplierStepHitTimeSec(
          0,
          cycleBaseBar,
          evt + 1,
          16,
          mult,
          bpm,
          0,
          16
        );
        const timing = resolveQuantizedTrackStepTiming({
          rawHitSec: rawSec,
          nextRawHitSec: nextRawSec,
          quantizeEnabled: true,
          barOriginSec: 0,
          targetStepCount: 16,
          targetActiveMask: all16Master,
          targetSwing: 0,
          bpm,
          seqLength: 16,
          minPlayableSec: Math.max(0, rawSec - 0.01),
          lastScheduledSlotSec: prevSlot,
        });
        // Must NEVER be off-grid: distance from nearest integer 16th-note slot < 1e-6s
        const slotFloat = timing.anchorSec / step16Sec;
        const distToGrid = Math.abs(slotFloat - Math.round(slotFloat)) * step16Sec;
        assert.ok(
          distToGrid < 1e-6,
          `mult=${mult} evt=${evt}: quantized anchor ${timing.anchorSec} drifted ${distToGrid}s off 16th grid`
        );
        // Must NEVER fire earlier than raw event (forward-only quantization)
        assert.ok(timing.anchorSec + 1e-5 >= rawSec);
        if (!timing.collidesWithPreviousSlot) {
          prevSlot = timing.anchorSec;
        }
      }
    }
  }

  // Arp / live boundary snap helper
  assert.ok(Math.abs(snapTimeToNext16thBoundarySec(0, 0, bpm) - 0) < 1e-9);
  assert.ok(Math.abs(snapTimeToNext16thBoundarySec(step16Sec * 0.3, 0, bpm) - step16Sec) < 1e-9);
  assert.ok(Math.abs(snapTimeToNext16thBoundarySec(step16Sec * 1.0, 0, bpm) - step16Sec) < 1e-9);
  assert.ok(Math.abs(snapTimeToNext16thBoundarySec(step16Sec * 1.01, 0, bpm) - step16Sec * 2) < 1e-9);
});

test('v4.0 Squelch is a strict trigger probability gate across all 4 voices: 0% fires 100%, increases proportionally drop triggers alongside Conditional Triggers', () => {
  // At 0% squelch, 100% of scheduled triggers pass regardless of random roll
  for (let i = 0; i <= 100; i++) {
    const r = i / 100.0001;
    assert.equal(shouldPassSquelchGate(0, r), true);
    assert.equal(shouldFireScheduledTrigger('100%', 0, 0, 0.99, r), true);
  }
  // At 0% squelch, ONLY Conditional Triggers can suppress a step
  assert.equal(shouldFireScheduledTrigger('1:2', 0, 0, 0.5, 0.99), true);
  assert.equal(shouldFireScheduledTrigger('1:2', 1, 0, 0.5, 0.0), false);
  assert.equal(shouldFireScheduledTrigger('50%', 0, 0, 0.49, 0.99), true);
  assert.equal(shouldFireScheduledTrigger('50%', 0, 0, 0.51, 0.0), false);

  // At 100% squelch, 0% of triggers pass
  for (let i = 0; i < 100; i++) {
    const r = i / 100;
    assert.equal(shouldPassSquelchGate(100, r), false);
    assert.equal(shouldFireScheduledTrigger('100%', 0, 100, 0.0, r), false);
  }

  // Monotonic proportional drop rate across 0%..100%: P(fire) = 1 - squelch/100
  const samples = 1000;
  let prevRate = 1.01;
  for (const sq of [0, 15, 25, 50, 75, 90, 100]) {
    let passed = 0;
    for (let i = 0; i < samples; i++) {
      const r = (i + 0.5) / samples;
      if (shouldFireScheduledTrigger('100%', 0, sq, 0.0, r)) passed++;
    }
    const rate = passed / samples;
    const expected = 1 - sq / 100;
    assert.ok(
      Math.abs(rate - expected) <= 0.002,
      `squelch=${sq}% fire rate ${rate} drifted from expected ${expected}`
    );
    assert.ok(rate < prevRate, `squelch=${sq}% rate ${rate} must decrease monotonically`);
    prevRate = rate;
  }

  // Every voice/humor defines a squelch knob defaulting to 0%
  for (const humor of ['kick', 'snare', 'hihat', 'fmsynth'] as const) {
    const sqKnob = HUMOR_DEFINITIONS[humor].knobs.find((k) => k.key === 'squelch');
    assert.ok(sqKnob, `${humor} must expose a squelch knob`);
    assert.equal(sqKnob.min, 0);
    assert.equal(sqKnob.max, 100);
    assert.equal(sqKnob.defaultValue, 0);
  }
});

test('v3.9 Default tempo=127, anti-self-oscillation Reverb, extended 1/4D..1/1 Echo sync, Mix strictly last, 6 Bus Drive modes, and desktop viewport scaling', () => {
  assert.equal(DEFAULT_BPM, 127);
  assert.equal(clampBpm(Number.NaN), 127);

  // Mix strictly LAST in PLATE_REVERB_KNOBS
  assert.equal(PLATE_REVERB_KNOBS[PLATE_REVERB_KNOBS.length - 1]?.key, 'reverbMix');

  // Extended sync divisions include 1/4D, 1/2, 1/2D, 1/1 and stay safely <= ECHO_MAX_DELAY_SEC (11.95s) even at 40 BPM
  assert.equal(REVERB_PRE_DELAY_DIVS.length, 11);
  assert.equal(formatReverbPreDelayDiv(REVERB_PRE_DELAY_DIVS[7]), '1/4D');
  assert.equal(formatReverbPreDelayDiv(REVERB_PRE_DELAY_DIVS[8]), '1/2');
  assert.equal(formatReverbPreDelayDiv(REVERB_PRE_DELAY_DIVS[9]), '1/2D');
  assert.equal(formatReverbPreDelayDiv(REVERB_PRE_DELAY_DIVS[10]), '1/1');
  const wholeNote40Bpm = computeReverbPreDelaySec({
    sync: true,
    freeMs: 12,
    track: 'master',
    stepDiv: 16, // 1/1 whole note
    bpm: 40,
    seqLength: 16,
    masterStepCount: 16,
    stepCounts: { track1: 16, track2: 16, track3: 16, track4: 16 },
  });
  assert.ok(wholeNote40Bpm > 5.9 && wholeNote40Bpm <= ECHO_MAX_DELAY_SEC);

  // Anti-self-oscillation: small-signal loop saturator slope <= 0.94 and feedback <= 0.84 -> strict decay < 1.0
  const loopSlope = computeReverbLoopSaturationSample(0.01) / 0.01;
  assert.ok(loopSlope > 0.9 && loopSlope <= 0.95);
  for (const delaySec of [0.012, 0.05, 0.25, 1.5, 6.0, 11.95]) {
    const echo = computeEchoDelayParams(100, delaySec);
    assert.ok(echo.feedbackGain * loopSlope < 0.85, `echo loop gain runaway at delay=${delaySec}`);
    assert.ok(echo.dampHz <= 6500 && echo.dampHz >= 2400);
  }

  // 6 Bus Drive modes: Tape, Fuzz, Fold, Shred, Crush, Chaos — finite [-1, 1], zero DC at x=0, calibrated output trim
  assert.deepEqual(
    DISTORTION_MODES.map((m) => m.value),
    ['tape', 'fuzz', 'fold', 'shred', 'crush', 'chaos']
  );
  for (const mode of DISTORTION_MODES) {
    assert.equal(computeDistortionSample(0, 100, mode.value), 0);
    for (const x of [-1, -0.5, -0.1, 0.1, 0.5, 1]) {
      const y = computeDistortionSample(x, 100, mode.value);
      assert.ok(Number.isFinite(y) && Math.abs(y) <= 1.0001, `${mode.value}(${x})=${y}`);
    }
    const trim = computeDistortionOutputTrim(100, mode.value);
    assert.ok(Number.isFinite(trim) && trim >= 0.45 && trim <= 1.0);
  }

  // Proportional chassis viewport scaling: mobile/tablet stay unscaled (1.0), large laptops/desktops scale up cleanly
  assert.equal(computeChassisViewportScale(390, 844).scaled, false);
  assert.equal(computeChassisViewportScale(1024, 768).scaled, false);
  const laptop15 = computeChassisViewportScale(1440, 900);
  assert.equal(laptop15.scaled, true);
  assert.ok(laptop15.scale > 1.02 && laptop15.scale <= 1.15);
  const fhd = computeChassisViewportScale(1920, 1080);
  assert.equal(fhd.scaled, true);
  assert.ok(fhd.scale > 1.3 && fhd.scale <= 1.45);
  const qhd = computeChassisViewportScale(2560, 1440);
  assert.equal(qhd.scaled, true);
  assert.ok(qhd.scale > 1.75 && qhd.scale <= 1.9);
});

test('Clock-First frame-skipping skips missed steps after lag spikes without burst-playing while preserving on-time triggers', () => {
  // Threshold stays bounded between 32ms and 65ms (and <= 50% of step duration)
  assert.equal(computeLateStepSkipThresholdSec(0.125), 0.0625);
  assert.equal(computeLateStepSkipThresholdSec(0.5), 0.065);
  assert.equal(computeLateStepSkipThresholdSec(0.03), 0.032);

  // On-time or slightly late (within 20ms jitter) plays normally
  assert.equal(shouldSkipLateScheduledStep(10.0, 9.98, 0.125), false);
  assert.equal(shouldSkipLateScheduledStep(10.0, 10.02, 0.125), false);

  // Past lag spike (120ms behind live clock) MUST skip instead of burst-playing backlog
  assert.equal(shouldSkipLateScheduledStep(10.0, 10.12, 0.125), true);
  assert.equal(shouldSkipLateScheduledStep(10.0, 14.5, 0.125), true);
});

test('FM keyboard top-key octave stability keeps C4 in C3 view without cascading jumps to C5/C6/C7', () => {
  // Pressing top key C4 (MIDI 60) while viewing C3..C4 (base=48) must NOT shift base octave!
  assert.equal(resolveNextKeyboardBaseOctave(48, 60, 24, 96), 48);
  assert.equal(resolveNextKeyboardBaseOctave(48, 48, 24, 96), 48);
  assert.equal(resolveNextKeyboardBaseOctave(48, 55, 24, 96), 48);

  // Repeated presses on C4 (60) stay locked at base 48 forever
  let base = 48;
  for (let i = 0; i < 8; i++) {
    base = resolveNextKeyboardBaseOctave(base, 60, 24, 96);
  }
  assert.equal(base, 48);

  // Selecting an out-of-window note (e.g. C5 = 72 from sequencer step) shifts cleanly into range
  assert.equal(resolveNextKeyboardBaseOctave(48, 72, 24, 96), 72);
  // Clamps cleanly at top playable base (C7 = 96, showing C7..C8)
  assert.equal(resolveNextKeyboardBaseOctave(48, 108, 24, 96), 96);
  assert.equal(resolveNextKeyboardBaseOctave(48, 12, 24, 96), 24);
});

test('v4.0 M-Beat Pulse Quantization (1/2x | 1x | 2x | 3x | 4x) computes exact Cycle fractions, rejects legacy 1/16|1/8|1/N, and snaps multiplied tracks cleanly', () => {
  const bpm = 120; // 16-step bar = 2.0s
  const barOrigin = 2.0;
  const allOn = Array(16).fill(true);

  // Default state initializes quantizeGrid strictly to '1x' (never 1/16 or 1/8)
  const initState = createInitialSequencerState();
  assert.equal(initState.quantizeGrid, '1x');

  // Legacy '1/16', '1/8', '1/N' values are strictly rejected and fall back to '1x'
  assert.equal(clampQuantizeGridMode('1/16'), '1x');
  assert.equal(clampQuantizeGridMode('1/8'), '1x');
  assert.equal(clampQuantizeGridMode('1/N'), '1x');
  assert.equal(clampQuantizeGridMode('1/2x'), '1/2x');
  assert.equal(clampQuantizeGridMode('1x'), '1x');
  assert.equal(clampQuantizeGridMode('2x'), '2x');
  assert.equal(clampQuantizeGridMode('3x'), '3x');
  assert.equal(clampQuantizeGridMode('4x'), '4x');

  // Exact Cycle fractions for N = 15: 2/15, 1/15, 1/30, 1/45, 1/60
  assert.deepEqual(getPulseGridFraction('1/2x', 15), { numerator: 2, denominator: 15, label: '2/15' });
  assert.deepEqual(getPulseGridFraction('1x', 15), { numerator: 1, denominator: 15, label: '1/15' });
  assert.deepEqual(getPulseGridFraction('2x', 15), { numerator: 1, denominator: 30, label: '1/30' });
  assert.deepEqual(getPulseGridFraction('3x', 15), { numerator: 1, denominator: 45, label: '1/45' });
  assert.deepEqual(getPulseGridFraction('4x', 15), { numerator: 1, denominator: 60, label: '1/60' });

  // N = 15 Beat Cycle (bar = 2.0s): test all 5 Pulse modes
  const pulse15Sec = 2.0 / 15;

  // 1/2x: every 2 Beat Pulses (0, 2/15, 4/15, ...) -> hit at 0.08s snaps forward to 2/15 * 2.0s
  const qHalf = resolveQuantizedTrackStepTiming({
    rawHitSec: barOrigin + 0.08,
    nextRawHitSec: barOrigin + 0.16,
    quantizeEnabled: true,
    quantizeGrid: '1/2x',
    barOriginSec: barOrigin,
    targetStepCount: 15,
    targetActiveMask: allOn,
    targetSwing: 0,
    bpm,
    seqLength: 16,
    minPlayableSec: barOrigin,
  });
  assert.ok(
    Math.abs(qHalf.anchorSec - (barOrigin + 2 * pulse15Sec)) < 1e-6,
    `expected 1/2x (2/15) at ${barOrigin + 2 * pulse15Sec}, got ${qHalf.anchorSec}`
  );

  // 1x: 1 Beat Pulse (1/15) -> hit at 0.08s snaps forward to 1/15 * 2.0s
  const qOne = resolveQuantizedTrackStepTiming({
    rawHitSec: barOrigin + 0.08,
    nextRawHitSec: barOrigin + 0.16,
    quantizeEnabled: true,
    quantizeGrid: '1x',
    barOriginSec: barOrigin,
    targetStepCount: 15,
    targetActiveMask: allOn,
    targetSwing: 0,
    bpm,
    seqLength: 16,
    minPlayableSec: barOrigin,
  });
  assert.ok(
    Math.abs(qOne.anchorSec - (barOrigin + pulse15Sec)) < 1e-6,
    `expected 1x (1/15) at ${barOrigin + pulse15Sec}, got ${qOne.anchorSec}`
  );

  // 2x: 1/30 Cycle -> hit at 0.08s (> 1/30 = 0.06667s) snaps forward to 2/30 = 1/15
  const qTwo = resolveQuantizedTrackStepTiming({
    rawHitSec: barOrigin + 0.05,
    nextRawHitSec: barOrigin + 0.1,
    quantizeEnabled: true,
    quantizeGrid: '2x',
    barOriginSec: barOrigin,
    targetStepCount: 15,
    targetActiveMask: allOn,
    targetSwing: 0,
    bpm,
    seqLength: 16,
    minPlayableSec: barOrigin,
  });
  assert.ok(
    Math.abs(qTwo.anchorSec - (barOrigin + 2.0 / 30)) < 1e-6,
    `expected 2x (1/30) at ${barOrigin + 2.0 / 30}, got ${qTwo.anchorSec}`
  );

  // 3x: 1/45 Cycle -> hit at 0.02s snaps forward to 1/45 * 2.0s
  const qThree = resolveQuantizedTrackStepTiming({
    rawHitSec: barOrigin + 0.02,
    nextRawHitSec: barOrigin + 0.08,
    quantizeEnabled: true,
    quantizeGrid: '3x',
    barOriginSec: barOrigin,
    targetStepCount: 15,
    targetActiveMask: allOn,
    targetSwing: 0,
    bpm,
    seqLength: 16,
    minPlayableSec: barOrigin,
  });
  assert.ok(
    Math.abs(qThree.anchorSec - (barOrigin + 2.0 / 45)) < 1e-6,
    `expected 3x (1/45) at ${barOrigin + 2.0 / 45}, got ${qThree.anchorSec}`
  );

  // 4x: 1/60 Cycle -> hit at 0.02s snaps forward to 1/60 * 2.0s
  const qFour = resolveQuantizedTrackStepTiming({
    rawHitSec: barOrigin + 0.02,
    nextRawHitSec: barOrigin + 0.08,
    quantizeEnabled: true,
    quantizeGrid: '4x',
    barOriginSec: barOrigin,
    targetStepCount: 15,
    targetActiveMask: allOn,
    targetSwing: 0,
    bpm,
    seqLength: 16,
    minPlayableSec: barOrigin,
  });
  assert.ok(
    Math.abs(qFour.anchorSec - (barOrigin + 2.0 / 60)) < 1e-6,
    `expected 4x (1/60) at ${barOrigin + 2.0 / 60}, got ${qFour.anchorSec}`
  );

  // snapTimeToBeatPulseGridSec works consistently across all 5 Pulse modes for live/idle Arp
  assert.ok(Math.abs(snapTimeToBeatPulseGridSec(barOrigin + 0.05, barOrigin, 15, '1/2x', bpm, 0, 16) - (barOrigin + 4.0 / 15)) < 1e-6);
  assert.ok(Math.abs(snapTimeToBeatPulseGridSec(barOrigin + 0.05, barOrigin, 15, '1x', bpm, 0, 16) - (barOrigin + 2.0 / 15)) < 1e-6);
  assert.ok(Math.abs(snapTimeToBeatPulseGridSec(barOrigin + 0.05, barOrigin, 15, '2x', bpm, 0, 16) - (barOrigin + 2.0 / 30)) < 1e-6);
  assert.ok(Math.abs(snapTimeToBeatPulseGridSec(barOrigin + 0.02, barOrigin, 15, '3x', bpm, 0, 16) - (barOrigin + 2.0 / 45)) < 1e-6);
  assert.ok(Math.abs(snapTimeToBeatPulseGridSec(barOrigin + 0.02, barOrigin, 15, '4x', bpm, 0, 16) - (barOrigin + 2.0 / 60)) < 1e-6);
  // Also verify 4x with N = 16 (64 subdivisions per bar) does NOT clamp down to 16!
  assert.ok(Math.abs(snapTimeToBeatPulseGridSec(barOrigin + 0.01, barOrigin, 16, '4x', bpm, 0, 16) - (barOrigin + 2.0 / 64)) < 1e-6);
});

test('Unified Resonator overhaul: all 4 voices default to 1:1 tracking, A440-octave FIXED defaults, and Option A Detune (+/-12 st) in tracked modes', () => {
  const init = createInitialSequencerState();

  // Default FIXED A440-power-of-2 octave pitches for every instrument
  assert.equal(init.params.track1.kick.resTune, 55);
  assert.equal(init.params.track2.snare.resTune, 220);
  assert.equal(init.params.track3.hihat.resTune, 880);
  assert.equal(init.params.track4.fmsynth.resTune, 220);

  // Every voice supports 1:1, +1 OCT, -1 OCT, and FIXED tracking modes + resDetune (+/-12 st)
  for (const [trackId, humorId, expectedFixedHz] of [
    ['track1', 'kick', 55],
    ['track2', 'snare', 220],
    ['track3', 'hihat', 880],
    ['track4', 'fmsynth', 220],
  ] as const) {
    const baseParams = init.params[trackId][humorId];
    assert.equal(baseParams.resKeyTrack, '1:1');
    assert.equal(baseParams.resDetune, 0);

    const voiceBaseHz = computeVoiceResonatorBaseFreqHz(humorId, baseParams);
    const t1to1 = computeVoiceResonatorTargets(humorId, { ...baseParams, resMix: 50, resKeyTrack: '1:1' });
    const tOctUp = computeVoiceResonatorTargets(humorId, { ...baseParams, resMix: 50, resKeyTrack: 'octUp' });
    const tOctDown = computeVoiceResonatorTargets(humorId, { ...baseParams, resMix: 50, resKeyTrack: 'octDown' });
    const tDetuneUpOct = computeVoiceResonatorTargets(humorId, { ...baseParams, resMix: 50, resKeyTrack: '1:1', resDetune: 12 });
    const tFixed = computeVoiceResonatorTargets(humorId, { ...baseParams, resMix: 50, resKeyTrack: 'off', octave: 2 });

    assert.ok(Math.abs(t1to1.effectiveTuneHz - voiceBaseHz) < 1e-3, `${humorId} 1:1 mismatch`);
    assert.ok(Math.abs(tOctUp.effectiveTuneHz - Math.min(10000, Math.max(20, voiceBaseHz * 2))) < 1e-2, `${humorId} +1 OCT mismatch`);
    assert.ok(Math.abs(tOctDown.effectiveTuneHz - Math.min(10000, Math.max(20, voiceBaseHz * 0.5))) < 1e-2, `${humorId} -1 OCT mismatch`);
    assert.ok(Math.abs(tDetuneUpOct.effectiveTuneHz - tOctUp.effectiveTuneHz) < 1e-2, `${humorId} +12 st detune should equal +1 OCT`);
    assert.equal(tFixed.effectiveTuneHz, expectedFixedHz, `${humorId} FIXED mode must stay locked to ${expectedFixedHz} Hz even when octave=+2`);
  }
});


test('Adversarial QA #1: Quantization stress test across 3x, 5x, 7x, 0.33x, 1.5x, 4/3x, 2/3x, 7/4x with GC stalls & sparse masks has ZERO off-grid hits and ZERO double-triggers', () => {
  const testMults = [3, 5, 7, 0.33, 1.5, 4 / 3, 2 / 3, 7 / 4, 2.5, 0.25, 16];
  const masks: Record<string, boolean[]> = {
    all16: Array(16).fill(true),
    quarters: Array.from({ length: 16 }, (_, i) => i % 4 === 0),
    singleBeat1: Array.from({ length: 16 }, (_, i) => i === 0),
    empty: Array(16).fill(false),
  };

  for (const [maskName, mask] of Object.entries(masks)) {
    for (const mult of testMults) {
      for (const bpm of [60, 127, 240]) {
        for (const swing of [0, 18, -22]) {
          const barOrigin = 1.0;
          const seqLen = 16;
          const partStepCount = 16;
          const barDur = bpmToBarDurationSec(bpm, seqLen);
          const step16Dur = bpmToStepDurationMs(bpm) / 1000;
          const cycleBars = getMultiplierCycleBars(mult);
          const eventCount = getMultiplierCycleEventCount(partStepCount, mult, seqLen);
          let cycleStartBar = 0;
          let cycleStepIndex = 0;
          let lastSlot = -Infinity;
          let prevFired = -Infinity;
          let curTime = barOrigin - 0.05;
          const endTime = barOrigin + 6 * barDur;
          let tick = 0;

          while (curTime < endTime) {
            tick += 1;
            curTime += tick === 18 ? 0.13 : 0.025; // inject a 130ms GC stall
            const horizon = curTime + 0.1;
            let safety = 0;
            while (safety < 96) {
              const rawHitSec = calculateMultiplierStepHitTimeSec(
                barOrigin,
                cycleStartBar,
                cycleStepIndex,
                partStepCount,
                mult,
                bpm,
                swing,
                seqLen
              );
              if (rawHitSec > horizon) break;
              const cycleEndSec = barOrigin + (cycleStartBar + cycleBars) * barDur;
              const nextCycleRawSec = calculateMultiplierStepHitTimeSec(
                barOrigin,
                cycleStartBar,
                cycleStepIndex + 1,
                partStepCount,
                mult,
                bpm,
                swing,
                seqLen
              );
              const nextRawHitSec =
                cycleStepIndex + 1 < eventCount
                  ? Math.min(nextCycleRawSec, cycleEndSec)
                  : cycleEndSec;

              const timing = resolveQuantizedTrackStepTiming({
                rawHitSec,
                nextRawHitSec,
                quantizeEnabled: true,
                barOriginSec: barOrigin,
                targetStepCount: 16,
                targetActiveMask: mask,
                targetSwing: swing,
                bpm,
                seqLength: seqLen,
                minPlayableSec: curTime + 0.002,
                lastScheduledSlotSec: lastSlot,
              });

              if (!timing.collidesWithPreviousSlot) {
                lastSlot = timing.scheduledRawSec;
                const t = timing.anchorSec;
                const snapped = snapTimeToNext16thBoundarySec(
                  t - 1e-4,
                  barOrigin,
                  bpm,
                  swing,
                  seqLen
                );
                const errMs = Math.abs(t - snapped) * 1000;
                const distFromGridMs = Math.min(errMs, Math.abs(errMs - step16Dur * 1000));
                assert.ok(
                  distFromGridMs < 0.2,
                  `OFF-GRID mask=${maskName} mult=${mult} bpm=${bpm} sw=${swing}: err=${distFromGridMs.toFixed(3)}ms`
                );
                if (Number.isFinite(prevFired)) {
                  assert.ok(
                    t - prevFired >= 0.004,
                    `DOUBLE-TRIG mask=${maskName} mult=${mult} bpm=${bpm} sw=${swing}: dt=${((t - prevFired) * 1000).toFixed(2)}ms`
                  );
                }
                prevFired = t;
              }

              cycleStepIndex += 1;
              if (cycleStepIndex >= eventCount) {
                cycleStepIndex = 0;
                cycleStartBar += cycleBars;
              }
              safety += 1;
            }
          }
        }
      }
    }
  }
});

test('Adversarial QA #2: Expanded 12-color palette and dynamic per-instance slot coloring guarantee 4 unique colors even with duplicate instruments', () => {
  assert.ok(EXPANDED_SLOT_PALETTE.length >= 12, 'Expanded palette must contain at least 12 colors');
  const uniquePalette = new Set(EXPANDED_SLOT_PALETTE.map((c) => c.toUpperCase()));
  assert.equal(uniquePalette.size, EXPANDED_SLOT_PALETTE.length, 'Palette colors must be unique');
  for (const hex of EXPANDED_SLOT_PALETTE) {
    assert.match(hex, /^#[0-9A-Fa-f]{6}$/);
  }

  // Default 4 distinct instruments retain their canonical signature hues
  const defaultColors = resolveTrackAccentColors({
    track1: 'kick',
    track2: 'snare',
    track3: 'hihat',
    track4: 'fmsynth',
  });
  assert.equal(defaultColors.track1, '#FF6200');
  assert.equal(defaultColors.track2, '#00D0FF');
  assert.equal(defaultColors.track3, '#9D4EDD');
  assert.equal(defaultColors.track4, '#10B981');

  // Duplicate slots (e.g., Bass Drum in Slot 1 + Slot 2) NEVER share a color
  const dualKick = resolveTrackAccentColors({
    track1: 'kick',
    track2: 'kick',
    track3: 'hihat',
    track4: 'fmsynth',
  });
  assert.equal(dualKick.track1, '#FF6200');
  assert.notEqual(dualKick.track2, dualKick.track1);
  assert.equal(new Set(Object.values(dualKick)).size, 4);

  // Quadruple identical voices across all 4 slots still produce 4 unique colors
  for (const voice of ['kick', 'snare', 'hihat', 'fmsynth'] as const) {
    const quad = resolveTrackAccentColors({
      track1: voice,
      track2: voice,
      track3: voice,
      track4: voice,
    });
    assert.equal(quad.track1, HUMOR_DEFINITIONS[voice].accentHex);
    assert.equal(
      new Set(Object.values(quad)).size,
      4,
      `4x ${voice} must produce 4 distinct slot colors`
    );
  }

  // Pairs of duplicates (2x Snare + 2x FM Synth) produce 4 unique colors without collisions
  const twoPairs = resolveTrackAccentColors({
    track1: 'snare',
    track2: 'snare',
    track3: 'fmsynth',
    track4: 'fmsynth',
  });
  assert.equal(twoPairs.track1, '#00D0FF');
  assert.equal(twoPairs.track3, '#10B981');
  assert.equal(new Set(Object.values(twoPairs)).size, 4);
});

test('Adversarial QA #3 & #4: Reverb worst-case spectral loop gain stays strictly < 1.0 across 1Hz..22kHz and Plate Echo buffer handles 1/1 Whole Note at MIN_BPM safely', () => {
  const biquadMag = (
    type: 'lowpass' | 'highpass',
    f0: number,
    Q: number,
    fs: number,
    f: number
  ): number => {
    const w0 = (2 * Math.PI * f0) / fs;
    const cosw0 = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Q);
    const b0 = type === 'lowpass' ? (1 - cosw0) / 2 : (1 + cosw0) / 2;
    const b1 = type === 'lowpass' ? 1 - cosw0 : -(1 + cosw0);
    const b2 = b0;
    const a0 = 1 + alpha;
    const a1 = -2 * cosw0;
    const a2 = 1 - alpha;
    const w = (2 * Math.PI * f) / fs;
    const numRe = b0 + b1 * Math.cos(w) + b2 * Math.cos(2 * w);
    const numIm = -b1 * Math.sin(w) - b2 * Math.sin(2 * w);
    const denRe = a0 + a1 * Math.cos(w) + a2 * Math.cos(2 * w);
    const denIm = -a1 * Math.sin(w) - a2 * Math.sin(2 * w);
    return Math.hypot(numRe, numIm) / Math.hypot(denRe, denIm);
  };

  const echo100 = computeEchoDelayParams(100, 0.5);
  const lineB100 = computeLineBReverbParams(100);
  const eps = 1e-6;
  const maxShaperSlope =
    (computeReverbLoopSaturationSample(eps) - computeReverbLoopSaturationSample(-eps)) / (2 * eps);

  let worstA = 0;
  let worstB = 0;
  for (let f = 1; f <= 22000; f += 10) {
    const hp = biquadMag('highpass', 32, 0.707, 48000, f);
    const lpA = biquadMag('lowpass', echo100.dampHz, 0.5, 48000, f);
    const lpB = biquadMag('lowpass', lineB100.dampHz, 0.5, 48000, f);
    worstA = Math.max(worstA, hp * lpA * maxShaperSlope * echo100.feedbackGain);
    worstB = Math.max(worstB, hp * lpB * maxShaperSlope * lineB100.feedbackGain);
  }
  assert.ok(worstA < 0.8, `Line A worst-case loop gain must stay < 0.80, got ${worstA}`);
  assert.ok(worstB < 0.76, `Line B worst-case loop gain must stay < 0.76, got ${worstB}`);
  // Even with hypothetical zero damping (|H_lp| = 1.0), peak loop gain stays strictly < 1.0
  assert.ok(ECHO_MAX_FEEDBACK * maxShaperSlope < 0.85);
  assert.ok(PLATE_MAX_FEEDBACK * maxShaperSlope < 0.78);

  // Plate Echo Buffer Safety at MIN_BPM (3 BPM): Whole Note 1/1 = 80.0s < ECHO_DELAY_NODE_MAX_SEC (82.0s < 180s)
  const expectedWholeAtMinBpm = (60 / MIN_BPM) * 4;
  assert.equal(ECHO_WHOLE_NOTE_AT_MIN_BPM_SEC, expectedWholeAtMinBpm);
  assert.ok(ECHO_DELAY_NODE_MAX_SEC > expectedWholeAtMinBpm);
  assert.ok(ECHO_DELAY_NODE_MAX_SEC < 180);

  const wholeAtMinBpm = computeReverbPreDelaySec({
    sync: true,
    freeMs: 12,
    track: 'master',
    stepDiv: 16,
    bpm: MIN_BPM,
    seqLength: 16,
    masterStepCount: 16,
    stepCounts: { track1: 16, track2: 16, track3: 16, track4: 16 },
  });
  assert.equal(wholeAtMinBpm, expectedWholeAtMinBpm);
  assert.ok(wholeAtMinBpm < ECHO_DELAY_NODE_MAX_SEC);

  // Edge case: track stepCount = 1 with 1/1 Whole Note must clamp safely below DelayNode maxDelayTime
  const singleStepTrackDelay = computeReverbPreDelaySec({
    sync: true,
    freeMs: 12,
    track: 'track1',
    stepDiv: 16,
    bpm: MIN_BPM,
    seqLength: 16,
    masterStepCount: 16,
    stepCounts: { track1: 1, track2: 16, track3: 16, track4: 16 },
  });
  assert.ok(singleStepTrackDelay <= ECHO_MAX_DELAY_SEC);
  assert.ok(singleStepTrackDelay < ECHO_DELAY_NODE_MAX_SEC);
});

test('Adversarial QA #5: All 6 Bus Drive modes match AC-coupled RMS loudness within +/-1.5 dB across 25%..100% drive', () => {
  const modes = DISTORTION_MODES.map((m) => m.value);
  const N = 4096;
  const sig = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / 48000;
    sig[i] =
      0.45 * Math.sin(2 * Math.PI * 65 * t) +
      0.25 * Math.sin(2 * Math.PI * 220 * t) +
      0.15 * Math.sin(2 * Math.PI * 1140 * t);
  }
  for (const drive of [25, 50, 75, 100]) {
    const rmsByMode: Record<string, number> = {};
    for (const mode of modes) {
      const trim = computeDistortionOutputTrim(drive, mode);
      let sumSq = 0;
      let dc = 0;
      for (let i = 0; i < N; i++) {
        const y = computeDistortionSample(sig[i], drive, mode) * trim;
        sumSq += y * y;
        dc += y;
      }
      const mean = dc / N;
      rmsByMode[mode] = Math.sqrt(Math.max(1e-9, sumSq / N - mean * mean));
    }
    const ref = rmsByMode.tape;
    const maxDeltaDb = drive === 100 ? 0.5 : 1.5;
    for (const mode of modes) {
      const deltaDb = Math.abs(20 * Math.log10(rmsByMode[mode] / ref));
      assert.ok(
        deltaDb <= maxDeltaDb,
        `Bus Drive mode=${mode} @ ${drive}% deviated ${deltaDb.toFixed(2)} dB from tape (limit ${maxDeltaDb} dB)`
      );
    }
  }
});

test('Strict QA #1: 5-second AudioContext.currentTime jump skips cleanly across swings (-50..+50%) & multipliers without burst-playing or spinning', () => {
  const barOrigin = 1.0;
  for (const bpm of [60, 127, 240]) {
    for (const swing of [-50, -25, 0, 25, 50]) {
      for (const mult of [0.5, 1, 1.5, 4 / 3, 3, 7]) {
        const partSteps = 13;
        const seqLen = 16;
        const barDur = bpmToBarDurationSec(bpm, seqLen);
        const stepDur = (barDur * mult) / partSteps;
        const cycleBars = getMultiplierCycleBars(mult);
        const eventCount = getMultiplierCycleEventCount(partSteps, mult, seqLen);

        // Start cursor at bar 0, step 0, then simulate a sudden 5.0-second CPU freeze / screen wake
        let cycleStartBar = 0;
        let cycleStepIndex = 0;
        const jumpedNow = barOrigin + 5.0;
        const horizon = jumpedNow + 0.1;

        let iterations = 0;
        const firedTimes: number[] = [];
        while (iterations < 64) {
          iterations += 1;
          const rawHitSec = calculateMultiplierStepHitTimeSec(
            barOrigin,
            cycleStartBar,
            cycleStepIndex,
            partSteps,
            mult,
            bpm,
            swing,
            seqLen
          );
          if (shouldSkipLateScheduledStep(rawHitSec, jumpedNow, stepDur)) {
            const aligned = realignMultiplierCursorAfterHorizon(
              jumpedNow,
              -Infinity,
              barOrigin,
              barDur,
              cycleStartBar,
              mult,
              partSteps,
              seqLen,
              swing
            );
            cycleStartBar = aligned.cycleStartBar;
            cycleStepIndex = aligned.cycleStepIndex;
            continue;
          }
          if (rawHitSec > horizon) break;
          firedTimes.push(rawHitSec);
          cycleStepIndex += 1;
          if (cycleStepIndex >= eventCount) {
            cycleStepIndex = 0;
            cycleStartBar += cycleBars;
          }
        }

        // Must never spin into safety cap, and every fired event must be strictly within live window (no backlog burst!)
        assert.ok(iterations < 24, `Realign spun ${iterations} times (bpm=${bpm}, swing=${swing}, mult=${mult})`);
        for (const t of firedTimes) {
          assert.ok(
            t >= jumpedNow - 0.066 && t <= horizon + 1e-6,
            `Backlog/off-window hit ${t} after 5s jump to ${jumpedNow} (bpm=${bpm}, swing=${swing}, mult=${mult})`
          );
        }
        // Verify next unscheduled cursor step is strictly ahead of horizon (landed on the exact right step)
        const nextRaw = calculateMultiplierStepHitTimeSec(
          barOrigin,
          cycleStartBar,
          cycleStepIndex,
          partSteps,
          mult,
          bpm,
          swing,
          seqLen
        );
        assert.ok(nextRaw > horizon, `Cursor stopped behind horizon: ${nextRaw} <= ${horizon}`);
      }
    }
  }
});

test('Strict QA #3: Universal Keyboard boundary check across all 9 octaves (C0..C9) guarantees exact 2x octave span and zero jump', () => {
  const maxBase = Math.floor((MAX_FM_MIDI - 12) / 12) * 12;
  assert.equal(maxBase, 108); // C8 -> keyboard displays C8..C9 (MIDI 108..120), never G8 (115)!

  for (let base = MIN_FM_MIDI; base <= maxBase; base += 12) {
    const firstMidi = base;
    const lastMidi = base + 12;
    assert.equal(firstMidi % 12, 0, `First key MIDI ${firstMidi} must be C`);
    assert.equal(lastMidi % 12, 0, `Last key MIDI ${lastMidi} must be C`);

    // Exact octave frequency doubling from first key to last key
    const fFirst = midiToFreq(firstMidi);
    const fLast = midiToFreq(lastMidi);
    assert.ok(Math.abs(fLast / fFirst - 2.0) < 1e-9, `Octave ratio mismatch at base ${base}`);

    // Pressing first or last key repeatedly NEVER shifts base octave
    assert.equal(resolveNextKeyboardBaseOctave(base, firstMidi, MIN_FM_MIDI, maxBase), base);
    assert.equal(resolveNextKeyboardBaseOctave(base, lastMidi, MIN_FM_MIDI, maxBase), base);

    // Live audition exact MIDI pitch survives every ROOT transposition (C1=24..C5=72)
    for (const rootMidi of [24, 36, 48, 60, 72]) {
      const liveArgFirst = firstMidi - (rootMidi - DEFAULT_FM_NOTE);
      const liveArgLast = lastMidi - (rootMidi - DEFAULT_FM_NOTE);
      assert.equal(resolveEffectiveFmMidi(liveArgFirst, rootMidi), firstMidi);
      assert.equal(resolveEffectiveFmMidi(liveArgLast, rootMidi), lastMidi);
    }
  }
});

test('Strict QA #4: M-Beat M=13 quantization math across 1/2x..4x with non-1x multipliers (1.5x, 4/3x, 2x, 0.75x) lands strictly on target grid', () => {
  const bpm = 120;
  const barOrigin = 2.0;
  const allOn = Array(16).fill(true);

  for (const seqLen of [16, 13] as const) {
    const barDur = bpmToBarDurationSec(bpm, seqLen);
    const stepMDur = barDur / 13;

    for (const mult of [1.5, 4 / 3, 2, 0.75]) {
      const eventCount = getMultiplierCycleEventCount(13, mult, seqLen);
      for (const grid of ['1/2x', '1x', '2x', '3x', '4x'] as const) {
        let lastSlot = -Infinity;
        for (let i = 0; i < Math.min(eventCount, 20); i++) {
          const raw = calculateMultiplierStepHitTimeSec(barOrigin, 0, i, 13, mult, bpm, 0, seqLen);
          const nextRaw = calculateMultiplierStepHitTimeSec(barOrigin, 0, i + 1, 13, mult, bpm, 0, seqLen);
          const res = resolveQuantizedTrackStepTiming({
            rawHitSec: raw,
            nextRawHitSec: nextRaw,
            quantizeEnabled: true,
            quantizeGrid: grid,
            barOriginSec: barOrigin,
            targetStepCount: 13,
            targetActiveMask: allOn,
            targetSwing: 0,
            bpm,
            seqLength: seqLen,
            minPlayableSec: barOrigin,
            lastScheduledSlotSec: lastSlot,
          });
          if (res.collidesWithPreviousSlot) continue;
          lastSlot = res.scheduledRawSec;

          const relBarOffset = ((res.anchorSec - barOrigin) % barDur + barDur) % barDur;
          if (grid === '1/2x') {
            // Every 2 M-Beat Pulses (even pulse indices 0, 2, 4, ..., 12)
            const idxM = Math.round(relBarOffset / stepMDur);
            const err = Math.abs(relBarOffset - idxM * stepMDur);
            assert.ok(err < 1e-5 && idxM % 2 === 0, `1/2x off-grid seqLen=${seqLen} mult=${mult}: idxM=${idxM} err=${err}`);
          } else {
            const subMult = grid === '4x' ? 4 : grid === '3x' ? 3 : grid === '2x' ? 2 : 1;
            const slotDur = stepMDur / subMult;
            const idxSub = Math.round(relBarOffset / slotDur);
            const err = Math.abs(relBarOffset - idxSub * slotDur);
            assert.ok(err < 1e-5, `${grid} off-grid seqLen=${seqLen} mult=${mult}: err=${err}`);
          }
        }
      }
    }
  }
});

test('Adversarial v4.0 Audit #1: M-Beat M = 7, 13, 15 across all 5 Pulse modes (1/2x..4x) x prime/rational multipliers over 12 cycles has zero drift, zero double-triggers, and clean wrap-around', () => {
  const allOn = Array(16).fill(true);
  const modes = ['1/2x', '1x', '2x', '3x', '4x'] as const;
  const multipliers = [3, 5, 7, 4 / 3, 3 / 2, 2 / 3, 0.33, 1.5, 2.5];

  for (const m of [7, 13, 15]) {
    for (const bpm of [118, 240, 300]) {
      const barOrigin = 100.123456; // High offset to expose IEEE-754 mantissa drift
      const barDur = bpmToBarDurationSec(bpm, m);
      const stepMDur = barDur / m;

      for (const mode of modes) {
        const subMult = mode === '1/2x' ? 0.5 : mode === '1x' ? 1 : mode === '2x' ? 2 : mode === '3x' ? 3 : 4;
        const slotDur = stepMDur / subMult;
        const validPhases = new Set<number>();
        if (mode === '1/2x') {
          for (let s = 0; s < m; s += 2) validPhases.add(s / m);
        } else {
          const denom = m * subMult;
          for (let k = 0; k < denom; k++) validPhases.add(k / denom);
        }

        for (const mult of multipliers) {
          let lastSlot = -Infinity;
          let triggeredCount = 0;
          const totalSteps = m * 4; // Span multiple cycle wrap-arounds
          for (let i = 0; i < totalSteps; i++) {
            const raw = calculateMultiplierStepHitTimeSec(barOrigin, 0, i, m, mult, bpm, 0, m);
            const nextRaw = calculateMultiplierStepHitTimeSec(barOrigin, 0, i + 1, m, mult, bpm, 0, m);
            const res = resolveQuantizedTrackStepTiming({
              rawHitSec: raw,
              nextRawHitSec: nextRaw,
              quantizeEnabled: true,
              quantizeGrid: mode,
              barOriginSec: barOrigin,
              targetStepCount: m,
              targetActiveMask: allOn,
              targetSwing: 0,
              bpm,
              seqLength: m,
              minPlayableSec: barOrigin,
              lastScheduledSlotSec: lastSlot,
            });
            if (res.collidesWithPreviousSlot) continue;
            // Strictly monotonic — zero double-triggers even at 300 BPM 4x
            assert.ok(
              res.scheduledRawSec > lastSlot + 1e-4,
              `Duplicate/non-monotonic slot at M=${m} bpm=${bpm} mode=${mode} mult=${mult}: ${res.scheduledRawSec} <= ${lastSlot}`
            );
            lastSlot = res.scheduledRawSec;
            triggeredCount++;

            // Verify exact alignment to one of the valid M-Beat Pulse grid phases
            const relPhase = (((res.anchorSec - barOrigin) / barDur) % 1 + 1) % 1;
            const wrappedPhase = Math.abs(relPhase - 1) < 1e-5 ? 0 : relPhase;
            let minErr = Infinity;
            for (const vp of validPhases) {
              const err = Math.abs(wrappedPhase - vp);
              if (err < minErr) minErr = err;
            }
            assert.ok(
              minErr < 1e-5,
              `Off-grid drift at M=${m} bpm=${bpm} mode=${mode} mult=${mult} i=${i}: phase=${wrappedPhase} err=${minErr} slotDur=${slotDur}`
            );
          }
          assert.ok(triggeredCount > 0, `No triggers emitted for M=${m} mode=${mode} mult=${mult}`);
        }
      }
    }
  }
});

test('Adversarial v4.0 Audit #2: Odd-M 1/2x muted step-0 wrap-around respects active mask and 300 BPM 4x swing preserves adjacent distinct slots', () => {
  // Odd M = 7, 1/2x mode with step 0 muted -> active 1/2x pulses are [2/7, 4/7, 6/7]
  const bpm = 120;
  const barOrigin = 0;
  const barDur = bpmToBarDurationSec(bpm, 7);
  const maskStep0Muted = [false, true, true, true, true, true, true];
  // Hit at 6.5/7 must wrap cleanly across bar boundary onto bar 1 + 2/7 (NOT disabled 0/7!)
  const hitNearWrap = (6.5 / 7) * barDur;
  const wrapped = resolveQuantizedTrackStepTiming({
    rawHitSec: hitNearWrap,
    nextRawHitSec: barDur + (1 / 7) * barDur,
    quantizeEnabled: true,
    quantizeGrid: '1/2x',
    barOriginSec: barOrigin,
    targetStepCount: 7,
    targetActiveMask: maskStep0Muted,
    targetSwing: 0,
    bpm,
    seqLength: 7,
    minPlayableSec: 0,
    lastScheduledSlotSec: (6 / 7) * barDur,
  });
  const expectedWrapSec = barDur + (2 / 7) * barDur;
  assert.ok(
    Math.abs(wrapped.scheduledRawSec - expectedWrapSec) < 1e-5,
    `Expected odd-M 1/2x wrap to bar+2/7 (${expectedWrapSec}), got ${wrapped.scheduledRawSec}`
  );
  assert.equal(wrapped.collidesWithPreviousSlot, false);

  // High-BPM (300 BPM) 4x Pulse at M = 16 with swing = +30%:
  // Swung track steps on the exact 4x grid (min slot gap = 8.75ms) must preserve ALL 64/64 distinct slots with zero false collisions
  const fastBarDur = bpmToBarDurationSec(300, 16); // 0.8s -> nominal 4x slot = 12.5ms, swung compressed half = 8.75ms
  const all16 = Array(16).fill(true);
  let prevSwungSlot = -Infinity;
  let swungDistinctCount = 0;
  for (let k = 0; k < 64; k++) {
    const raw = warpBarPhase(k / 64, 30, 16) * fastBarDur;
    const nextRaw = warpBarPhase((k + 1) / 64, 30, 16) * fastBarDur;
    const res = resolveQuantizedTrackStepTiming({
      rawHitSec: raw,
      nextRawHitSec: nextRaw,
      quantizeEnabled: true,
      quantizeGrid: '4x',
      barOriginSec: 0,
      targetStepCount: 16,
      targetActiveMask: all16,
      targetSwing: 30,
      bpm: 300,
      seqLength: 16,
      minPlayableSec: 0,
      lastScheduledSlotSec: prevSwungSlot,
    });
    assert.equal(res.collidesWithPreviousSlot, false, `False collision on swung 4x slot k=${k} at 300 BPM +30% swing`);
    assert.ok(res.scheduledRawSec > prevSwungSlot + 0.005, `Non-monotonic slot k=${k}`);
    swungDistinctCount++;
    prevSwungSlot = res.scheduledRawSec;
  }
  assert.equal(swungDistinctCount, 64);

  // Unswung 4x input snapping forward onto +30% swung grid coalesces the 8 delayed offbeat cells (64 - 8 = 56) without double-triggering
  let prevUnswungSlot = -Infinity;
  let unswungDistinctCount = 0;
  for (let k = 0; k < 64; k++) {
    const raw = (k / 64) * fastBarDur;
    const nextRaw = ((k + 1) / 64) * fastBarDur;
    const res = resolveQuantizedTrackStepTiming({
      rawHitSec: raw,
      nextRawHitSec: nextRaw,
      quantizeEnabled: true,
      quantizeGrid: '4x',
      barOriginSec: 0,
      targetStepCount: 16,
      targetActiveMask: all16,
      targetSwing: 30,
      bpm: 300,
      seqLength: 16,
      minPlayableSec: 0,
      lastScheduledSlotSec: prevUnswungSlot,
    });
    if (!res.collidesWithPreviousSlot) {
      assert.ok(res.scheduledRawSec > prevUnswungSlot + 0.005);
      unswungDistinctCount++;
      prevUnswungSlot = res.scheduledRawSec;
    }
  }
  assert.equal(unswungDistinctCount, 56);
});

test('Release Update #1: Wake-gap clamping detects screen-lock jumps (>150ms or >1 beat) and anchors live resume cleanly with zero backlog', async () => {
  const { shouldResetSchedulerForWakeGap, WAKE_GAP_RESET_THRESHOLD_SEC, WAKE_RESUME_OFFSET_SEC } = await import('./sequencerLogic');

  assert.equal(WAKE_GAP_RESET_THRESHOLD_SEC, 0.15);
  assert.equal(WAKE_RESUME_OFFSET_SEC, 0.025);

  // Normal 25ms tick stays continuous
  assert.equal(shouldResetSchedulerForWakeGap(0.025, 120), false);
  // 10s screen-lock wake triggers immediate O(1) cursor reset
  assert.equal(shouldResetSchedulerForWakeGap(10.0, 120), true);
  // High BPM (300 BPM = 0.2s beat): 160ms gap > 150ms triggers reset
  assert.equal(shouldResetSchedulerForWakeGap(0.16, 300), true);
  // Negative clock jump safely resets
  assert.equal(shouldResetSchedulerForWakeGap(-1.0, 120), true);

  const resumeAnchor = computeWakeResumeAnchorSec(20.0);
  assert.ok(Math.abs(resumeAnchor - 20.025) < 1e-9);
});

test('Release Update #2: Proactive M-Beat lookahead & unified ratchet quantization snap fractional 2.7x early to nearest slot and route all ratchets identically', async () => {
  const { quantizeTriggerToMBeatGrid, resolveUnifiedStepTriggersWithMBeat } = await import('./sequencerLogic');

  const bpm = 120; // barDur = 2.0s, 1x M=16 slot = 0.125s
  const all16 = Array(16).fill(true);

  // Proactive lookahead widens automatically to cover >= half an M-Beat slot so nearest-slot backward snap is still playable!
  const lookahead1x = computeProactiveMBeatLookaheadSec(bpm, 16, 16, '1x', 0.1);
  assert.ok(lookahead1x >= 0.1625, `Expected lookahead >= 0.1625s for 1x M=16, got ${lookahead1x}`);

  // 2.7x multiplier at 120 BPM: Step 3 raw = 3 * (0.125 * 2.7) = 1.0125s.
  // Nearest 1x M-Beat slot is 1.000s (12.5ms earlier), NOT 1.125s (112.5ms late)!
  // Because proactive lookahead evaluated it at now = 0.90s (minPlayableSec = 0.908s), 1.000s is strictly playable!
  const snapped = quantizeTriggerToMBeatGrid({
    candidateHitSec: 1.0125,
    quantizeEnabled: true,
    quantizeGrid: '1x',
    barOriginSec: 0,
    targetStepCount: 16,
    targetActiveMask: all16,
    targetSwing: 0,
    bpm,
    seqLength: 16,
    minPlayableSec: 0.908,
    lastScheduledSlotSec: 0.625,
  });
  assert.ok(
    Math.abs(snapped.anchorSec - 1.0) < 1e-6,
    `2.7x Step 3 (1.0125s) must proactively snap to nearest slot 1.000s, got ${snapped.anchorSec}`
  );
  assert.equal(snapped.collidesWithPreviousSlot, false);

  // Unified ratchet quantization on odd M-Beat counts (7 and 13) across all 5 pulse settings
  for (const m of [7, 13]) {
    const barDur = bpmToBarDurationSec(bpm, m);
    const stepMDur = barDur / m;
    for (const grid of ['1/2x', '1x', '2x', '3x', '4x'] as const) {
      const subMult = grid === '1/2x' ? 0.5 : grid === '1x' ? 1 : grid === '2x' ? 2 : grid === '3x' ? 3 : 4;
      const slotDur = stepMDur / subMult;
      const resolved = resolveUnifiedStepTriggersWithMBeat({
        rawHitSec: stepMDur * 1.13,
        nextRawHitSec: stepMDur * 2.13,
        ratchetCount: 4,
        quantizeEnabled: true,
        quantizeGrid: grid,
        barOriginSec: 0,
        targetStepCount: m,
        targetActiveMask: all16,
        targetSwing: 0,
        bpm,
        seqLength: m,
        minPlayableSec: 0,
        lastScheduledSlotSec: -Infinity,
      });
      const events = resolved.triggerTimesSec;
      assert.ok(events.length >= 1 && events.length <= 4);
      for (let idx = 0; idx < events.length; idx++) {
        if (idx > 0) {
          assert.ok(events[idx] > events[idx - 1] + 1e-4, 'Ratchets must coalesce cleanly without double-hits');
        }
        const rel = ((events[idx] % barDur) + barDur) % barDur;
        const nearestIdx = Math.round(rel / slotDur);
        assert.ok(Math.abs(rel - nearestIdx * slotDur) < 1e-5, `Ratchet hit #${idx} off M=${m} ${grid} grid`);
      }
    }
  }
});

test('Release Update #3: Step OFF -> ON completely wipes stored pLocks, ratchets, conditions, and fmNotes', async () => {
  const { toggleStepWithFullCleanup, paintTrackStepRange } = await import('./sequencerLogic');
  const state = createInitialSequencerState();

  // Populate step 4 on track4 with every type of lock
  state.steps.track4[4] = true;
  state.pLocks.track4[4] = { cutoff: 420, res: 0.72, decay: 0.9 };
  state.ratchets.track4[4] = 3;
  state.conditions.track4[4] = '1:2';
  state.fmNotes.track4[4] = 67;

  // Toggle OFF -> all lock fields erased immediately
  const turnedOff = toggleStepWithFullCleanup(state, 'track4', 4);
  assert.equal(turnedOff.steps.track4[4], false);
  assert.equal(turnedOff.pLocks.track4[4], null);
  assert.equal(turnedOff.ratchets.track4[4], 1);
  assert.equal(turnedOff.conditions.track4[4], '100%');
  assert.equal(turnedOff.fmNotes.track4[4], DEFAULT_FM_NOTE);

  // Re-engage ON -> stays completely clean with track defaults
  const reEnabled = toggleStepWithFullCleanup(turnedOff, 'track4', 4);
  assert.equal(reEnabled.steps.track4[4], true);
  assert.equal(reEnabled.pLocks.track4[4], null);
  assert.equal(reEnabled.ratchets.track4[4], 1);
  assert.equal(reEnabled.conditions.track4[4], '100%');
  assert.equal(reEnabled.fmNotes.track4[4], DEFAULT_FM_NOTE);

  // Brush paint OFF across range also wipes pLocks cleanly
  state.steps.track1[2] = true;
  state.pLocks.track1[2] = { pitch: 88, noteMidi: 55 };
  state.ratchets.track1[2] = 4;
  state.conditions.track1[2] = '2:2';
  const paintedOff = paintTrackStepRange({
    state,
    partId: 'track1',
    fromIndex: 2,
    toIndex: 2,
    stepLimit: 16,
    brush: { mode: 'step', activeValue: false },
  });
  assert.equal(paintedOff.steps.track1[2], false);
  assert.equal(paintedOff.pLocks.track1[2], null);
  assert.equal(paintedOff.ratchets.track1[2], 1);
  assert.equal(paintedOff.conditions.track1[2], '100%');
});

test('Release Update #4: Universal Keyboard (C0..C9) paints pitch locks on every instrument and 9-mode / 1..4 OCT Arpeggiator plays order & chord polyphony', async () => {
  const {
    MIN_KEYBOARD_MIDI,
    MAX_KEYBOARD_MIDI,
    clampArpOctaves,
    nextArpOctaves,
    selectNextArpNotes,
    mergeArpActiveNotes,
    paintTrackStepRange,
  } = await import('./sequencerLogic');

  assert.equal(MIN_KEYBOARD_MIDI, 12);
  assert.equal(MAX_KEYBOARD_MIDI, 120);
  assert.equal(clampArpOctaves(0), 1);
  assert.equal(clampArpOctaves(4), 4);
  assert.equal(clampArpOctaves(9), 4);
  assert.equal(nextArpOctaves(1), 2);
  assert.equal(nextArpOctaves(2), 3);
  assert.equal(nextArpOctaves(3), 4);
  assert.equal(nextArpOctaves(4), 1);

  // 4-octave sweep expansion
  assert.deepEqual(buildArpNotePool([36], 4), [36, 48, 60, 72]);

  // Insertion-order preservation for 'order' mode
  const orderedHold = mergeArpActiveNotes([67, 60], [64], true, true);
  assert.deepEqual(orderedHold, [64, 67, 60]);
  const orderedPool = buildArpNotePool(orderedHold, 2, true);
  assert.deepEqual(orderedPool, [64, 67, 60, 76, 79, 72]);
  assert.deepEqual(
    [0, 1, 2].map((i) => selectNextArpNotes(orderedPool, i, 'order')[0]),
    [64, 67, 60]
  );

  // All 9 modes deterministic check on [48, 52, 55, 60]
  const pool4 = [48, 52, 55, 60];
  assert.deepEqual([0, 1, 2, 3].map((i) => selectNextArpNotes(pool4, i, 'up')[0]), [48, 52, 55, 60]);
  assert.deepEqual([0, 1, 2, 3].map((i) => selectNextArpNotes(pool4, i, 'down')[0]), [60, 55, 52, 48]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => selectNextArpNotes(pool4, i, 'updown')[0]), [48, 52, 55, 60, 55, 52]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => selectNextArpNotes(pool4, i, 'downup')[0]), [60, 55, 52, 48, 52, 55]);
  assert.deepEqual([0, 1, 2, 3].map((i) => selectNextArpNotes(pool4, i, 'converge')[0]), [48, 60, 52, 55]);
  assert.deepEqual([0, 1, 2, 3].map((i) => selectNextArpNotes(pool4, i, 'diverge')[0]), [55, 52, 60, 48]);
  assert.deepEqual(selectNextArpNotes(pool4, 0, 'chord'), [48, 52, 55, 60]);

  // Painting chromatic pitch onto a non-FM instrument (Bass Drum) writes noteMidi into pLocks
  const init = createInitialSequencerState();
  const paintedDrum = paintTrackStepRange({
    state: init,
    partId: 'track1',
    fromIndex: 0,
    toIndex: 2,
    stepLimit: 16,
    brush: { mode: 'pitch', targetMidi: 55 },
  });
  assert.equal(paintedDrum.steps.track1[0], true);
  assert.equal(paintedDrum.pLocks.track1[0]?.noteMidi, 55);
  assert.equal(paintedDrum.pLocks.track1[2]?.noteMidi, 55);
});
