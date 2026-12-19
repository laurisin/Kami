import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createReliableClockTimer } from './audio/clockWorker';
import { VolcaDrumEngine } from './audio/drumEngine';
import {
  ActiveFmRecNoteGesture,
  ActiveRecGesture,
  applyRatchetBrushToStep,
  ArpMode,
  ArpOctaveRange,
  ArpRate,
  bpmToBarDurationSec,
  buildArpNotePool,
  calculateMultiplierStepHitTimeSec,
  calculatePartStepHitTimeSec,
  clampBpm,
  clampMixerLevel,
  clampMixerPan,
  clampPartStepCount,
  clampQuantizeGridMode,
  clampRatchetCount,
  clampStepMultiplier,
  clampSwing,
  clearPartConditions,
  clearPartFmNotes,
  clearPartInGrid,
  clearPartPLocks,
  clearPartRatchets,
  collectActiveFmRecNote,
  collectActiveGestureLocks,
  commitRecordedFmStepNote,
  computeArpStepDurationSec,
  computeChassisViewportScale,
  computeClockBeatPulseActive,
  computeLookaheadHorizonSec,
  computeProactiveMBeatLookaheadSec,
  computeRecGestureWindowMs,
  computeReverbPreDelaySec,
  computeStoredFmNoteForTargetMidi,
  computeWakeResumeAnchorSec,
  createDefaultFmNoteLanes,
  createDefaultMasterSteps,
  createDefaultStepMultiplierLabels,
  createEmptyConditions,
  createEmptyPLocks,
  createEmptyRatchets,
  createEmptySteps,
  createInitialSequencerState,
  DEFAULT_BPM,
  DEFAULT_FM_NOTE,
  DragPaintBrush,
  FmRandomScale,
  getEffectiveStepCount,
  getFmRandomScaleShortLabel,
  getMultiplierCycleBars,
  getMultiplierCycleEventCount,
  getRandomizeScopeShortLabel,
  getScaleRootLabel,
  isPartAudible,
  isTrackQuantizeEnabled,
  mapTimeToTrackStepIndex,
  mergeArpActiveNotes,
  mergeStepPLock,
  nextArpMode,
  nextArpOctaves,
  nextArpRate,
  nextFmRandomScale,
  nextRandomizeScope,
  nextRatchetCount,
  nextScaleRoot,
  nextTrigCondition,
  normalizeBinaryQuantize,
  normalizeStepMultiplierLabel,
  paintMasterStepRange,
  paintTrackStepRange,
  quantizeTriggerToMBeatGrid,
  RandomizeScope,
  randomizeHumorParams,
  randomizePartTrackData,
  realignCursorAfterHorizon,
  realignMultiplierCursorAfterHorizon,
  registerPatchRecGestures,
  removeParamFromStepPLock,
  resolveEffectiveStepParams,
  resolveEffectiveTrackSwing,
  resolveMasterTargetConfig,
  resolveUnifiedStepTriggersWithMBeat,
  rollOctaveInstabilityShift,
  selectNextArpNotes,
  SequencerState,
  setStepRatchetInGrid,
  shouldPassSquelchGate,
  shouldResetSchedulerForWakeGap,
  shouldSkipLateScheduledStep,
  shouldTriggerCondition,
  snapMidiToScale,
  toggleArpLatchedNote,
  toggleMasterStep,
  toggleStepInGrid,
  toggleStepWithFullCleanup,
  toggleTrackSoloWithAutoClear,
  TrigCondition,
} from './audio/sequencerLogic';
import {
  HUMOR_DEFINITIONS,
  HumorId,
  MasterFxParams,
  PartParams,
  QuantizeGridMode,
  QuantizeTarget,
  STEP_COUNT,
  StepMultiplierLabels,
  StepMultipliers,
  TRACK_ORDER,
  TrackId,
} from './audio/synthConfig';
import {
  buildLoopTakeFileName,
  buildStoreZip,
  clampLoopBars,
  computeLoopProgress,
  computeLoopRecordingWindow,
  createLoopSessionMeta,
  DEFAULT_LOOP_BARS,
  encodeStereoWav,
  LoopRecorderPhase,
  LoopSessionMeta,
} from './audio/loopRecorderLogic';
import { ChangelogRoadmapModal } from './components/ChangelogRoadmapModal';
import { FourChannelMixer } from './components/FourChannelMixer';
import { JamLinkToggle } from './components/JamLinkToggle';
import { LoopRecorderBar, RecordedLoopTake } from './components/LoopRecorderBar';
import { MasterFxPanel } from './components/MasterFxPanel';
import { PartSynthPanel } from './components/PartSynthPanel';
import { OfflineIndicator } from './components/PWAControls';
import { SequencerEditMode, StepSequencerGrid } from './components/StepSequencerGrid';
import { TransportBar } from './components/TransportBar';
import {
  JamLinkController,
  SAME_ROOM_LAUNCH_OFFSET_MS,
  useJamLink,
} from './network/jamLink';
import { APP_VERSION, ClockSchedulerPort } from './platform/ports';
import {
  attemptExitApplication,
  enterFullscreenSafe,
  exitFullscreenSafe,
  getFullscreenElement,
  isFullscreenSupported,
  subscribeFullscreenChange,
} from './utils/fullscreen';
import {
  DirectoryHandleLike,
  isDirectoryPickerSupported,
  pickSessionRootDirectory,
  triggerBlobDownload,
  writeWavToSessionSubfolder,
} from './utils/loopStorage';

const STOPPED_PLAYHEADS: Record<TrackId, number> = {
  track1: -1,
  track2: -1,
  track3: -1,
  track4: -1,
};

export default function App() {
  const [seqState, setSeqState] = useState<SequencerState>(() =>
    createInitialSequencerState()
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [activeRibbonMidi, setActiveRibbonMidi] = useState(48);
  const [editMode, setEditMode] = useState<SequencerEditMode>('step');
  const [rootEditMode, setRootEditMode] = useState(false);
  const [activeRatchet, setActiveRatchet] = useState(2);
  const [activeCondition, setActiveCondition] = useState<TrigCondition>('75%');
  const [fmScale, setFmScale] = useState<FmRandomScale>('chrom');
  const [randomizeScope, setRandomizeScope] = useState<RandomizeScope>('pattern');
  const [pLockTarget, setPLockTarget] = useState<{ partId: TrackId; stepIndex: number } | null>(
    null
  );
  const [autoRecord, setAutoRecord] = useState(false);
  const [recPitchPreview, setRecPitchPreview] = useState<Partial<Record<TrackId, number>>>({});
  const [isFullscreen, setIsFullscreen] = useState(
    () => typeof document !== 'undefined' && Boolean(getFullscreenElement(document))
  );
  const [fullscreenSupported] = useState(() =>
    typeof document !== 'undefined'
      ? isFullscreenSupported(document, document.documentElement)
      : false
  );
  const [exitFallbackNotice, setExitFallbackNotice] = useState(false);
  const [loopBars, setLoopBars] = useState(DEFAULT_LOOP_BARS);
  const [loopWaitNextBar, setLoopWaitNextBar] = useState(true);
  const [loopPhase, setLoopPhase] = useState<LoopRecorderPhase>('idle');
  const [loopProgress, setLoopProgress] = useState({
    currentBar: 0,
    totalBars: DEFAULT_LOOP_BARS,
    progressPercent: 0,
    waitRemainingSec: 0,
  });
  const [loopSessionMeta, setLoopSessionMeta] = useState<LoopSessionMeta>(() =>
    createLoopSessionMeta({ bpm: DEFAULT_BPM })
  );
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);
  const [autoDownloadLoop, setAutoDownloadLoop] = useState(true);
  const [loopTakes, setLoopTakes] = useState<RecordedLoopTake[]>([]);
  const [loopStatusNotice, setLoopStatusNotice] = useState<string | null>(null);
  const [directoryPickerSupported] = useState(() => isDirectoryPickerSupported());
  const [changelogModalOpen, setChangelogModalOpen] = useState(false);
  const [oscActivityUntilMs, setOscActivityUntilMs] = useState(0);
  const [mobilePage, setMobilePage] = useState<'seq' | 'synth' | 'fx'>('seq');
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [viewportScale, setViewportScale] = useState(() =>
    typeof window !== 'undefined'
      ? computeChassisViewportScale(window.innerWidth, window.innerHeight)
      : computeChassisViewportScale(1280, 760)
  );
  const [pendingStepMultipliers, setPendingStepMultipliers] = useState<Partial<StepMultipliers>>(
    {}
  );
  const [pendingStepMultiplierLabels, setPendingStepMultiplierLabels] = useState<
    Partial<StepMultiplierLabels>
  >({});

  // Micro FM Synth Arpeggiator state
  const [arpEnabled, setArpEnabled] = useState(false);
  const [arpHold, setArpHold] = useState(false);
  const [arpMode, setArpMode] = useState<ArpMode>('up');
  const [arpRate, setArpRate] = useState<ArpRate>('1/16');
  const [arpOctaves, setArpOctaves] = useState<ArpOctaveRange>(1);
  const [arpHeldNotes, setArpHeldNotes] = useState<number[]>([]);
  const [arpLatchedNotes, setArpLatchedNotes] = useState<number[]>([]);

  const engineRef = useRef<VolcaDrumEngine | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const lastBeatPulseRef = useRef(false);
  const stateRef = useRef<SequencerState>(seqState);
  stateRef.current = seqState;

  const isPlayingRef = useRef(false);
  const autoRecordRef = useRef(false);
  autoRecordRef.current = autoRecord;
  const seqDeckVisible = isDesktopViewport || mobilePage === 'seq';
  const seqDeckVisibleRef = useRef(seqDeckVisible);
  seqDeckVisibleRef.current = seqDeckVisible;

  const arpConfigRef = useRef<{
    enabled: boolean;
    hold: boolean;
    mode: ArpMode;
    rate: ArpRate;
    octaves: ArpOctaveRange;
  }>({
    enabled: arpEnabled,
    hold: arpHold,
    mode: arpMode,
    rate: arpRate,
    octaves: arpOctaves,
  });
  arpConfigRef.current = {
    enabled: arpEnabled,
    hold: arpHold,
    mode: arpMode,
    rate: arpRate,
    octaves: arpOctaves,
  };
  const arpHeldNotesRef = useRef<number[]>(arpHeldNotes);
  arpHeldNotesRef.current = arpHeldNotes;
  const arpLatchedNotesRef = useRef<number[]>(arpLatchedNotes);
  arpLatchedNotesRef.current = arpLatchedNotes;
  const arpTargetTrackRef = useRef<TrackId>('track4');
  const arpPlayCursorRef = useRef<{
    nextStepIndex: number;
    lastMidi: number | null;
    lastRate: ArpRate;
    lastQuantizedSlotSec: number;
  }>({
    nextStepIndex: 0,
    lastMidi: null,
    lastRate: '1/16',
    lastQuantizedSlotSec: -Infinity,
  });
  const arpIdleTimerRef = useRef<ClockSchedulerPort | null>(null);
  const arpIdleCursorRef = useRef<{
    originSec: number;
    stepIndex: number;
    lastMidi: number | null;
    lastRate: ArpRate;
    lastBpm: number;
    lastQuantizedSec: number;
  }>({
    originSec: 0,
    stepIndex: 0,
    lastMidi: null,
    lastRate: '1/16',
    lastBpm: DEFAULT_BPM,
    lastQuantizedSec: -Infinity,
  });

  const loopBarsRef = useRef(loopBars);
  loopBarsRef.current = loopBars;
  const loopWaitNextBarRef = useRef(loopWaitNextBar);
  loopWaitNextBarRef.current = loopWaitNextBar;
  const loopPhaseRef = useRef<LoopRecorderPhase>('idle');
  loopPhaseRef.current = loopPhase;
  const loopSessionMetaRef = useRef(loopSessionMeta);
  loopSessionMetaRef.current = loopSessionMeta;
  const loopTakesRef = useRef<RecordedLoopTake[]>(loopTakes);
  loopTakesRef.current = loopTakes;
  const autoDownloadLoopRef = useRef(autoDownloadLoop);
  autoDownloadLoopRef.current = autoDownloadLoop;
  const linkedRootDirRef = useRef<DirectoryHandleLike | null>(null);
  const nextLoopJobIdRef = useRef(1);
  const activeLoopJobRef = useRef<{
    jobId: number;
    bars: number;
    bpm: number;
    seqLength: number;
    startTimeSec: number;
    endTimeSec: number;
    barDurationSec: number;
  } | null>(null);
  const rootEditModeRef = useRef(rootEditMode);
  rootEditModeRef.current = rootEditMode;
  const lastLoopUiUpdateMsRef = useRef(0);
  const recActiveGesturesRef = useRef<Map<string, ActiveRecGesture>>(new Map());
  const recFmNoteGesturesRef = useRef<Map<TrackId, ActiveFmRecNoteGesture>>(new Map());
  const recPitchPreviewTimersRef = useRef<
    Partial<Record<TrackId, ReturnType<typeof setTimeout>>>
  >({});
  const barOriginSecRef = useRef(0);
  const lastSchedulerAudioTimeSecRef = useRef<number | null>(null);
  const lastArpAudioTimeSecRef = useRef<number | null>(null);
  const prevBpmRef = useRef(seqState.bpm);
  const prevStepCountsRef = useRef<Record<TrackId, number>>({ ...seqState.stepCounts });
  const prevMasterStepCountRef = useRef<number>(seqState.masterStepCount);
  const prevSeqLengthRef = useRef<number>(seqState.seqLength);
  const activeStepMultipliersRef = useRef<StepMultipliers>({ ...seqState.stepMultipliers });
  const pendingStepMultipliersRef = useRef<Partial<StepMultipliers>>({});
  const pendingStepMultiplierLabelsRef = useRef<Partial<StepMultiplierLabels>>({});
  const partCursorsRef = useRef<Record<TrackId, { cycleStartBar: number; cycleStepIndex: number }>>({
    track1: { cycleStartBar: 0, cycleStepIndex: 0 },
    track2: { cycleStartBar: 0, cycleStepIndex: 0 },
    track3: { cycleStartBar: 0, cycleStepIndex: 0 },
    track4: { cycleStartBar: 0, cycleStepIndex: 0 },
  });
  const masterCursorRef = useRef<{ barIndex: number; stepIndex: number }>({
    barIndex: 0,
    stepIndex: 0,
  });
  const lastRawScheduledSecRef = useRef<Record<'master' | TrackId, number>>({
    master: -Infinity,
    track1: -Infinity,
    track2: -Infinity,
    track3: -Infinity,
    track4: -Infinity,
  });
  const lastQuantizedTriggerSecRef = useRef<Record<TrackId, number>>({
    track1: -Infinity,
    track2: -Infinity,
    track3: -Infinity,
    track4: -Infinity,
  });
  const fullscreenInFlightRef = useRef(false);
  const jamLinkRef = useRef<JamLinkController | null>(null);
  const suppressNextTriggerEmitRef = useRef(false);
  const clockTimerRef = useRef<ClockSchedulerPort | null>(null);
  const visualQueueRef = useRef<
    Array<{ partId: TrackId | 'master'; step: number; time: number; fired?: boolean }>
  >([]);
  const visualReadIdxRef = useRef(0);
  const pLockTargetRef = useRef(pLockTarget);
  pLockTargetRef.current = pLockTarget;
  const rafIdRef = useRef<number | null>(null);
  const stepReadoutRef = useRef<HTMLDivElement | null>(null);
  const activePlayheadStepsRef = useRef<Record<TrackId, number>>({
    ...STOPPED_PLAYHEADS,
  });
  const activeMasterPlayheadRef = useRef<number>(-1);
  const stepButtonRefs = useRef<Record<TrackId, Array<HTMLButtonElement | null>>>({
    track1: Array(STEP_COUNT).fill(null),
    track2: Array(STEP_COUNT).fill(null),
    track3: Array(STEP_COUNT).fill(null),
    track4: Array(STEP_COUNT).fill(null),
  });
  const masterStepButtonRefs = useRef<Array<HTMLButtonElement | null>>(
    Array(STEP_COUNT).fill(null)
  );
  const trackPulseLedRefs = useRef<Record<TrackId, HTMLSpanElement | null>>({
    track1: null,
    track2: null,
    track3: null,
    track4: null,
  });
  const trackPulseTimersRef = useRef<Partial<Record<TrackId, ReturnType<typeof setTimeout>>>>({});
  const sidechainMeterRefs = useRef<Record<TrackId, HTMLDivElement | null>>({
    track1: null,
    track2: null,
    track3: null,
    track4: null,
  });
  const lastSidechainVisualDepthRef = useRef(-1);

  const registerTrackPulseRef = useCallback((partId: TrackId, el: HTMLSpanElement | null) => {
    trackPulseLedRefs.current[partId] = el;
  }, []);

  const registerSidechainMeterRef = useCallback((partId: TrackId, el: HTMLDivElement | null) => {
    sidechainMeterRefs.current[partId] = el;
  }, []);

  const triggerTrackPulse = useCallback((partId: TrackId) => {
    const el = trackPulseLedRefs.current[partId];
    if (!el) return;
    el.setAttribute('data-pulse', 'on');
    const prevTimer = trackPulseTimersRef.current[partId];
    if (prevTimer !== undefined) {
      clearTimeout(prevTimer);
    }
    trackPulseTimersRef.current[partId] = setTimeout(() => {
      trackPulseLedRefs.current[partId]?.removeAttribute('data-pulse');
      delete trackPulseTimersRef.current[partId];
    }, 145);
  }, []);

  const registerStepButtonRef = useCallback(
    (partId: TrackId, stepIndex: number, el: HTMLButtonElement | null) => {
      stepButtonRefs.current[partId][stepIndex] = el;
    },
    []
  );

  const registerMasterStepButtonRef = useCallback(
    (stepIndex: number, el: HTMLButtonElement | null) => {
      masterStepButtonRefs.current[stepIndex] = el;
    },
    []
  );

  const clearRecPitchPreview = useCallback((trackId?: TrackId) => {
    if (trackId) {
      recFmNoteGesturesRef.current.delete(trackId);
      const timer = recPitchPreviewTimersRef.current[trackId];
      if (timer !== undefined) {
        clearTimeout(timer);
        delete recPitchPreviewTimersRef.current[trackId];
      }
      setRecPitchPreview((prev) => {
        if (prev[trackId] === undefined) return prev;
        const next = { ...prev };
        delete next[trackId];
        return next;
      });
      return;
    }
    recFmNoteGesturesRef.current.clear();
    for (const id of TRACK_ORDER) {
      const timer = recPitchPreviewTimersRef.current[id];
      if (timer !== undefined) {
        clearTimeout(timer);
        delete recPitchPreviewTimersRef.current[id];
      }
    }
    setRecPitchPreview((prev) => (Object.keys(prev).length === 0 ? prev : {}));
  }, []);

  const syncBeatPulseDom = useCallback((pulseActive: boolean) => {
    if (lastBeatPulseRef.current !== pulseActive) {
      lastBeatPulseRef.current = pulseActive;
      if (mainRef.current) {
        mainRef.current.setAttribute('data-beat-pulse', pulseActive ? 'true' : 'false');
      }
    }
  }, []);

  const clearVisualPlayheads = useCallback(() => {
    for (const partId of TRACK_ORDER) {
      const prevStep = activePlayheadStepsRef.current[partId];
      if (prevStep >= 0) {
        stepButtonRefs.current[partId][prevStep]?.removeAttribute('data-playhead');
      }
      activePlayheadStepsRef.current[partId] = -1;
      const scBar = sidechainMeterRefs.current[partId];
      if (scBar) {
        scBar.style.transform = 'scaleX(0)';
        scBar.style.opacity = '0';
      }
    }
    lastSidechainVisualDepthRef.current = 0;
    const prevMasterStep = activeMasterPlayheadRef.current;
    if (prevMasterStep >= 0) {
      masterStepButtonRefs.current[prevMasterStep]?.removeAttribute('data-playhead');
    }
    activeMasterPlayheadRef.current = -1;
    if (stepReadoutRef.current) {
      stepReadoutRef.current.textContent = '--';
    }
  }, []);

  const handleLoopCaptureStarted = useCallback((jobId: number) => {
    const activeJob = activeLoopJobRef.current;
    if (!activeJob || activeJob.jobId !== jobId) return;
    loopPhaseRef.current = 'recording';
    setLoopPhase('recording');
    setLoopProgress({
      currentBar: 1,
      totalBars: activeJob.bars,
      progressPercent: 0,
      waitRemainingSec: 0,
    });
  }, []);

  const handleLoopCaptureComplete = useCallback(
    (result: { jobId: number; left: Float32Array; right: Float32Array; sampleRate: number }) => {
      const activeJob = activeLoopJobRef.current;
      if (!activeJob || activeJob.jobId !== result.jobId) return;

      activeLoopJobRef.current = null;
      loopPhaseRef.current = 'idle';
      setLoopPhase('idle');
      setLoopProgress({
        currentBar: 0,
        totalBars: loopBarsRef.current,
        progressPercent: 0,
        waitRemainingSec: 0,
      });

      const wavBytes = encodeStereoWav(result.left, result.right, result.sampleRate);
      const meta = loopSessionMetaRef.current;
      const nextTakeNum = loopTakesRef.current.length + 1;
      const fileName = buildLoopTakeFileName({
        takeNumber: nextTakeNum,
        dateStr: meta.dateStr,
        bpm: meta.fixedBpm,
        bars: activeJob.bars,
        sessionCode: meta.sessionCode,
      });
      const wavCopy = new Uint8Array(wavBytes.byteLength);
      wavCopy.set(wavBytes);
      const wavBlob = new Blob([wavCopy.buffer], { type: 'audio/wav' });
      const wavUrl = URL.createObjectURL(wavBlob);
      const durationSec = result.left.length / Math.max(8000, result.sampleRate);
      const createdAt = new Date();
      const takeId = `${result.jobId}-${createdAt.getTime()}`;

      const newTake: RecordedLoopTake = {
        id: takeId,
        fileName,
        bpm: activeJob.bpm,
        bars: activeJob.bars,
        durationSec,
        wavBytes,
        wavUrl,
        savedToFolder: false,
        createdAt,
      };
      setLoopTakes((prev) => [...prev, newTake]);

      if (linkedRootDirRef.current) {
        void writeWavToSessionSubfolder({
          rootDir: linkedRootDirRef.current,
          folderName: meta.folderName,
          fileName,
          wavBytes,
        }).then((res) => {
          if (res.ok) {
            setLoopTakes((prev) =>
              prev.map((t) => (t.id === takeId ? { ...t, savedToFolder: true } : t))
            );
            setLoopStatusNotice(`SAVED #${String(nextTakeNum).padStart(2, '0')}`);
          } else {
            setLoopStatusNotice('DIR ERR · DL');
            if (autoDownloadLoopRef.current) {
              triggerBlobDownload(wavBlob, fileName);
            }
          }
        });
      } else {
        setLoopStatusNotice(`SAVED #${String(nextTakeNum).padStart(2, '0')}`);
        if (autoDownloadLoopRef.current) {
          triggerBlobDownload(wavBlob, fileName);
        }
      }
    },
    []
  );

  const getEngine = useCallback((): VolcaDrumEngine => {
    if (!engineRef.current) {
      engineRef.current = new VolcaDrumEngine();
    }
    const ctx = engineRef.current.ensureContext();
    if (!analyser) {
      setAnalyser(engineRef.current.getAnalyser());
    }
    engineRef.current.setLoopCaptureCallbacks({
      onLoopCaptureStarted: handleLoopCaptureStarted,
      onLoopCaptureComplete: handleLoopCaptureComplete,
    });
    void engineRef.current.ensureLoopCaptureReady();
    engineRef.current.setBpm(stateRef.current.bpm);
    engineRef.current.setTrackHumors(stateRef.current.trackHumors);
    engineRef.current.setMasterVolume(stateRef.current.masterVolume);
    engineRef.current.setAllChannelVolumes(stateRef.current.mixerLevels);
    engineRef.current.setAllChannelPans?.(stateRef.current.mixerPans);
    engineRef.current.setTrackAudibility(stateRef.current.muted, stateRef.current.soloed);
    const snap = stateRef.current;
    const lineASec = computeReverbPreDelaySec({
      sync: snap.masterFx.reverbPreDelaySync,
      freeMs: snap.masterFx.reverbPreDelayMs,
      track: snap.masterFx.reverbPreDelayTrack,
      stepDiv: snap.masterFx.reverbPreDelayDiv,
      bpm: snap.bpm,
      seqLength: snap.seqLength,
      masterStepCount: snap.masterStepCount,
      stepCounts: snap.stepCounts,
    });
    const lineBSec = computeReverbPreDelaySec({
      sync: snap.masterFx.reverbLineBSync,
      freeMs: snap.masterFx.reverbLineBMs,
      track: snap.masterFx.reverbLineBTrack,
      stepDiv: snap.masterFx.reverbLineBDiv,
      bpm: snap.bpm,
      seqLength: snap.seqLength,
      masterStepCount: snap.masterStepCount,
      stepCounts: snap.stepCounts,
    });
    engineRef.current.setMasterFx(snap.masterFx, lineASec, lineBSec);
    void ctx;
    return engineRef.current;
  }, [analyser, handleLoopCaptureComplete, handleLoopCaptureStarted]);

  const stopSequencer = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    recActiveGesturesRef.current.clear();
    clearRecPitchPreview();
    syncBeatPulseDom(false);
    if (activeLoopJobRef.current !== null || loopPhaseRef.current !== 'idle') {
      activeLoopJobRef.current = null;
      engineRef.current?.cancelLoopCapture();
      loopPhaseRef.current = 'idle';
      setLoopPhase('idle');
      setLoopProgress({
        currentBar: 0,
        totalBars: loopBarsRef.current,
        progressPercent: 0,
        waitRemainingSec: 0,
      });
    }
    clearVisualPlayheads();
    clockTimerRef.current?.stop();
    arpIdleTimerRef.current?.stop();
    engineRef.current?.stopAllVoices();
    lastSchedulerAudioTimeSecRef.current = null;
    lastArpAudioTimeSecRef.current = null;
    lastRawScheduledSecRef.current = {
      master: -Infinity,
      track1: -Infinity,
      track2: -Infinity,
      track3: -Infinity,
      track4: -Infinity,
    };
    lastQuantizedTriggerSecRef.current = {
      track1: -Infinity,
      track2: -Infinity,
      track3: -Infinity,
      track4: -Infinity,
    };
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    visualQueueRef.current = [];
    visualReadIdxRef.current = 0;

    const pendingEntries = Object.entries(pendingStepMultipliersRef.current) as Array<
      [TrackId, number]
    >;
    if (pendingEntries.length > 0) {
      const pendingLabelsSnapshot = { ...pendingStepMultiplierLabelsRef.current };
      pendingStepMultipliersRef.current = {};
      pendingStepMultiplierLabelsRef.current = {};
      setPendingStepMultipliers({});
      setPendingStepMultiplierLabels({});
      setSeqState((prev) => {
        const nextMults = { ...prev.stepMultipliers };
        const nextLabels = {
          ...(prev.stepMultiplierLabels ?? createDefaultStepMultiplierLabels()),
        };
        for (const [tid, val] of pendingEntries) {
          activeStepMultipliersRef.current[tid] = val;
          nextMults[tid] = val;
          nextLabels[tid] = pendingLabelsSnapshot[tid] ?? null;
        }
        return { ...prev, stepMultipliers: nextMults, stepMultiplierLabels: nextLabels };
      });
    }
  }, [clearRecPitchPreview, clearVisualPlayheads, syncBeatPulseDom]);

  const startSequencer = useCallback(
    (syncEpoch?: { barOriginSec: number; startBarIndex?: number }): number => {
      const engine = getEngine();
      const now = engine.getCurrentTime();

      arpIdleTimerRef.current?.stop();
      isPlayingRef.current = true;
      setIsPlaying(true);
      clearVisualPlayheads();
      const sameRoomLeaderLaunch =
        !syncEpoch &&
        jamLinkRef.current?.status === 'linked' &&
        jamLinkRef.current?.activeSlot === 'p1' &&
        jamLinkRef.current?.syncMode === 'same_room';
      barOriginSecRef.current = syncEpoch
        ? syncEpoch.barOriginSec
        : now + (sameRoomLeaderLaunch ? SAME_ROOM_LAUNCH_OFFSET_MS / 1000 : 0.04);
      const initBar = syncEpoch ? Math.max(0, Math.floor(syncEpoch.startBarIndex ?? 0)) : 0;
      prevBpmRef.current = stateRef.current.bpm;
      prevSeqLengthRef.current = stateRef.current.seqLength;
      prevStepCountsRef.current = { ...stateRef.current.stepCounts };
      prevMasterStepCountRef.current = stateRef.current.masterStepCount;
      activeStepMultipliersRef.current = { ...stateRef.current.stepMultipliers };
      pendingStepMultipliersRef.current = {};
      pendingStepMultiplierLabelsRef.current = {};
      setPendingStepMultipliers({});
      setPendingStepMultiplierLabels({});
      partCursorsRef.current = {
        track1: { cycleStartBar: initBar, cycleStepIndex: 0 },
        track2: { cycleStartBar: initBar, cycleStepIndex: 0 },
        track3: { cycleStartBar: initBar, cycleStepIndex: 0 },
        track4: { cycleStartBar: initBar, cycleStepIndex: 0 },
      };
      masterCursorRef.current = { barIndex: initBar, stepIndex: 0 };
    arpPlayCursorRef.current = {
      nextStepIndex: 0,
      lastMidi: null,
      lastRate: arpConfigRef.current.rate,
      lastQuantizedSlotSec: -Infinity,
    };
    lastRawScheduledSecRef.current = {
      master: -Infinity,
      track1: -Infinity,
      track2: -Infinity,
      track3: -Infinity,
      track4: -Infinity,
    };
    lastQuantizedTriggerSecRef.current = {
      track1: -Infinity,
      track2: -Infinity,
      track3: -Infinity,
      track4: -Infinity,
    };
    lastSchedulerAudioTimeSecRef.current = now;
    visualQueueRef.current = [];
    visualReadIdxRef.current = 0;

    if (!clockTimerRef.current) {
      clockTimerRef.current = createReliableClockTimer();
    }

    const lookaheadSec = 0.12;
    const schedulerTick = () => {
      if (!isPlayingRef.current || !engineRef.current) return;
      // Never advance or burst-schedule into a suspended AudioContext (e.g. mobile screen lock)
      const ctxState = engineRef.current.getContextState?.();
      if (ctxState && ctxState !== 'running') {
        return;
      }
      const currentTime = engineRef.current.getCurrentTime();
      const nowMs = performance.now();
      const snap = stateRef.current;

      const seqLen = clampPartStepCount(snap.seqLength);

      // Wake / Screen-Lock Backlog Guard: if AudioContext jumped forward by > 150ms or > 1 beat,
      // discard ALL missed cycles in O(1), cancel stale scheduled voices, and snap cursors cleanly
      // to live clock + 25ms — NEVER iterate while-loops through a sleep backlog!
      const prevTickAudioSec = lastSchedulerAudioTimeSecRef.current;
      if (
        prevTickAudioSec !== null &&
        shouldResetSchedulerForWakeGap(currentTime - prevTickAudioSec, snap.bpm)
      ) {
        const resumeAnchorSec = computeWakeResumeAnchorSec(currentTime);
        const wakeBarDurSec = bpmToBarDurationSec(snap.bpm, seqLen);
        const wakeMasterLen = getEffectiveStepCount(snap.masterStepCount, seqLen);
        engineRef.current.stopAllVoices();
        masterCursorRef.current = realignCursorAfterHorizon(
          resumeAnchorSec,
          -Infinity,
          barOriginSecRef.current,
          wakeBarDurSec,
          wakeMasterLen,
          snap.swing,
          seqLen
        );
        lastRawScheduledSecRef.current.master = -Infinity;
        for (let i = 0; i < TRACK_ORDER.length; i++) {
          const tid = TRACK_ORDER[i];
          const pSteps = getEffectiveStepCount(snap.stepCounts[tid], seqLen);
          const aMult = activeStepMultipliersRef.current[tid] ?? 1;
          const tSwing = resolveEffectiveTrackSwing(snap.swing, snap.trackSwings[tid] ?? 0);
          const cur = partCursorsRef.current[tid];
          const aligned = realignMultiplierCursorAfterHorizon(
            resumeAnchorSec,
            -Infinity,
            barOriginSecRef.current,
            wakeBarDurSec,
            cur.cycleStartBar,
            aMult,
            pSteps,
            seqLen,
            tSwing
          );
          partCursorsRef.current[tid] = {
            cycleStartBar: aligned.cycleStartBar,
            cycleStepIndex: aligned.cycleStepIndex,
          };
          lastRawScheduledSecRef.current[tid] = -Infinity;
          lastQuantizedTriggerSecRef.current[tid] = -Infinity;
        }
        const wakeArpDur = computeArpStepDurationSec(snap.bpm, arpConfigRef.current.rate);
        arpPlayCursorRef.current.nextStepIndex = Math.max(
          0,
          Math.ceil((resumeAnchorSec - barOriginSecRef.current) / Math.max(0.01, wakeArpDur))
        );
        arpPlayCursorRef.current.lastQuantizedSlotSec = -Infinity;
        visualQueueRef.current.length = 0;
        visualReadIdxRef.current = 0;
        lastSchedulerAudioTimeSecRef.current = currentTime;
        return;
      }
      lastSchedulerAudioTimeSecRef.current = currentTime;

      // Adapt seamlessly when BPM or global seqLength changes mid-playback while staying bar-phase locked
      if (snap.bpm !== prevBpmRef.current || seqLen !== prevSeqLengthRef.current) {
        const oldBarDur = bpmToBarDurationSec(prevBpmRef.current, prevSeqLengthRef.current);
        const newBarDur = bpmToBarDurationSec(snap.bpm, seqLen);
        const barPhase = Math.max(0, (currentTime - barOriginSecRef.current) / oldBarDur);
        barOriginSecRef.current = currentTime - barPhase * newBarDur;
        prevBpmRef.current = snap.bpm;
        prevSeqLengthRef.current = seqLen;

        if (loopPhaseRef.current === 'armed' && activeLoopJobRef.current) {
          const job = activeLoopJobRef.current;
          const sr = engineRef.current.getSampleRate();
          const retarget = computeLoopRecordingWindow({
            isPlaying: true,
            currentTimeSec: currentTime,
            barOriginSec: barOriginSecRef.current,
            bpm: snap.bpm,
            seqLength: seqLen,
            bars: job.bars,
            sampleRate: sr,
            minLeadSec: 0.035,
          });
          job.bpm = snap.bpm;
          job.seqLength = seqLen;
          job.startTimeSec = retarget.startTimeSec;
          job.endTimeSec = retarget.endTimeSec;
          job.barDurationSec = retarget.barDurationSec;
          engineRef.current.retargetLoopCapture(
            job.jobId,
            retarget.startFrame,
            retarget.endFrame
          );
        }
      }

      const barDurSec = bpmToBarDurationSec(snap.bpm, seqLen);
      let minSwing = snap.swing;
      for (let i = 0; i < TRACK_ORDER.length; i++) {
        const effSwing = resolveEffectiveTrackSwing(
          snap.swing,
          snap.trackSwings[TRACK_ORDER[i]] ?? 0
        );
        if (effSwing < minSwing) minSwing = effSwing;
      }
      const horizonSec = computeLookaheadHorizonSec(
        currentTime,
        lookaheadSec,
        snap.bpm,
        minSwing
      );
      const masterTargetCfg = resolveMasterTargetConfig(snap);

      const vQueue = visualQueueRef.current;
      let lastQueuedTime =
        vQueue.length > visualReadIdxRef.current ? vQueue[vQueue.length - 1].time : -1;
      let needsSort = false;
      let pendingRecLocks: Array<{
        trackId: TrackId;
        stepIdx: number;
        locks: Partial<PartParams>;
      }> | null = null;
      let pendingRecFmNotes: Array<{
        trackId: TrackId;
        stepIdx: number;
        dialedMidi: number;
        baseRootPitch: number;
        activateStep?: boolean;
      }> | null = null;
      let promotedMultipliers: Array<{ trackId: TrackId; value: number; label: string | null }> | null =
        null;

      // Schedule 5th Master Beat Track visual playhead cursor
      const masterLen = getEffectiveStepCount(snap.masterStepCount, seqLen);
      if (masterLen !== prevMasterStepCountRef.current) {
        masterCursorRef.current = realignCursorAfterHorizon(
          currentTime,
          lastRawScheduledSecRef.current.master,
          barOriginSecRef.current,
          barDurSec,
          masterLen,
          snap.swing,
          seqLen
        );
        prevMasterStepCountRef.current = masterLen;
      }
      {
        const mCursor = masterCursorRef.current;
        const masterStepDurSec = barDurSec / Math.max(1, masterLen);
        const isDocHidden = typeof document !== 'undefined' && document.hidden;
        let mSafety = 0;
        while (mSafety < 64) {
          const rawMasterSec = calculatePartStepHitTimeSec(
            barOriginSecRef.current,
            mCursor.barIndex,
            mCursor.stepIndex,
            masterLen,
            snap.bpm,
            snap.swing,
            seqLen
          );
          if (shouldSkipLateScheduledStep(rawMasterSec, currentTime, masterStepDurSec)) {
            const aligned = realignCursorAfterHorizon(
              currentTime,
              -Infinity,
              barOriginSecRef.current,
              barDurSec,
              masterLen,
              snap.swing,
              seqLen
            );
            mCursor.barIndex = aligned.barIndex;
            mCursor.stepIndex = aligned.stepIndex;
            mSafety += 1;
            continue;
          }
          if (rawMasterSec > horizonSec) break;

          const hitTimeSec = rawMasterSec > currentTime + 0.002 ? rawMasterSec : currentTime + 0.002;
          if (!isDocHidden && vQueue.length < 96) {
            if (hitTimeSec < lastQueuedTime) needsSort = true;
            else lastQueuedTime = hitTimeSec;
            vQueue.push({ partId: 'master', step: mCursor.stepIndex, time: hitTimeSec });
          }
          lastRawScheduledSecRef.current.master = rawMasterSec;

          mCursor.stepIndex += 1;
          if (mCursor.stepIndex >= masterLen) {
            mCursor.stepIndex = 0;
            mCursor.barIndex += 1;
          }
          mSafety += 1;
        }
      }

      // Resolve Universal Arpeggiator pool & target track (works across ALL 4 instruments!)
      const arpCfg = arpConfigRef.current;
      const arpTargetTrack: TrackId = arpTargetTrackRef.current ?? snap.selectedPart;
      const arpPreserveOrder = arpCfg.mode === 'order';
      const arpMergedNotes = arpCfg.enabled
        ? mergeArpActiveNotes(
            arpHeldNotesRef.current,
            arpLatchedNotesRef.current,
            arpCfg.hold,
            arpPreserveOrder
          )
        : [];
      const arpPool = arpCfg.enabled
        ? buildArpNotePool(arpMergedNotes, arpCfg.octaves, arpPreserveOrder)
        : [];
      const arpActiveOnTrack = arpCfg.enabled && arpPool.length > 0;

      for (let tIdx = 0; tIdx < TRACK_ORDER.length; tIdx++) {
        const trackId = TRACK_ORDER[tIdx];
        const humorId = snap.trackHumors[trackId];
        const partStepCount = getEffectiveStepCount(snap.stepCounts[trackId], seqLen);
        const trackSwing = resolveEffectiveTrackSwing(
          snap.swing,
          snap.trackSwings[trackId] ?? 0
        );

        let activeMult = activeStepMultipliersRef.current[trackId] ?? 1;

        if (partStepCount !== prevStepCountsRef.current[trackId]) {
          const cur = partCursorsRef.current[trackId];
          const aligned = realignMultiplierCursorAfterHorizon(
            currentTime,
            lastRawScheduledSecRef.current[trackId],
            barOriginSecRef.current,
            barDurSec,
            cur.cycleStartBar,
            activeMult,
            partStepCount,
            seqLen
          );
          if (aligned.wrappedCycle && pendingStepMultipliersRef.current[trackId] !== undefined) {
            const promoted = pendingStepMultipliersRef.current[trackId]!;
            const promotedLabel = pendingStepMultiplierLabelsRef.current[trackId] ?? null;
            activeStepMultipliersRef.current[trackId] = promoted;
            activeMult = promoted;
            delete pendingStepMultipliersRef.current[trackId];
            delete pendingStepMultiplierLabelsRef.current[trackId];
            if (!promotedMultipliers) promotedMultipliers = [];
            promotedMultipliers.push({ trackId, value: promoted, label: promotedLabel });
            const realigned = realignMultiplierCursorAfterHorizon(
              currentTime,
              lastRawScheduledSecRef.current[trackId],
              barOriginSecRef.current,
              barDurSec,
              aligned.cycleStartBar,
              activeMult,
              partStepCount,
              seqLen
            );
            partCursorsRef.current[trackId] = {
              cycleStartBar: realigned.cycleStartBar,
              cycleStepIndex: realigned.cycleStepIndex,
            };
          } else {
            partCursorsRef.current[trackId] = {
              cycleStartBar: aligned.cycleStartBar,
              cycleStepIndex: aligned.cycleStepIndex,
            };
          }
          lastQuantizedTriggerSecRef.current[trackId] = -Infinity;
          prevStepCountsRef.current[trackId] = partStepCount;
        }

        const cursor = partCursorsRef.current[trackId];
        const rowSteps = snap.steps[trackId];
        const rowRatchets = snap.ratchets[trackId];
        const rowConditions = snap.conditions[trackId];
        const rowPLocks = snap.pLocks[trackId];
        const baseHumorParams = snap.params[trackId][humorId];
        const quantizeEnabled = isTrackQuantizeEnabled(snap.quantize[trackId] ?? 0);
        const audible = isPartAudible(trackId, snap.muted, snap.soloed);
        const suppressPatternForLiveArp = arpActiveOnTrack && trackId === arpTargetTrack;
        // Proactive M-Beat Lookahead: widen horizon by half an M-Beat pulse slot when quantized
        // so odd/fractional multipliers (e.g. 2.7x) are evaluated BEFORE the nearest earlier grid slot passes
        const trackHorizonSec = quantizeEnabled
          ? computeLookaheadHorizonSec(
              currentTime,
              computeProactiveMBeatLookaheadSec(
                lookaheadSec,
                snap.bpm,
                masterTargetCfg.stepCount,
                snap.quantizeGrid,
                seqLen
              ),
              snap.bpm,
              minSwing
            )
          : horizonSec;
        let safety = 0;

        while (safety < 96) {
          let curMult = activeStepMultipliersRef.current[trackId] ?? 1;
          let cycleBars = getMultiplierCycleBars(curMult);
          const rawHitSec = calculateMultiplierStepHitTimeSec(
            barOriginSecRef.current,
            cursor.cycleStartBar,
            cursor.cycleStepIndex,
            partStepCount,
            curMult,
            snap.bpm,
            trackSwing,
            seqLen
          );

          // Clock-First Sync ("Frame-Skipping"): if lag, sleep, or mode-switch left steps
          // behind real-time AudioContext clock, skip missed steps/cycles cleanly — NEVER burst-play
          const trackStepDurSec = (barDurSec * curMult) / Math.max(1, partStepCount);
          if (shouldSkipLateScheduledStep(rawHitSec, currentTime, trackStepDurSec)) {
            const aligned = realignMultiplierCursorAfterHorizon(
              currentTime,
              -Infinity,
              barOriginSecRef.current,
              barDurSec,
              cursor.cycleStartBar,
              curMult,
              partStepCount,
              seqLen,
              trackSwing
            );
            if (aligned.wrappedCycle && pendingStepMultipliersRef.current[trackId] !== undefined) {
              const promoted = pendingStepMultipliersRef.current[trackId]!;
              const promotedLabel = pendingStepMultiplierLabelsRef.current[trackId] ?? null;
              activeStepMultipliersRef.current[trackId] = promoted;
              delete pendingStepMultipliersRef.current[trackId];
              delete pendingStepMultiplierLabelsRef.current[trackId];
              if (!promotedMultipliers) promotedMultipliers = [];
              promotedMultipliers.push({ trackId, value: promoted, label: promotedLabel });
              const realigned = realignMultiplierCursorAfterHorizon(
                currentTime,
                -Infinity,
                barOriginSecRef.current,
                barDurSec,
                aligned.cycleStartBar,
                promoted,
                partStepCount,
                seqLen,
                trackSwing
              );
              cursor.cycleStartBar = realigned.cycleStartBar;
              cursor.cycleStepIndex = realigned.cycleStepIndex;
            } else {
              cursor.cycleStartBar = aligned.cycleStartBar;
              cursor.cycleStepIndex = aligned.cycleStepIndex;
            }
            lastQuantizedTriggerSecRef.current[trackId] = -Infinity;
            safety += 1;
            continue;
          }

          if (rawHitSec > trackHorizonSec) {
            break;
          }

          // Promote a queued multiplier right as step 0 of the upcoming cycle enters lookahead
          if (
            cursor.cycleStepIndex === 0 &&
            pendingStepMultipliersRef.current[trackId] !== undefined
          ) {
            const nextMult = pendingStepMultipliersRef.current[trackId]!;
            const nextLabel = pendingStepMultiplierLabelsRef.current[trackId] ?? null;
            activeStepMultipliersRef.current[trackId] = nextMult;
            curMult = nextMult;
            cycleBars = getMultiplierCycleBars(nextMult);
            delete pendingStepMultipliersRef.current[trackId];
            delete pendingStepMultiplierLabelsRef.current[trackId];
            if (!promotedMultipliers) promotedMultipliers = [];
            promotedMultipliers.push({ trackId, value: nextMult, label: nextLabel });
          }

          const hitTimeSec = rawHitSec > currentTime + 0.002 ? rawHitSec : currentTime + 0.002;
          const eventCount = getMultiplierCycleEventCount(partStepCount, curMult, seqLen);
          const stepIdx = cursor.cycleStepIndex % partStepCount;
          const cycleCountIndex =
            cycleBars === 1 ? cursor.cycleStartBar : Math.floor(cursor.cycleStartBar / cycleBars);
          let stepFired = false;
          let visualHitSec = hitTimeSec;

          if (
            !suppressPatternForLiveArp &&
            rowSteps[stepIdx] &&
            audible &&
            shouldTriggerCondition(rowConditions[stepIdx] ?? '100%', cycleCountIndex)
          ) {
            const cycleEndSec =
              barOriginSecRef.current + (cursor.cycleStartBar + cycleBars) * barDurSec;
            const nextCycleRawSec = calculateMultiplierStepHitTimeSec(
              barOriginSecRef.current,
              cursor.cycleStartBar,
              cursor.cycleStepIndex + 1,
              partStepCount,
              curMult,
              snap.bpm,
              trackSwing,
              seqLen
            );
            const nextRawHitSec =
              cursor.cycleStepIndex + 1 < eventCount
                ? Math.min(nextCycleRawSec, cycleEndSec)
                : cycleEndSec;

            // Unified M-Beat Pulse Quantization & Ratchet Pipeline:
            // Expand primary + ratchet raw timestamps first, then snap EVERY individual trigger
            // identically onto the nearest valid playable M-Beat pulse slot (1/2x..4x of 1/M).
            const ratchetCount = clampRatchetCount(rowRatchets[stepIdx] ?? 1);
            const unified = resolveUnifiedStepTriggersWithMBeat({
              rawHitSec,
              nextRawHitSec,
              ratchetCount,
              quantizeEnabled,
              quantizeGrid: snap.quantizeGrid,
              barOriginSec: barOriginSecRef.current,
              targetStepCount: masterTargetCfg.stepCount,
              targetActiveMask: masterTargetCfg.activeMask,
              targetSwing: masterTargetCfg.targetSwing,
              bpm: snap.bpm,
              seqLength: seqLen,
              minPlayableSec: currentTime + 0.002,
              lastScheduledSlotSec: lastQuantizedTriggerSecRef.current[trackId],
            });

            if (unified.triggerTimesSec.length > 0) {
              lastQuantizedTriggerSecRef.current[trackId] = unified.lastScheduledSlotSec;
              const capturedRec =
                autoRecordRef.current && recActiveGesturesRef.current.size > 0
                  ? collectActiveGestureLocks(recActiveGesturesRef.current, trackId, humorId, nowMs)
                  : null;
              const capturedFmRecMidi =
                humorId === 'fmsynth' &&
                autoRecordRef.current &&
                recFmNoteGesturesRef.current.size > 0
                  ? collectActiveFmRecNote(recFmNoteGesturesRef.current, trackId, nowMs)
                  : null;
              const baseEffective = resolveEffectiveStepParams(
                baseHumorParams,
                rowPLocks[stepIdx]
              );
              const effectiveParams = capturedRec
                ? ({ ...baseEffective, ...capturedRec } as PartParams)
                : baseEffective;
              if (humorId === 'fmsynth' && baseHumorParams.pitch !== undefined) {
                // Ensure FM Synth transpose root always reads the track's true transpose root
                effectiveParams.pitch = baseHumorParams.pitch;
              }
              if (capturedRec) {
                if (!pendingRecLocks) pendingRecLocks = [];
                pendingRecLocks.push({ trackId, stepIdx, locks: capturedRec });
              }
              let fmNote = humorId === 'fmsynth' ? snap.fmNotes[trackId][stepIdx] : undefined;
              if (humorId === 'fmsynth' && capturedFmRecMidi !== null) {
                const baseRootPitch = Number(baseHumorParams.pitch ?? DEFAULT_FM_NOTE);
                fmNote = computeStoredFmNoteForTargetMidi(capturedFmRecMidi, baseRootPitch);
                if (!pendingRecFmNotes) pendingRecFmNotes = [];
                pendingRecFmNotes.push({
                  trackId,
                  stepIdx,
                  dialedMidi: capturedFmRecMidi,
                  baseRootPitch,
                });
              }

              // Per-trigger Squelch probability gate + OCT INSTAB roll evaluated identically
              // across every unified trigger (primary + ratchet sub-hits).
              const squelchPercent = Number(effectiveParams.squelch ?? 0);
              const octInstabPercent = Number(effectiveParams.octInstability ?? 0);
              let anyHitFired = false;
              for (let r = 0; r < unified.triggerTimesSec.length; r++) {
                if (!shouldPassSquelchGate(squelchPercent)) continue;
                const instabShift = rollOctaveInstabilityShift(octInstabPercent);
                engineRef.current.triggerPart(
                  trackId,
                  humorId,
                  effectiveParams,
                  unified.triggerTimesSec[r],
                  fmNote,
                  instabShift
                );
                anyHitFired = true;
              }
              stepFired = anyHitFired;
              if (quantizeEnabled && stepFired) {
                visualHitSec = unified.triggerTimesSec[0];
              }
            }
          }

          if (typeof document === 'undefined' || (!document.hidden && vQueue.length < 96)) {
            if (visualHitSec < lastQueuedTime) {
              needsSort = true;
            } else {
              lastQueuedTime = visualHitSec;
            }
            vQueue.push({ partId: trackId, step: stepIdx, time: visualHitSec, fired: stepFired });
          }
          lastRawScheduledSecRef.current[trackId] = rawHitSec;

          // Wrap directly back to Step 1 after bar offset M, then phase-lock on bar ceil(M)
          cursor.cycleStepIndex += 1;
          if (cursor.cycleStepIndex >= eventCount) {
            cursor.cycleStepIndex = 0;
            cursor.cycleStartBar += cycleBars;
            if (pendingStepMultipliersRef.current[trackId] !== undefined) {
              const nextMult = pendingStepMultipliersRef.current[trackId]!;
              const nextLabel = pendingStepMultiplierLabelsRef.current[trackId] ?? null;
              activeStepMultipliersRef.current[trackId] = nextMult;
              delete pendingStepMultipliersRef.current[trackId];
              delete pendingStepMultiplierLabelsRef.current[trackId];
              if (!promotedMultipliers) promotedMultipliers = [];
              promotedMultipliers.push({ trackId, value: nextMult, label: nextLabel });
            }
          }
          safety += 1;
        }
      }

      // Schedule clock-synced Universal Arpeggiator notes (9 modes, 1–4 OCT, M-Beat quantized, ALL voices)
      if (arpActiveOnTrack) {
        const arpCursor = arpPlayCursorRef.current;
        const arpStepDurSec = computeArpStepDurationSec(snap.bpm, arpCfg.rate);
        if (arpCursor.lastRate !== arpCfg.rate) {
          arpCursor.nextStepIndex = Math.max(
            0,
            Math.ceil((currentTime - barOriginSecRef.current) / Math.max(0.01, arpStepDurSec))
          );
          arpCursor.lastRate = arpCfg.rate;
          arpCursor.lastQuantizedSlotSec = -Infinity;
        }

        const arpHumorId = snap.trackHumors[arpTargetTrack];
        const arpStepCount = getEffectiveStepCount(snap.stepCounts[arpTargetTrack], seqLen);
        const arpMult = activeStepMultipliersRef.current[arpTargetTrack] ?? 1;
        const arpQuantizeOn = isTrackQuantizeEnabled(snap.quantize[arpTargetTrack] ?? 0);
        const arpAudible = isPartAudible(arpTargetTrack, snap.muted, snap.soloed);
        const arpBaseParams = snap.params[arpTargetTrack][arpHumorId];
        const baseRootPitch = Number(snap.params[arpTargetTrack].fmsynth.pitch ?? DEFAULT_FM_NOTE);
        const arpHorizonSec = arpQuantizeOn
          ? computeLookaheadHorizonSec(
              currentTime,
              computeProactiveMBeatLookaheadSec(
                lookaheadSec,
                snap.bpm,
                masterTargetCfg.stepCount,
                snap.quantizeGrid,
                seqLen
              ),
              snap.bpm,
              minSwing
            )
          : horizonSec;
        let arpSafety = 0;

        while (arpSafety < 64) {
          const rawArpSec = barOriginSecRef.current + arpCursor.nextStepIndex * arpStepDurSec;
          if (shouldSkipLateScheduledStep(rawArpSec, currentTime, arpStepDurSec)) {
            arpCursor.nextStepIndex = Math.max(
              0,
              Math.ceil((currentTime - barOriginSecRef.current) / Math.max(0.01, arpStepDurSec))
            );
            arpCursor.lastQuantizedSlotSec = -Infinity;
            arpSafety += 1;
            continue;
          }
          if (rawArpSec > arpHorizonSec) break;

          const quantized = quantizeTriggerToMBeatGrid({
            candidateHitSec: rawArpSec,
            quantizeEnabled: arpQuantizeOn,
            quantizeGrid: snap.quantizeGrid,
            barOriginSec: barOriginSecRef.current,
            targetStepCount: masterTargetCfg.stepCount,
            targetActiveMask: masterTargetCfg.activeMask,
            targetSwing: masterTargetCfg.targetSwing,
            bpm: snap.bpm,
            seqLength: seqLen,
            minPlayableSec: currentTime + 0.002,
            lastScheduledSlotSec: arpCursor.lastQuantizedSlotSec,
          });
          const collides = arpQuantizeOn && quantized.collidesWithPreviousSlot;

          if (!collides) {
            if (arpQuantizeOn) {
              arpCursor.lastQuantizedSlotSec = quantized.scheduledRawSec;
            }
            const pickedNotes = selectNextArpNotes(
              arpPool,
              arpCursor.nextStepIndex,
              arpCfg.mode,
              arpCursor.lastMidi
            );
            if (pickedNotes.length > 0) {
              arpCursor.lastMidi = pickedNotes[pickedNotes.length - 1];
              const isChord = pickedNotes.length > 1;
              if (arpAudible && shouldPassSquelchGate(Number(arpBaseParams.squelch ?? 0))) {
                const instabShift = rollOctaveInstabilityShift(
                  Number(arpBaseParams.octInstability ?? 0)
                );
                for (let nIdx = 0; nIdx < pickedNotes.length; nIdx++) {
                  const pickedMidi = pickedNotes[nIdx];
                  const midiArg =
                    arpHumorId === 'fmsynth'
                      ? computeStoredFmNoteForTargetMidi(pickedMidi, baseRootPitch)
                      : pickedMidi;
                  engineRef.current.triggerPart(
                    arpTargetTrack,
                    arpHumorId,
                    arpBaseParams,
                    quantized.anchorSec,
                    midiArg,
                    instabShift,
                    isChord
                  );
                }
                const isDocHiddenArp = typeof document !== 'undefined' && document.hidden;
                if (!isDocHiddenArp && vQueue.length < 96) {
                  if (quantized.anchorSec < lastQueuedTime) needsSort = true;
                  else lastQueuedTime = quantized.anchorSec;
                  vQueue.push({
                    partId: arpTargetTrack,
                    step: -2,
                    time: quantized.anchorSec,
                    fired: true,
                  });
                }
              }
              if (autoRecordRef.current) {
                const targetStep = mapTimeToTrackStepIndex(
                  quantized.anchorSec,
                  barOriginSecRef.current,
                  arpStepCount,
                  arpMult,
                  snap.bpm,
                  seqLen
                );
                if (!pendingRecFmNotes) pendingRecFmNotes = [];
                pendingRecFmNotes.push({
                  trackId: arpTargetTrack,
                  stepIdx: targetStep,
                  dialedMidi: pickedNotes[0],
                  baseRootPitch,
                  activateStep: true,
                });
              }
            }
          }

          arpCursor.nextStepIndex += 1;
          arpSafety += 1;
        }
      } else {
        arpPlayCursorRef.current.lastMidi = null;
        arpPlayCursorRef.current.lastQuantizedSlotSec = -Infinity;
      }

      if (needsSort && vQueue.length - visualReadIdxRef.current > 1) {
        if (visualReadIdxRef.current > 0) {
          vQueue.splice(0, visualReadIdxRef.current);
          visualReadIdxRef.current = 0;
        }
        vQueue.sort((a, b) => a.time - b.time);
      }

      if (
        (pendingRecLocks && pendingRecLocks.length > 0) ||
        (pendingRecFmNotes && pendingRecFmNotes.length > 0)
      ) {
        const capturedLockBatch = pendingRecLocks;
        const capturedFmBatch = pendingRecFmNotes;
        setSeqState((prev) => {
          let nextSteps = prev.steps;
          let nextPLocks = prev.pLocks;
          let nextFmNotes = prev.fmNotes;
          if (capturedLockBatch) {
            for (let i = 0; i < capturedLockBatch.length; i++) {
              const item = capturedLockBatch[i];
              nextPLocks = mergeStepPLock(nextPLocks, item.trackId, item.stepIdx, item.locks);
            }
          }
          if (capturedFmBatch) {
            for (let i = 0; i < capturedFmBatch.length; i++) {
              const item = capturedFmBatch[i];
              if (prev.trackHumors[item.trackId] === 'fmsynth') {
                const currentBaseRoot = Number(
                  prev.params[item.trackId].fmsynth.pitch ?? item.baseRootPitch
                );
                const committed = commitRecordedFmStepNote({
                  steps: nextSteps,
                  fmNotes: nextFmNotes,
                  pLocks: nextPLocks,
                  trackId: item.trackId,
                  stepIndex: item.stepIdx,
                  dialedMidi: item.dialedMidi,
                  baseRootPitch: currentBaseRoot,
                  activateStep: item.activateStep,
                });
                nextSteps = committed.steps;
                nextFmNotes = committed.fmNotes;
                nextPLocks = committed.pLocks;
              } else {
                const noteRow = [...nextFmNotes[item.trackId]];
                noteRow[item.stepIdx] = item.dialedMidi;
                nextFmNotes = { ...nextFmNotes, [item.trackId]: noteRow };
                nextPLocks = mergeStepPLock(nextPLocks, item.trackId, item.stepIdx, {
                  noteMidi: item.dialedMidi,
                });
                if (item.activateStep && !nextSteps[item.trackId][item.stepIdx]) {
                  nextSteps = toggleStepInGrid(nextSteps, item.trackId, item.stepIdx);
                }
              }
            }
          }
          return {
            ...prev,
            steps: nextSteps,
            pLocks: nextPLocks,
            fmNotes: nextFmNotes,
          };
        });
        if (jamLinkRef.current) {
          const baseRoot = Number(
            stateRef.current.params.track4.fmsynth.pitch ?? DEFAULT_FM_NOTE
          );
          if (capturedLockBatch) {
            for (let i = 0; i < capturedLockBatch.length; i++) {
              const item = capturedLockBatch[i];
              jamLinkRef.current.emitCapturedStep(item.trackId, item.stepIdx, {
                active: Boolean(stateRef.current.steps[item.trackId][item.stepIdx]),
                pLock: item.locks,
              });
            }
          }
          if (capturedFmBatch) {
            for (let i = 0; i < capturedFmBatch.length; i++) {
              const item = capturedFmBatch[i];
              const trackRoot = Number(
                stateRef.current.params[item.trackId].fmsynth.pitch ?? baseRoot
              );
              jamLinkRef.current.emitCapturedStep(item.trackId, item.stepIdx, {
                active: Boolean(
                  item.activateStep || stateRef.current.steps[item.trackId][item.stepIdx]
                ),
                fmNote: computeStoredFmNoteForTargetMidi(item.dialedMidi, trackRoot),
              });
            }
          }
        }
      }

      if (promotedMultipliers && promotedMultipliers.length > 0) {
        const batch = promotedMultipliers;
        setSeqState((prev) => {
          const nextMults = { ...prev.stepMultipliers };
          const nextLabels = {
            ...(prev.stepMultiplierLabels ?? createDefaultStepMultiplierLabels()),
          };
          for (let i = 0; i < batch.length; i++) {
            nextMults[batch[i].trackId] = batch[i].value;
            nextLabels[batch[i].trackId] = batch[i].label;
          }
          return {
            ...prev,
            stepMultipliers: nextMults,
            stepMultiplierLabels: nextLabels,
          };
        });
        setPendingStepMultipliers((prev) => {
          let next: Partial<StepMultipliers> | null = null;
          for (let i = 0; i < batch.length; i++) {
            const tid = batch[i].trackId;
            if (
              (next ?? prev)[tid] !== undefined &&
              pendingStepMultipliersRef.current[tid] === undefined
            ) {
              if (!next) next = { ...prev };
              delete next[tid];
            }
          }
          return next ?? prev;
        });
        setPendingStepMultiplierLabels((prev) => {
          let next: Partial<StepMultiplierLabels> | null = null;
          for (let i = 0; i < batch.length; i++) {
            const tid = batch[i].trackId;
            if (
              (next ?? prev)[tid] !== undefined &&
              pendingStepMultiplierLabelsRef.current[tid] === undefined
            ) {
              if (!next) next = { ...prev };
              delete next[tid];
            }
          }
          return next ?? prev;
        });
      }
    };

    const drawPlayhead = () => {
      if (!isPlayingRef.current || !engineRef.current) {
        rafIdRef.current = null;
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) {
        rafIdRef.current = null;
        return;
      }
      const currentTime = engineRef.current.getCurrentTime();
      const selected = stateRef.current.selectedPart;
      const isSeqVisible = seqDeckVisibleRef.current;
      const vQueue = visualQueueRef.current;
      let readIdx = visualReadIdxRef.current;

      while (readIdx < vQueue.length && vQueue[readIdx].time <= currentTime + 0.012) {
        const item = vQueue[readIdx++];
        if (item.partId === 'master') {
          const prevMaster = activeMasterPlayheadRef.current;
          if (prevMaster !== item.step) {
            if (isSeqVisible) {
              if (prevMaster >= 0) {
                masterStepButtonRefs.current[prevMaster]?.removeAttribute('data-playhead');
              }
              if (item.step >= 0) {
                masterStepButtonRefs.current[item.step]?.setAttribute('data-playhead', 'true');
              }
            }
            activeMasterPlayheadRef.current = item.step;
          }
        } else {
          if (item.fired && isSeqVisible) {
            triggerTrackPulse(item.partId);
          }
          if (item.step >= 0) {
            const prevStep = activePlayheadStepsRef.current[item.partId];
            if (prevStep !== item.step) {
              if (isSeqVisible) {
                if (prevStep >= 0) {
                  stepButtonRefs.current[item.partId][prevStep]?.removeAttribute('data-playhead');
                }
                stepButtonRefs.current[item.partId][item.step]?.setAttribute('data-playhead', 'true');
              }
              activePlayheadStepsRef.current[item.partId] = item.step;

              if (item.partId === selected && stepReadoutRef.current) {
                stepReadoutRef.current.textContent = String(item.step + 1).padStart(2, '0');
              }
            }
          }
        }
      }

      if (readIdx >= vQueue.length) {
        vQueue.length = 0;
        visualReadIdxRef.current = 0;
      } else if (readIdx > 64) {
        vQueue.splice(0, readIdx);
        visualReadIdxRef.current = 0;
      } else {
        visualReadIdxRef.current = readIdx;
      }

      const activeJob = activeLoopJobRef.current;
      if (activeJob && loopPhaseRef.current !== 'idle') {
        const nowMs = performance.now();
        if (nowMs - lastLoopUiUpdateMsRef.current >= 65) {
          lastLoopUiUpdateMsRef.current = nowMs;
          setLoopProgress(
            computeLoopProgress({
              phase: loopPhaseRef.current,
              currentTimeSec: currentTime,
              startTimeSec: activeJob.startTimeSec,
              endTimeSec: activeJob.endTimeSec,
              barDurationSec: activeJob.barDurationSec,
              bars: activeJob.bars,
            })
          );
        }
      }

      const hasArmedRedLed =
        autoRecordRef.current ||
        loopPhaseRef.current !== 'idle' ||
        (arpConfigRef.current.enabled && arpConfigRef.current.hold);
      const beatPulse =
        hasArmedRedLed &&
        computeClockBeatPulseActive(currentTime - barOriginSecRef.current, stateRef.current.bpm);
      syncBeatPulseDom(beatPulse);

      // Update T2–T4 real-time sidechain pump visual ducking bars directly on DOM (skip when Mixer is hidden on mobile Pages 2/3)
      if (isSeqVisible) {
        const scSnap = engineRef.current.getSidechainDuckState();
        const scDepth = scSnap.depth;
        if (Math.abs(scDepth - lastSidechainVisualDepthRef.current) >= 0.004) {
          lastSidechainVisualDepthRef.current = scDepth;
          const duckScale = (scDepth * 0.78).toFixed(3);
          const duckOpacity = scDepth > 0.015 ? Math.min(0.95, 0.25 + scDepth * 0.7).toFixed(2) : '0';
          for (let t = 1; t < TRACK_ORDER.length; t++) {
            const bar = sidechainMeterRefs.current[TRACK_ORDER[t]];
            if (bar) {
              bar.style.transform = `scaleX(${duckScale})`;
              bar.style.opacity = duckOpacity;
            }
          }
        }
      }

      rafIdRef.current = requestAnimationFrame(drawPlayhead);
    };

    drawPlayheadFnRef.current = drawPlayhead;
    schedulerTick();
    clockTimerRef.current.start(schedulerTick, 25);
    if (typeof document === 'undefined' || !document.hidden) {
      rafIdRef.current = requestAnimationFrame(drawPlayhead);
    }
    return barOriginSecRef.current;
  }, [clearVisualPlayheads, getEngine, syncBeatPulseDom, triggerTrackPulse]);

  const drawPlayheadFnRef = useRef<(() => void) | null>(null);

  /**
   * Clock-First Sync ("Frame-Skipping") cursor snap:
   * Immediately aligns master, track 1..4, and arp cursors to the live AudioContext clock
   * after wake, sleep, lag spike, or multiplayer reconnect/phase jump — skipping missed cycles cleanly.
   */
  const snapPlayCursorsToLiveClock = useCallback(() => {
    if (!isPlayingRef.current || !engineRef.current) return;
    const currentTime = engineRef.current.getCurrentTime();
    const resumeAnchorSec = computeWakeResumeAnchorSec(currentTime);
    const snap = stateRef.current;
    const seqLen = clampPartStepCount(snap.seqLength);
    const barDurSec = bpmToBarDurationSec(snap.bpm, seqLen);
    const masterLen = getEffectiveStepCount(snap.masterStepCount, seqLen);

    engineRef.current.stopAllVoices();
    masterCursorRef.current = realignCursorAfterHorizon(
      resumeAnchorSec,
      -Infinity,
      barOriginSecRef.current,
      barDurSec,
      masterLen,
      snap.swing,
      seqLen
    );
    lastRawScheduledSecRef.current.master = -Infinity;

    for (let i = 0; i < TRACK_ORDER.length; i++) {
      const tid = TRACK_ORDER[i];
      const partStepCount = getEffectiveStepCount(snap.stepCounts[tid], seqLen);
      const activeMult = activeStepMultipliersRef.current[tid] ?? 1;
      const trackSwing = resolveEffectiveTrackSwing(snap.swing, snap.trackSwings[tid] ?? 0);
      const cur = partCursorsRef.current[tid];
      const aligned = realignMultiplierCursorAfterHorizon(
        resumeAnchorSec,
        -Infinity,
        barOriginSecRef.current,
        barDurSec,
        cur.cycleStartBar,
        activeMult,
        partStepCount,
        seqLen,
        trackSwing
      );
      partCursorsRef.current[tid] = {
        cycleStartBar: aligned.cycleStartBar,
        cycleStepIndex: aligned.cycleStepIndex,
      };
      lastRawScheduledSecRef.current[tid] = -Infinity;
      lastQuantizedTriggerSecRef.current[tid] = -Infinity;
    }

    const arpStepDurSec = computeArpStepDurationSec(snap.bpm, arpConfigRef.current.rate);
    arpPlayCursorRef.current.nextStepIndex = Math.max(
      0,
      Math.ceil((resumeAnchorSec - barOriginSecRef.current) / Math.max(0.01, arpStepDurSec))
    );
    arpPlayCursorRef.current.lastQuantizedSlotSec = -Infinity;
    visualQueueRef.current.length = 0;
    visualReadIdxRef.current = 0;
    lastSchedulerAudioTimeSecRef.current = currentTime;
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (jamLinkRef.current?.emitTransportToggleRequest(!isPlayingRef.current)) {
      return;
    }
    if (isPlayingRef.current) {
      stopSequencer();
    } else {
      startSequencer();
    }
  }, [startSequencer, stopSequencer]);

  const handleToggleAutoRecord = useCallback(() => {
    setAutoRecord((prev) => {
      const next = !prev;
      if (!next) {
        recActiveGesturesRef.current.clear();
        clearRecPitchPreview();
      } else {
        setPLockTarget(null);
        setEditMode((mode) => (mode === 'plock' ? 'step' : mode));
      }
      return next;
    });
  }, [clearRecPitchPreview]);

  // Lightweight Screen Wake Lock during active playback (graceful no-op if unsupported/denied)
  useEffect(() => {
    let sentinel: { release?: () => Promise<void> } | null = null;
    let cancelled = false;

    const acquireWakeLock = async () => {
      if (cancelled || !isPlayingRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const wl =
        typeof navigator !== 'undefined'
          ? (navigator as Navigator & {
              wakeLock?: { request?: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
            }).wakeLock
          : undefined;
      if (!wl?.request) return;
      try {
        const nextLock = await wl.request('screen');
        if (cancelled || !isPlayingRef.current) {
          void nextLock?.release?.().catch(() => {});
          return;
        }
        sentinel = nextLock;
      } catch {
        // Fail silently when Wake Lock is unsupported or battery saver blocks it
      }
    };

    const releaseWakeLock = () => {
      const cur = sentinel;
      sentinel = null;
      if (cur?.release) {
        void cur.release().catch(() => {});
      }
    };

    if (isPlaying) {
      void acquireWakeLock();
    } else {
      releaseWakeLock();
    }

    const onVisWakeLock = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && isPlayingRef.current) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisWakeLock);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisWakeLock);
      releaseWakeLock();
    };
  }, [isPlaying]);

  useEffect(() => {
    let wasHiddenOrBlurred = false;
    const handleAudioWake = (ev?: Event) => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        wasHiddenOrBlurred = true;
        if (rafIdRef.current !== null) {
          cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        return;
      }
      const isFocusOnly = ev?.type === 'focus' && !wasHiddenOrBlurred;
      wasHiddenOrBlurred = false;
      if (isPlayingRef.current) {
        engineRef.current?.ensureReady();
        const curAudioSec = engineRef.current?.getCurrentTime() ?? 0;
        const prevTickSec = lastSchedulerAudioTimeSecRef.current;
        const hasWakeGap =
          prevTickSec !== null &&
          shouldResetSchedulerForWakeGap(curAudioSec - prevTickSec, stateRef.current.bpm);
        if (!isFocusOnly || hasWakeGap) {
          snapPlayCursorsToLiveClock();
          clockTimerRef.current?.wake?.();
        }
        if (rafIdRef.current === null && drawPlayheadFnRef.current) {
          rafIdRef.current = requestAnimationFrame(drawPlayheadFnRef.current);
        }
      } else if (arpIdleTimerRef.current?.isRunning()) {
        engineRef.current?.ensureReady();
        lastArpAudioTimeSecRef.current = null;
        arpIdleTimerRef.current?.wake?.();
      }
    };
    document.addEventListener('visibilitychange', handleAudioWake);
    window.addEventListener('focus', handleAudioWake);
    window.addEventListener('pageshow', handleAudioWake);
    return () => {
      document.removeEventListener('visibilitychange', handleAudioWake);
      window.removeEventListener('focus', handleAudioWake);
      window.removeEventListener('pageshow', handleAudioWake);
    };
  }, [snapPlayCursorsToLiveClock]);

  useEffect(() => {
    return () => {
      clockTimerRef.current?.dispose();
      clockTimerRef.current = null;
      arpIdleTimerRef.current?.dispose();
      arpIdleTimerRef.current = null;
      if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
      for (const id of TRACK_ORDER) {
        const timer = recPitchPreviewTimersRef.current[id];
        if (timer !== undefined) clearTimeout(timer);
        const pulseTimer = trackPulseTimersRef.current[id];
        if (pulseTimer !== undefined) clearTimeout(pulseTimer);
      }
      for (const take of loopTakesRef.current) {
        URL.revokeObjectURL(take.wavUrl);
      }
    };
  }, []);

  // Manage audio-clocked idle Universal Arpeggiator when transport is stopped and notes are held/latched
  useEffect(() => {
    const preserveOrder = arpMode === 'order';
    const merged = arpEnabled
      ? mergeArpActiveNotes(arpHeldNotes, arpLatchedNotes, arpHold, preserveOrder)
      : [];
    const pool = arpEnabled ? buildArpNotePool(merged, arpOctaves, preserveOrder) : [];

    if (isPlaying || !arpEnabled || pool.length === 0) {
      arpIdleTimerRef.current?.stop();
      lastArpAudioTimeSecRef.current = null;
      if (!isPlaying) {
        syncBeatPulseDom(false);
      }
      return;
    }

    const engine = getEngine();
    const now = engine.getCurrentTime();
    if (!arpIdleTimerRef.current) {
      arpIdleTimerRef.current = createReliableClockTimer();
    }
    if (!arpIdleTimerRef.current.isRunning()) {
      arpIdleCursorRef.current = {
        originSec: now,
        stepIndex: 0,
        lastMidi: null,
        lastRate: arpConfigRef.current.rate,
        lastBpm: stateRef.current.bpm,
        lastQuantizedSec: -Infinity,
      };
      lastArpAudioTimeSecRef.current = now;
    }

    const idleArpTick = () => {
      if (isPlayingRef.current || !engineRef.current) return;
      const ctxState = engineRef.current.getContextState?.();
      if (ctxState && ctxState !== 'running') return;
      const cfg = arpConfigRef.current;
      if (!cfg.enabled) return;
      const snap = stateRef.current;
      const tid = arpTargetTrackRef.current ?? snap.selectedPart;
      const humorId = snap.trackHumors[tid];
      const keepOrder = cfg.mode === 'order';
      const activeNotes = mergeArpActiveNotes(
        arpHeldNotesRef.current,
        arpLatchedNotesRef.current,
        cfg.hold,
        keepOrder
      );
      const currentPool = buildArpNotePool(activeNotes, cfg.octaves, keepOrder);
      if (currentPool.length === 0) return;

      const curTime = engineRef.current.getCurrentTime();
      const cursor = arpIdleCursorRef.current;
      const prevArpAudio = lastArpAudioTimeSecRef.current;
      if (
        prevArpAudio !== null &&
        shouldResetSchedulerForWakeGap(curTime - prevArpAudio, snap.bpm)
      ) {
        cursor.originSec = computeWakeResumeAnchorSec(curTime);
        cursor.stepIndex = 0;
        cursor.lastQuantizedSec = -Infinity;
        lastArpAudioTimeSecRef.current = curTime;
        return;
      }
      lastArpAudioTimeSecRef.current = curTime;

      if (cursor.lastRate !== cfg.rate || cursor.lastBpm !== snap.bpm) {
        cursor.originSec = curTime;
        cursor.stepIndex = 0;
        cursor.lastRate = cfg.rate;
        cursor.lastBpm = snap.bpm;
        cursor.lastQuantizedSec = -Infinity;
      }

      const stepDurSec = computeArpStepDurationSec(snap.bpm, cfg.rate);
      const idleSeqLen = clampPartStepCount(snap.seqLength);
      const idleMBeats = getEffectiveStepCount(snap.masterStepCount, idleSeqLen);
      const quantizeIdleArp = isTrackQuantizeEnabled(snap.quantize[tid] ?? 0);
      const idleLookaheadSec = quantizeIdleArp
        ? computeProactiveMBeatLookaheadSec(0.085, snap.bpm, idleMBeats, snap.quantizeGrid, idleSeqLen)
        : 0.085;
      const horizonSec = curTime + idleLookaheadSec;
      const trackBaseParams = snap.params[tid][humorId];
      const baseRootPitch = Number(snap.params[tid].fmsynth.pitch ?? DEFAULT_FM_NOTE);
      const audible = isPartAudible(tid, snap.muted, snap.soloed);
      let safety = 0;

      while (safety < 32) {
        const rawSec = cursor.originSec + cursor.stepIndex * stepDurSec;
        if (shouldSkipLateScheduledStep(rawSec, curTime, stepDurSec)) {
          cursor.stepIndex = Math.max(
            0,
            Math.ceil((curTime - cursor.originSec) / Math.max(0.01, stepDurSec))
          );
          cursor.lastQuantizedSec = -Infinity;
          safety += 1;
          continue;
        }
        if (rawSec > horizonSec) break;
        const quantized = quantizeTriggerToMBeatGrid({
          candidateHitSec: rawSec,
          quantizeEnabled: quantizeIdleArp,
          quantizeGrid: snap.quantizeGrid,
          barOriginSec: cursor.originSec,
          targetStepCount: idleMBeats,
          targetActiveMask: null,
          targetSwing: 0,
          bpm: snap.bpm,
          seqLength: idleSeqLen,
          minPlayableSec: curTime + 0.002,
          lastScheduledSlotSec: cursor.lastQuantizedSec,
        });
        const collides = quantizeIdleArp && quantized.collidesWithPreviousSlot;
        if (!collides) {
          if (quantizeIdleArp) {
            cursor.lastQuantizedSec = quantized.scheduledRawSec;
          }
          const pickedNotes = selectNextArpNotes(
            currentPool,
            cursor.stepIndex,
            cfg.mode,
            cursor.lastMidi
          );
          if (pickedNotes.length > 0) {
            cursor.lastMidi = pickedNotes[pickedNotes.length - 1];
            const isChord = pickedNotes.length > 1;
            if (audible && shouldPassSquelchGate(Number(trackBaseParams.squelch ?? 0))) {
              const instabShift = rollOctaveInstabilityShift(
                Number(trackBaseParams.octInstability ?? 0)
              );
              for (let nIdx = 0; nIdx < pickedNotes.length; nIdx++) {
                const picked = pickedNotes[nIdx];
                const midiArg =
                  humorId === 'fmsynth'
                    ? computeStoredFmNoteForTargetMidi(picked, baseRootPitch)
                    : picked;
                engineRef.current.triggerPart(
                  tid,
                  humorId,
                  trackBaseParams,
                  quantized.anchorSec,
                  midiArg,
                  instabShift,
                  isChord
                );
              }
              triggerTrackPulse(tid);
              setOscActivityUntilMs(performance.now() + 900);
            }
          }
        }
        cursor.stepIndex += 1;
        safety += 1;
      }

      if (cfg.hold || autoRecordRef.current) {
        syncBeatPulseDom(computeClockBeatPulseActive(curTime - cursor.originSec, snap.bpm));
      } else {
        syncBeatPulseDom(false);
      }
    };

    idleArpTick();
    arpIdleTimerRef.current.start(idleArpTick, 20);
  }, [
    arpEnabled,
    arpHold,
    arpMode,
    arpHeldNotes,
    arpLatchedNotes,
    arpOctaves,
    getEngine,
    isPlaying,
    seqState.trackHumors,
    syncBeatPulseDom,
    triggerTrackPulse,
  ]);

  // Attempt soft portrait orientation lock on mobile phones when user interacts or enters fullscreen
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let attempted = false;
    const lockPortraitIfMobile = () => {
      if (Math.min(window.innerWidth, window.innerHeight) >= 768) return;
      const orientation = (
        window.screen as Screen & {
          orientation?: { lock?: (mode: string) => Promise<void> };
        }
      )?.orientation;
      if (orientation?.lock) {
        void orientation.lock('portrait').catch(() => {});
      }
    };
    const tryPortraitLock = () => {
      if (attempted) return;
      attempted = true;
      lockPortraitIfMobile();
    };
    window.addEventListener('pointerdown', tryPortraitLock, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', tryPortraitLock);
    };
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      const active = Boolean(getFullscreenElement(document));
      setIsFullscreen(active);
      if (active && typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 768) {
        const orientation = (
          window.screen as Screen & {
            orientation?: { lock?: (mode: string) => Promise<void> };
          }
        )?.orientation;
        void orientation?.lock?.('portrait').catch(() => {});
      }
    };
    return subscribeFullscreenChange(document, syncFullscreen, syncFullscreen);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    if (fullscreenInFlightRef.current) return;
    fullscreenInFlightRef.current = true;
    try {
      if (!getFullscreenElement(document)) {
        await enterFullscreenSafe(document.documentElement, document);
        if (typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 768) {
          const orientation = (
            window.screen as Screen & {
              orientation?: { lock?: (mode: string) => Promise<void> };
            }
          )?.orientation;
          void orientation?.lock?.('portrait').catch(() => {});
        }
      } else {
        await exitFullscreenSafe(document);
      }
      setIsFullscreen(Boolean(getFullscreenElement(document)));
    } finally {
      fullscreenInFlightRef.current = false;
    }
  }, []);

  const handleExitApp = useCallback(() => {
    stopSequencer();
    void attemptExitApplication({
      doc: document,
      win: window as unknown as Parameters<typeof attemptExitApplication>[0]['win'],
      stopAudio: () => engineRef.current?.suspendAudio(),
      onFallback: () => setExitFallbackNotice(true),
    });
  }, [stopSequencer]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT') return;
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const handleTriggerPart = useCallback(
    (trackId: TrackId, overrideMidi?: number, overrideParams?: Partial<PartParams>) => {
      const engine = getEngine();
      const humorId = stateRef.current.trackHumors[trackId];
      const curLockTarget = pLockTargetRef.current;
      const targetLock =
        curLockTarget && curLockTarget.partId === trackId
          ? stateRef.current.pLocks[trackId][curLockTarget.stepIndex]
          : null;
      const mergedOverride = overrideParams
        ? ({ ...(targetLock ?? {}), ...overrideParams } as Partial<PartParams>)
        : targetLock;
      const effectiveParams = resolveEffectiveStepParams(
        stateRef.current.params[trackId][humorId],
        mergedOverride
      );
      engine.triggerPart(trackId, humorId, effectiveParams, undefined, overrideMidi);
      triggerTrackPulse(trackId);
      if (suppressNextTriggerEmitRef.current) {
        suppressNextTriggerEmitRef.current = false;
      } else {
        jamLinkRef.current?.emitLiveEvent({
          k: 'tg',
          tr: trackId,
          m: overrideMidi,
          p: mergedOverride ?? undefined,
        });
      }
      if (!isPlayingRef.current) {
        setOscActivityUntilMs(performance.now() + 1600);
      }
    },
    [getEngine, triggerTrackPulse]
  );

  const handleChangeTrackHumor = useCallback(
    (trackId: TrackId, humorId: HumorId) => {
      for (const [mapKey, entry] of recActiveGesturesRef.current.entries()) {
        if (entry.trackId === trackId) {
          recActiveGesturesRef.current.delete(mapKey);
        }
      }
      clearRecPitchPreview(trackId);
      setSeqState((prev) => {
        if (prev.trackHumors[trackId] === humorId) return prev;
        const nextHumors = {
          ...prev.trackHumors,
          [trackId]: humorId,
        };
        if (engineRef.current) {
          engineRef.current.setTrackHumors(nextHumors);
          engineRef.current.updateTrackResonator(
            trackId,
            humorId,
            prev.params[trackId][humorId]
          );
        }
        return {
          ...prev,
          trackHumors: nextHumors,
          pLocks: clearPartPLocks(prev.pLocks, trackId),
        };
      });
      setPLockTarget((prev) => (prev && prev.partId === trackId ? null : prev));
      if (humorId !== 'fmsynth' && stateRef.current.selectedPart === trackId) {
        setRootEditMode(false);
      }
    },
    [clearRecPitchPreview]
  );

  const handlePlayRibbonNote = useCallback(
    (trackId: TrackId, midi: number) => {
      // Preserve silent keyboard priority in ROOT and PAINT NOTES modes
      if (rootEditModeRef.current || editMode === 'pitch') {
        return;
      }
      const humorId = stateRef.current.trackHumors[trackId];
      if (arpConfigRef.current.enabled) {
        arpTargetTrackRef.current = trackId;
        setArpHeldNotes((prev) => (prev.includes(midi) ? prev : [...prev, midi]));
        if (arpConfigRef.current.hold) {
          const keepOrder = arpConfigRef.current.mode === 'order';
          setArpLatchedNotes((prev) => toggleArpLatchedNote(prev, midi, keepOrder));
        }
        jamLinkRef.current?.emitLiveEvent({ k: 'no', tr: trackId, m: midi });
        return;
      }
      const curLock = pLockTargetRef.current;
      const effectiveRootPitch = Number(
        stateRef.current.params[trackId].fmsynth.pitch ?? DEFAULT_FM_NOTE
      );
      const compensatedMidi = computeStoredFmNoteForTargetMidi(midi, effectiveRootPitch);

      const commitNoteToStep = (targetStep: number) => {
        setSeqState((prev) => {
          if (prev.trackHumors[trackId] === 'fmsynth') {
            const baseRoot = Number(prev.params[trackId].fmsynth.pitch ?? DEFAULT_FM_NOTE);
            const committed = commitRecordedFmStepNote({
              steps: prev.steps,
              fmNotes: prev.fmNotes,
              pLocks: prev.pLocks,
              trackId,
              stepIndex: targetStep,
              dialedMidi: midi,
              baseRootPitch: baseRoot,
              activateStep: true,
            });
            return {
              ...prev,
              steps: committed.steps,
              fmNotes: committed.fmNotes,
              pLocks: committed.pLocks,
            };
          }
          const nextFmNotes = [...prev.fmNotes[trackId]];
          nextFmNotes[targetStep] = midi;
          const nextSteps = prev.steps[trackId][targetStep]
            ? prev.steps
            : toggleStepInGrid(prev.steps, trackId, targetStep);
          return {
            ...prev,
            steps: nextSteps,
            fmNotes: { ...prev.fmNotes, [trackId]: nextFmNotes },
            pLocks: mergeStepPLock(prev.pLocks, trackId, targetStep, { noteMidi: midi }),
          };
        });
      };

      if (editMode === 'plock' && curLock && curLock.partId === trackId) {
        commitNoteToStep(curLock.stepIndex);
      } else if (autoRecordRef.current && isPlayingRef.current) {
        const effSteps = getEffectiveStepCount(
          stateRef.current.stepCounts[trackId],
          stateRef.current.seqLength
        );
        const activeStep = activePlayheadStepsRef.current[trackId];
        const targetStep =
          activeStep >= 0 ? Math.min(activeStep, Math.max(0, effSteps - 1)) : 0;
        commitNoteToStep(targetStep);
        jamLinkRef.current?.emitCapturedStep(trackId, targetStep, {
          active: true,
          fmNote: humorId === 'fmsynth' ? compensatedMidi : midi,
        });
      }
      jamLinkRef.current?.emitLiveEvent({ k: 'no', tr: trackId, m: midi });
      suppressNextTriggerEmitRef.current = true;
      if (humorId === 'fmsynth') {
        // Pass exact unclamped root-relative note so live keyboard audition ALWAYS plays exact key pitch (C0..C9)
        const exactLiveMidiArg = midi - (effectiveRootPitch - DEFAULT_FM_NOTE);
        handleTriggerPart(trackId, exactLiveMidiArg);
      } else {
        handleTriggerPart(trackId, midi);
      }
    },
    [editMode, handleTriggerPart]
  );

  const handleReleaseRibbonNote = useCallback((midi: number) => {
    setArpHeldNotes((prev) => (prev.includes(midi) ? prev.filter((n) => n !== midi) : prev));
    jamLinkRef.current?.emitLiveEvent({ k: 'nf', tr: stateRef.current.selectedPart, m: midi });
  }, []);

  const handleToggleArpEnabled = useCallback(() => {
    setArpEnabled((prev) => {
      const next = !prev;
      if (next) {
        arpTargetTrackRef.current = stateRef.current.selectedPart;
        arpPlayCursorRef.current.lastMidi = null;
      } else {
        setArpHeldNotes([]);
        setArpLatchedNotes([]);
      }
      return next;
    });
  }, []);

  const handleToggleArpHold = useCallback(() => {
    setArpHold((prev) => {
      const next = !prev;
      if (!next) {
        setArpLatchedNotes([]);
      }
      return next;
    });
  }, []);

  const handleCycleArpMode = useCallback(() => {
    setArpMode((prev) => nextArpMode(prev));
  }, []);

  const handleCycleArpRate = useCallback(() => {
    setArpRate((prev) => nextArpRate(prev));
  }, []);

  const handleToggleArpOctaves = useCallback(() => {
    setArpOctaves((prev) => nextArpOctaves(prev));
  }, []);

  const handleChangeRootTranspose = useCallback(
    (trackId: TrackId, rootMidi: number) => {
      const clampedRoot = Math.max(24, Math.min(72, Math.round(rootMidi)));
      clearRecPitchPreview(trackId);
      if (engineRef.current && stateRef.current.trackHumors[trackId] === 'fmsynth') {
        engineRef.current.updateTrackResonator(trackId, 'fmsynth', {
          ...stateRef.current.params[trackId].fmsynth,
          pitch: clampedRoot,
        });
      }
      setSeqState((prev) => ({
        ...prev,
        params: {
          ...prev.params,
          [trackId]: {
            ...prev.params[trackId],
            fmsynth: {
              ...prev.params[trackId].fmsynth,
              pitch: clampedRoot,
            },
          },
        },
      }));
    },
    [clearRecPitchPreview]
  );

  const handleChangeParam = useCallback(
    (trackId: TrackId, key: string, value: number | string) => {
      const humorId = stateRef.current.trackHumors[trackId];

      // If P-Locking a specific step on this slot, lock onto that step instead of global voice
      if (editMode === 'plock' && pLockTarget && pLockTarget.partId === trackId) {
        const targetStep = pLockTarget.stepIndex;
        if (humorId === 'fmsynth' && key === 'pitch' && typeof value === 'number') {
          setSeqState((prev) => {
            const baseRoot = Number(prev.params[trackId].fmsynth.pitch ?? DEFAULT_FM_NOTE);
            const committed = commitRecordedFmStepNote({
              steps: prev.steps,
              fmNotes: prev.fmNotes,
              pLocks: prev.pLocks,
              trackId,
              stepIndex: targetStep,
              dialedMidi: value,
              baseRootPitch: baseRoot,
              activateStep: true,
            });
            return {
              ...prev,
              steps: committed.steps,
              fmNotes: committed.fmNotes,
              pLocks: committed.pLocks,
            };
          });
          return;
        }
        setSeqState((prev) => {
          const nextRow = [...prev.pLocks[trackId]];
          const existing = nextRow[targetStep] ?? {};
          nextRow[targetStep] = { ...existing, [key]: value };
          const nextSteps = prev.steps[trackId][targetStep]
            ? prev.steps
            : toggleStepInGrid(prev.steps, trackId, targetStep);
          return {
            ...prev,
            steps: nextSteps,
            pLocks: {
              ...prev.pLocks,
              [trackId]: nextRow,
            },
          };
        });
        return;
      }

      if (autoRecordRef.current && isPlayingRef.current) {
        // Digitone-style FM Root + REC: record knob notes into transposable fmNotes steps,
        // keeping the track's global Transpose Root intact so the Root button transposes it cleanly.
        if (humorId === 'fmsynth' && key === 'pitch' && typeof value === 'number') {
          if (rootEditModeRef.current) {
            handleChangeRootTranspose(trackId, value);
            return;
          }
          const windowMs = computeRecGestureWindowMs(stateRef.current.bpm, false);
          recFmNoteGesturesRef.current.set(trackId, {
            trackId,
            dialedMidi: value,
            expiresAt: performance.now() + windowMs,
          });
          setActiveRibbonMidi(value);
          setRecPitchPreview((prev) =>
            prev[trackId] === value ? prev : { ...prev, [trackId]: value }
          );
          const prevTimer = recPitchPreviewTimersRef.current[trackId];
          if (prevTimer !== undefined) {
            clearTimeout(prevTimer);
          }
          recPitchPreviewTimersRef.current[trackId] = setTimeout(() => {
            delete recPitchPreviewTimersRef.current[trackId];
            setRecPitchPreview((prev) => {
              if (prev[trackId] === undefined) return prev;
              const next = { ...prev };
              delete next[trackId];
              return next;
            });
          }, windowMs + 40);
          return;
        }

        const isDiscrete = typeof value === 'string' || key === 'octave';
        const windowMs = computeRecGestureWindowMs(stateRef.current.bpm, isDiscrete);
        recActiveGesturesRef.current.set(`${trackId}:${key}`, {
          trackId,
          humorId,
          key,
          value,
          expiresAt: performance.now() + windowMs,
          oneShot: isDiscrete,
        });
      }

      const nextHumorParams: PartParams = {
        ...stateRef.current.params[trackId][humorId],
        [key]: value,
      };
      if (
        engineRef.current &&
        (key === 'resTune' ||
          key === 'resDetune' ||
          key === 'resDecay' ||
          key === 'resMix' ||
          key === 'resKeyTrack' ||
          key === 'octave' ||
          key === 'pitch' ||
          key === 'tunedNote' ||
          key === 'kickMode')
      ) {
        engineRef.current.updateTrackResonator(trackId, humorId, nextHumorParams);
      }
      if (engineRef.current && (key === 'chorusMode' || key === 'chorusOn')) {
        engineRef.current.updateTrackChorus(trackId, nextHumorParams);
      }

      setSeqState((prev) => {
        const curHumor = prev.trackHumors[trackId];
        return {
          ...prev,
          params: {
            ...prev.params,
            [trackId]: {
              ...prev.params[trackId],
              [curHumor]: {
                ...prev.params[trackId][curHumor],
                [key]: value,
              },
            },
          },
        };
      });
    },
    [editMode, handleChangeRootTranspose, pLockTarget]
  );

  const handleClearStepPLock = useCallback(() => {
    if (!pLockTarget) return;
    const { partId, stepIndex } = pLockTarget;
    setSeqState((prev) => {
      const nextRow = [...prev.pLocks[partId]];
      nextRow[stepIndex] = null;
      let nextFmNotes = prev.fmNotes;
      if (prev.trackHumors[partId] === 'fmsynth' && prev.fmNotes[partId][stepIndex] !== DEFAULT_FM_NOTE) {
        const nextNoteRow = [...prev.fmNotes[partId]];
        nextNoteRow[stepIndex] = DEFAULT_FM_NOTE;
        nextFmNotes = {
          ...prev.fmNotes,
          [partId]: nextNoteRow,
        };
      }
      return {
        ...prev,
        pLocks: {
          ...prev.pLocks,
          [partId]: nextRow,
        },
        fmNotes: nextFmNotes,
      };
    });
  }, [pLockTarget]);

  const handleUnlockStepParam = useCallback(
    (partId: TrackId, stepIndex: number, key: string) => {
      setSeqState((prev) => {
        let nextFmNotes = prev.fmNotes;
        if (
          prev.trackHumors[partId] === 'fmsynth' &&
          key === 'pitch' &&
          prev.fmNotes[partId][stepIndex] !== DEFAULT_FM_NOTE
        ) {
          const nextNoteRow = [...prev.fmNotes[partId]];
          nextNoteRow[stepIndex] = DEFAULT_FM_NOTE;
          nextFmNotes = {
            ...prev.fmNotes,
            [partId]: nextNoteRow,
          };
        }
        return {
          ...prev,
          pLocks: removeParamFromStepPLock(prev.pLocks, partId, stepIndex, key),
          fmNotes: nextFmNotes,
        };
      });
    },
    []
  );

  const handleCyclePLockStepCondition = useCallback(
    (partId: TrackId, stepIndex: number) => {
      setSeqState((prev) => {
        const nextCondRow = [...prev.conditions[partId]];
        const currentCond = nextCondRow[stepIndex] ?? '100%';
        nextCondRow[stepIndex] = nextTrigCondition(currentCond);
        const nextSteps = prev.steps[partId][stepIndex]
          ? prev.steps
          : toggleStepInGrid(prev.steps, partId, stepIndex);
        return {
          ...prev,
          steps: nextSteps,
          conditions: {
            ...prev.conditions,
            [partId]: nextCondRow,
          },
        };
      });
    },
    []
  );

  const handleChangeMasterFx = useCallback(
    <K extends keyof MasterFxParams>(key: K, value: MasterFxParams[K]) => {
      if (!isPlayingRef.current) {
        setOscActivityUntilMs(performance.now() + 1600);
      }
      setSeqState((prev) => {
        const nextMasterFx = {
          ...prev.masterFx,
          [key]: value,
        };
        if (engineRef.current) {
          const lineASec = computeReverbPreDelaySec({
            sync: nextMasterFx.reverbPreDelaySync,
            freeMs: nextMasterFx.reverbPreDelayMs,
            track: nextMasterFx.reverbPreDelayTrack,
            stepDiv: nextMasterFx.reverbPreDelayDiv,
            bpm: prev.bpm,
            seqLength: prev.seqLength,
            masterStepCount: prev.masterStepCount,
            stepCounts: prev.stepCounts,
          });
          const lineBSec = computeReverbPreDelaySec({
            sync: nextMasterFx.reverbLineBSync,
            freeMs: nextMasterFx.reverbLineBMs,
            track: nextMasterFx.reverbLineBTrack,
            stepDiv: nextMasterFx.reverbLineBDiv,
            bpm: prev.bpm,
            seqLength: prev.seqLength,
            masterStepCount: prev.masterStepCount,
            stepCounts: prev.stepCounts,
          });
          engineRef.current.setMasterFx(nextMasterFx, lineASec, lineBSec);
        }
        return {
          ...prev,
          masterFx: nextMasterFx,
        };
      });
    },
    []
  );

  useEffect(() => {
    if (!engineRef.current) return;
    const lineASec = computeReverbPreDelaySec({
      sync: seqState.masterFx.reverbPreDelaySync,
      freeMs: seqState.masterFx.reverbPreDelayMs,
      track: seqState.masterFx.reverbPreDelayTrack,
      stepDiv: seqState.masterFx.reverbPreDelayDiv,
      bpm: seqState.bpm,
      seqLength: seqState.seqLength,
      masterStepCount: seqState.masterStepCount,
      stepCounts: seqState.stepCounts,
    });
    const lineBSec = computeReverbPreDelaySec({
      sync: seqState.masterFx.reverbLineBSync,
      freeMs: seqState.masterFx.reverbLineBMs,
      track: seqState.masterFx.reverbLineBTrack,
      stepDiv: seqState.masterFx.reverbLineBDiv,
      bpm: seqState.bpm,
      seqLength: seqState.seqLength,
      masterStepCount: seqState.masterStepCount,
      stepCounts: seqState.stepCounts,
    });
    engineRef.current.setReverbDelayTimesSec(lineASec, lineBSec);
  }, [
    seqState.bpm,
    seqState.seqLength,
    seqState.masterStepCount,
    seqState.stepCounts,
    seqState.masterFx.reverbPreDelaySync,
    seqState.masterFx.reverbPreDelayMs,
    seqState.masterFx.reverbPreDelayTrack,
    seqState.masterFx.reverbPreDelayDiv,
    seqState.masterFx.reverbLineBSync,
    seqState.masterFx.reverbLineBMs,
    seqState.masterFx.reverbLineBTrack,
    seqState.masterFx.reverbLineBDiv,
  ]);

  const handleChangeChannelLevel = useCallback((partId: TrackId, level: number) => {
    const clamped = clampMixerLevel(level);
    setSeqState((prev) => ({
      ...prev,
      mixerLevels: {
        ...prev.mixerLevels,
        [partId]: clamped,
      },
    }));
    if (engineRef.current) {
      engineRef.current.setChannelVolume(partId, clamped);
    }
  }, []);

  const handleChangeChannelPan = useCallback((partId: TrackId, pan: number) => {
    const clamped = clampMixerPan(pan);
    setSeqState((prev) => ({
      ...prev,
      mixerPans: {
        ...prev.mixerPans,
        [partId]: clamped,
      },
    }));
    if (engineRef.current) {
      engineRef.current.setChannelPan?.(partId, clamped);
    }
  }, []);

  const handleCycleStepRatchet = useCallback((partId: TrackId, stepIndex: number) => {
    setSeqState((prev) => {
      if (stepIndex >= getEffectiveStepCount(prev.stepCounts[partId], prev.seqLength)) return prev;
      const isStepOn = prev.steps[partId][stepIndex];
      const currentRatchet = prev.ratchets[partId][stepIndex] ?? 1;
      const nextRatchet = isStepOn ? nextRatchetCount(currentRatchet) : 2;
      const nextSteps = isStepOn ? prev.steps : toggleStepInGrid(prev.steps, partId, stepIndex);
      return {
        ...prev,
        steps: nextSteps,
        ratchets: setStepRatchetInGrid(prev.ratchets, partId, stepIndex, nextRatchet),
      };
    });
  }, []);

  const handleResetStepRatchet = useCallback((partId: TrackId, stepIndex: number) => {
    setSeqState((prev) => ({
      ...prev,
      ratchets: setStepRatchetInGrid(prev.ratchets, partId, stepIndex, 1),
    }));
  }, []);

  const handleToggleStep = useCallback(
    (partId: TrackId, stepIndex: number, shiftKey?: boolean) => {
      if (stepIndex < 0 || stepIndex >= STEP_COUNT) return;
      if (
        stepIndex >=
        getEffectiveStepCount(stateRef.current.stepCounts[partId], stateRef.current.seqLength)
      ) {
        return;
      }

      if (shiftKey) {
        handleCycleStepRatchet(partId, stepIndex);
        return;
      }

      if (editMode === 'ratchet') {
        setSeqState((prev) => {
          const applied = applyRatchetBrushToStep(
            prev.steps,
            prev.ratchets,
            partId,
            stepIndex,
            activeRatchet
          );
          return {
            ...prev,
            steps: applied.steps,
            ratchets: applied.ratchets,
          };
        });
        return;
      }

      if (editMode === 'cond') {
        setSeqState((prev) => {
          const isStepOn = prev.steps[partId][stepIndex];
          const currentCond = prev.conditions[partId][stepIndex] ?? '100%';
          const nextCond =
            isStepOn && currentCond === activeCondition ? '100%' : activeCondition;
          const nextRow = [...prev.conditions[partId]];
          nextRow[stepIndex] = nextCond;
          const nextSteps = isStepOn ? prev.steps : toggleStepInGrid(prev.steps, partId, stepIndex);
          return {
            ...prev,
            steps: nextSteps,
            conditions: {
              ...prev.conditions,
              [partId]: nextRow,
            },
          };
        });
        return;
      }

      if (editMode === 'plock') {
        setSeqState((prev) => ({
          ...prev,
          selectedPart: partId,
          steps: prev.steps[partId][stepIndex]
            ? prev.steps
            : toggleStepInGrid(prev.steps, partId, stepIndex),
        }));
        setPLockTarget((prev) =>
          prev && prev.partId === partId && prev.stepIndex === stepIndex
            ? null
            : { partId, stepIndex }
        );
        return;
      }

      if (editMode === 'pitch') {
        const humorId = stateRef.current.trackHumors[partId];
        if (humorId === 'fmsynth') {
          const effectiveRootPitch = Number(
            stateRef.current.params[partId].fmsynth.pitch ?? DEFAULT_FM_NOTE
          );
          const compensatedMidi = computeStoredFmNoteForTargetMidi(
            activeRibbonMidi,
            effectiveRootPitch
          );
          setSeqState((prev) => {
            const baseRoot = Number(prev.params[partId].fmsynth.pitch ?? DEFAULT_FM_NOTE);
            const committed = commitRecordedFmStepNote({
              steps: prev.steps,
              fmNotes: prev.fmNotes,
              pLocks: prev.pLocks,
              trackId: partId,
              stepIndex,
              dialedMidi: activeRibbonMidi,
              baseRootPitch: baseRoot,
              activateStep: true,
            });
            return {
              ...prev,
              fmNotes: committed.fmNotes,
              steps: committed.steps,
              pLocks: committed.pLocks,
            };
          });
          handleTriggerPart(partId, compensatedMidi);
        } else {
          setSeqState((prev) => {
            const nextNotes = [...prev.fmNotes[partId]];
            nextNotes[stepIndex] = activeRibbonMidi;
            const nextSteps = prev.steps[partId][stepIndex]
              ? prev.steps
              : toggleStepInGrid(prev.steps, partId, stepIndex);
            return {
              ...prev,
              steps: nextSteps,
              fmNotes: { ...prev.fmNotes, [partId]: nextNotes },
              pLocks: mergeStepPLock(prev.pLocks, partId, stepIndex, {
                noteMidi: activeRibbonMidi,
              }),
            };
          });
          handleTriggerPart(partId, activeRibbonMidi);
        }
        return;
      }

      const wasActive = stateRef.current.steps[partId][stepIndex];
      setSeqState((prev) => {
        const toggled = toggleStepWithFullCleanup(prev, partId, stepIndex);
        return {
          ...prev,
          steps: toggled.steps,
          ratchets: toggled.ratchets,
          conditions: toggled.conditions,
          pLocks: toggled.pLocks,
          fmNotes: toggled.fmNotes,
        };
      });
      if (wasActive) {
        setPLockTarget((prev) =>
          prev && prev.partId === partId && prev.stepIndex === stepIndex ? null : prev
        );
      }
    },
    [
      activeCondition,
      activeRatchet,
      activeRibbonMidi,
      editMode,
      handleCycleStepRatchet,
      handleTriggerPart,
    ]
  );

  const handlePaintTrackStepRange = useCallback(
    (partId: TrackId, fromIndex: number, toIndex: number, brush: DragPaintBrush) => {
      setSeqState((prev) => {
        const stepLimit = getEffectiveStepCount(prev.stepCounts[partId], prev.seqLength);
        const painted = paintTrackStepRange({
          state: prev,
          partId,
          fromIndex,
          toIndex,
          stepLimit,
          brush,
        });
        if (painted.changedIndices.length === 0) return prev;
        return {
          ...prev,
          steps: painted.steps,
          ratchets: painted.ratchets,
          conditions: painted.conditions,
          pLocks: painted.pLocks,
          fmNotes: painted.fmNotes,
        };
      });

      if (brush.mode === 'step' && !brush.activeValue) {
        const lo = Math.min(fromIndex, toIndex);
        const hi = Math.max(fromIndex, toIndex);
        setPLockTarget((prev) =>
          prev && prev.partId === partId && prev.stepIndex >= lo && prev.stepIndex <= hi
            ? null
            : prev
        );
      }

      if (brush.mode === 'pitch') {
        const limit = getEffectiveStepCount(
          stateRef.current.stepCounts[partId],
          stateRef.current.seqLength
        );
        if (toIndex >= 0 && toIndex < limit) {
          if (stateRef.current.trackHumors[partId] === 'fmsynth') {
            const effectiveRootPitch = Number(
              stateRef.current.params[partId].fmsynth.pitch ?? DEFAULT_FM_NOTE
            );
            const compensated = computeStoredFmNoteForTargetMidi(
              brush.targetMidi,
              effectiveRootPitch
            );
            handleTriggerPart(partId, compensated);
          } else {
            handleTriggerPart(partId, brush.targetMidi);
          }
        }
      }
    },
    [handleTriggerPart]
  );

  const handlePaintMasterStepRange = useCallback(
    (fromIndex: number, toIndex: number, activeValue: boolean) => {
      setSeqState((prev) => {
        const stepLimit = getEffectiveStepCount(prev.masterStepCount, prev.seqLength);
        const nextMaster = paintMasterStepRange(
          prev.masterSteps,
          fromIndex,
          toIndex,
          stepLimit,
          activeValue
        );
        if (nextMaster === prev.masterSteps) return prev;
        return {
          ...prev,
          masterSteps: nextMaster,
        };
      });
    },
    []
  );

  const handleChangePartStepCount = useCallback(
    (partId: TrackId, countOrUpdater: number | ((prev: number) => number)) => {
      setSeqState((prev) => {
        const rawNext =
          typeof countOrUpdater === 'function'
            ? countOrUpdater(prev.stepCounts[partId])
            : countOrUpdater;
        const clamped = clampPartStepCount(rawNext);
        if (clamped === prev.stepCounts[partId]) return prev;
        return {
          ...prev,
          stepCounts: {
            ...prev.stepCounts,
            [partId]: clamped,
          },
        };
      });
    },
    []
  );

  const handleChangeTrackMultiplier = useCallback(
    (partId: TrackId, multiplier: number, label: string | null = null) => {
      const clamped = clampStepMultiplier(multiplier);
      const cleanLabel = normalizeStepMultiplierLabel(label);
      if (!isPlayingRef.current) {
        activeStepMultipliersRef.current[partId] = clamped;
        delete pendingStepMultipliersRef.current[partId];
        delete pendingStepMultiplierLabelsRef.current[partId];
        setPendingStepMultipliers((prev) => {
          if (prev[partId] === undefined) return prev;
          const next = { ...prev };
          delete next[partId];
          return next;
        });
        setPendingStepMultiplierLabels((prev) => {
          if (prev[partId] === undefined) return prev;
          const next = { ...prev };
          delete next[partId];
          return next;
        });
        setSeqState((prev) => {
          const prevLabels = prev.stepMultiplierLabels ?? createDefaultStepMultiplierLabels();
          if (prev.stepMultipliers[partId] === clamped && prevLabels[partId] === cleanLabel) {
            return prev;
          }
          return {
            ...prev,
            stepMultipliers: {
              ...prev.stepMultipliers,
              [partId]: clamped,
            },
            stepMultiplierLabels: {
              ...prevLabels,
              [partId]: cleanLabel,
            },
          };
        });
        return;
      }

      const currentActive = activeStepMultipliersRef.current[partId] ?? 1;
      const currentLabel = stateRef.current.stepMultiplierLabels?.[partId] ?? null;
      if (Math.abs(clamped - currentActive) <= 1e-4 && cleanLabel === currentLabel) {
        delete pendingStepMultipliersRef.current[partId];
        delete pendingStepMultiplierLabelsRef.current[partId];
        setPendingStepMultipliers((prev) => {
          if (prev[partId] === undefined) return prev;
          const next = { ...prev };
          delete next[partId];
          return next;
        });
        setPendingStepMultiplierLabels((prev) => {
          if (prev[partId] === undefined) return prev;
          const next = { ...prev };
          delete next[partId];
          return next;
        });
        return;
      }

      pendingStepMultipliersRef.current[partId] = clamped;
      pendingStepMultiplierLabelsRef.current[partId] = cleanLabel;
      setPendingStepMultipliers((prev) =>
        prev[partId] === clamped ? prev : { ...prev, [partId]: clamped }
      );
      setPendingStepMultiplierLabels((prev) =>
        prev[partId] === cleanLabel ? prev : { ...prev, [partId]: cleanLabel }
      );
    },
    []
  );

  const handleResetTrackTiming = useCallback((partId: TrackId) => {
    delete pendingStepMultipliersRef.current[partId];
    delete pendingStepMultiplierLabelsRef.current[partId];
    setPendingStepMultipliers((prev) => {
      if (prev[partId] === undefined) return prev;
      const next = { ...prev };
      delete next[partId];
      return next;
    });
    setPendingStepMultiplierLabels((prev) => {
      if (prev[partId] === undefined) return prev;
      const next = { ...prev };
      delete next[partId];
      return next;
    });

    if (!isPlayingRef.current) {
      activeStepMultipliersRef.current[partId] = 1;
    } else {
      // Apply 1.0x immediately on explicit RESET while keeping phase alignment clean
      activeStepMultipliersRef.current[partId] = 1;
    }

    setSeqState((prev) => {
      const prevLabels = prev.stepMultiplierLabels ?? createDefaultStepMultiplierLabels();
      if (
        prev.stepCounts[partId] === STEP_COUNT &&
        prev.stepMultipliers[partId] === 1 &&
        prevLabels[partId] === null
      ) {
        return prev;
      }
      return {
        ...prev,
        stepCounts: {
          ...prev.stepCounts,
          [partId]: STEP_COUNT,
        },
        stepMultipliers: {
          ...prev.stepMultipliers,
          [partId]: 1,
        },
        stepMultiplierLabels: {
          ...prevLabels,
          [partId]: null,
        },
      };
    });
  }, []);

  const handleChangeTrackQuantize = useCallback((partId: TrackId, percent: number) => {
    const normalized = normalizeBinaryQuantize(percent);
    lastQuantizedTriggerSecRef.current[partId] = -Infinity;
    setSeqState((prev) => ({
      ...prev,
      quantize: {
        ...prev.quantize,
        [partId]: normalized,
      },
    }));
  }, []);

  const handleChangeMasterTarget = useCallback((target: QuantizeTarget) => {
    setSeqState((prev) => ({ ...prev, masterTarget: target }));
  }, []);

  const handleChangeMasterStepCount = useCallback(
    (countOrUpdater: number | ((prev: number) => number)) => {
      setSeqState((prev) => {
        const rawNext =
          typeof countOrUpdater === 'function'
            ? countOrUpdater(prev.masterStepCount)
            : countOrUpdater;
        const clamped = clampPartStepCount(rawNext);
        if (clamped === prev.masterStepCount) return prev;
        return { ...prev, masterStepCount: clamped };
      });
    },
    []
  );

  const handleChangeQuantizeGrid = useCallback((mode: QuantizeGridMode) => {
    const next = clampQuantizeGridMode(mode);
    setSeqState((prev) => (prev.quantizeGrid === next ? prev : { ...prev, quantizeGrid: next }));
  }, []);

  const handleChangeSeqLength = useCallback(
    (countOrUpdater: number | ((prev: number) => number)) => {
      setSeqState((prev) => {
        const rawNext =
          typeof countOrUpdater === 'function'
            ? countOrUpdater(prev.seqLength)
            : countOrUpdater;
        const clamped = clampPartStepCount(rawNext);
        if (clamped === prev.seqLength) return prev;
        return { ...prev, seqLength: clamped };
      });
    },
    []
  );

  useEffect(() => {
    setPLockTarget((prev) => {
      if (!prev) return null;
      const effCount = getEffectiveStepCount(
        seqState.stepCounts[prev.partId],
        seqState.seqLength
      );
      return prev.stepIndex >= effCount ? null : prev;
    });
  }, [seqState.seqLength, seqState.stepCounts]);

  const handleToggleMasterStep = useCallback((stepIndex: number) => {
    setSeqState((prev) => {
      if (stepIndex >= getEffectiveStepCount(prev.masterStepCount, prev.seqLength)) return prev;
      return {
        ...prev,
        masterSteps: toggleMasterStep(prev.masterSteps, stepIndex),
      };
    });
  }, []);

  const handleResetMasterSteps = useCallback(() => {
    setSeqState((prev) => ({
      ...prev,
      masterSteps: createDefaultMasterSteps(),
    }));
  }, []);

  const handleSelectMasterAsTarget = useCallback(() => {
    setSeqState((prev) => ({ ...prev, masterTarget: 'master' }));
  }, []);

  const handleToggleRatchetEditMode = useCallback(() => {
    setPLockTarget(null);
    setEditMode((prev) => (prev === 'ratchet' ? 'step' : 'ratchet'));
  }, []);

  const handleSelectActiveRatchet = useCallback((ratchet: number) => {
    setPLockTarget(null);
    setActiveRatchet(clampRatchetCount(ratchet));
    setEditMode('ratchet');
  }, []);

  const handleToggleConditionEditMode = useCallback(() => {
    setPLockTarget(null);
    setEditMode((prev) => (prev === 'cond' ? 'step' : 'cond'));
  }, []);

  const handleCycleActiveCondition = useCallback(() => {
    setPLockTarget(null);
    setActiveCondition((prev) => nextTrigCondition(prev));
    setEditMode('cond');
  }, []);

  const handleTogglePLockEditMode = useCallback(() => {
    setEditMode((prev) => {
      if (prev === 'plock') {
        setPLockTarget(null);
        return 'step';
      }
      setRootEditMode(false);
      setAutoRecord(false);
      recActiveGesturesRef.current.clear();
      clearRecPitchPreview();
      return 'plock';
    });
  }, [clearRecPitchPreview]);

  const handleToggleMute = useCallback((partId: TrackId) => {
    const nextMuted = {
      ...stateRef.current.muted,
      [partId]: !stateRef.current.muted[partId],
    };
    engineRef.current?.setTrackAudibility(nextMuted, stateRef.current.soloed);
    setSeqState((prev) => ({
      ...prev,
      muted: {
        ...prev.muted,
        [partId]: !prev.muted[partId],
      },
    }));
  }, []);

  const handleToggleSolo = useCallback((partId: TrackId) => {
    const nextSoloed = toggleTrackSoloWithAutoClear(stateRef.current.soloed, partId);
    engineRef.current?.setTrackAudibility(stateRef.current.muted, nextSoloed);
    setSeqState((prev) => ({
      ...prev,
      soloed: toggleTrackSoloWithAutoClear(prev.soloed, partId),
    }));
  }, []);

  const handleCycleFmScale = useCallback(() => {
    setFmScale((prev) => nextFmRandomScale(prev));
  }, []);

  const handleCycleScaleRoot = useCallback(() => {
    setSeqState((prev) => ({
      ...prev,
      scaleRoot: nextScaleRoot(prev.scaleRoot),
    }));
  }, []);

  const handleCycleRandomizeScope = useCallback(() => {
    setRandomizeScope((prev) => nextRandomizeScope(prev));
  }, []);

  const handleRandomizePart = useCallback(
    (partId: TrackId) => {
      const snap = stateRef.current;
      const humorId = snap.trackHumors[partId];
      const generated = randomizePartTrackData({
        humorId,
        stepCount: getEffectiveStepCount(snap.stepCounts[partId], snap.seqLength),
        scale: fmScale,
        scaleRoot: snap.scaleRoot,
        scope: randomizeScope,
      });

      setSeqState((prev) => ({
        ...prev,
        steps: {
          ...prev.steps,
          [partId]: generated.steps,
        },
        fmNotes: generated.fmNotes
          ? {
              ...prev.fmNotes,
              [partId]: generated.fmNotes,
            }
          : prev.fmNotes,
        ratchets: {
          ...prev.ratchets,
          [partId]: generated.ratchets,
        },
        conditions: {
          ...prev.conditions,
          [partId]: generated.conditions,
        },
        pLocks: {
          ...prev.pLocks,
          [partId]: generated.pLocks,
        },
      }));

      setPLockTarget((prev) =>
        prev && prev.partId === partId && !generated.steps[prev.stepIndex] ? null : prev
      );
    },
    [fmScale, randomizeScope]
  );

  const handleRandomizeAll = useCallback(() => {
    const snap = stateRef.current;
    const nextSteps = { ...snap.steps };
    const nextFmNotes = { ...snap.fmNotes };
    const nextRatchets = { ...snap.ratchets };
    const nextConditions = { ...snap.conditions };
    const nextPLocks = { ...snap.pLocks };

    for (const trackId of TRACK_ORDER) {
      const humorId = snap.trackHumors[trackId];
      const generated = randomizePartTrackData({
        humorId,
        stepCount: getEffectiveStepCount(snap.stepCounts[trackId], snap.seqLength),
        scale: fmScale,
        scaleRoot: snap.scaleRoot,
        scope: randomizeScope,
      });
      nextSteps[trackId] = generated.steps;
      if (generated.fmNotes) {
        nextFmNotes[trackId] = generated.fmNotes;
      }
      nextRatchets[trackId] = generated.ratchets;
      nextConditions[trackId] = generated.conditions;
      nextPLocks[trackId] = generated.pLocks;
    }

    setSeqState((prev) => ({
      ...prev,
      steps: nextSteps,
      fmNotes: nextFmNotes,
      ratchets: nextRatchets,
      conditions: nextConditions,
      pLocks: nextPLocks,
    }));

    setPLockTarget((prev) =>
      prev && !nextSteps[prev.partId][prev.stepIndex] ? null : prev
    );
  }, [fmScale, randomizeScope]);

  const handleRandomizeHumorParams = useCallback(
    (partId: TrackId) => {
      const humorId = stateRef.current.trackHumors[partId];
      const curLock = pLockTargetRef.current;
      const isPLockingStep = editMode === 'plock' && curLock !== null && curLock.partId === partId;
      const baseVoiceParams = stateRef.current.params[partId][humorId];
      const currentVoiceParams = isPLockingStep
        ? resolveEffectiveStepParams(
            baseVoiceParams,
            stateRef.current.pLocks[partId][curLock.stepIndex]
          )
        : baseVoiceParams;
      const nextVoiceParams = randomizeHumorParams(humorId, Math.random, currentVoiceParams);

      if (isPLockingStep && curLock) {
        setSeqState((prev) => {
          const nextRow = [...prev.pLocks[partId]];
          const existingLock = nextRow[curLock.stepIndex];
          const lockPatch = { ...nextVoiceParams };
          delete lockPatch.level;
          if (humorId === 'fmsynth' && existingLock?.pitch === undefined) {
            delete lockPatch.pitch;
          }
          nextRow[curLock.stepIndex] = {
            ...(existingLock ?? {}),
            ...lockPatch,
          };
          const nextSteps = prev.steps[partId][curLock.stepIndex]
            ? prev.steps
            : toggleStepInGrid(prev.steps, partId, curLock.stepIndex);
          return {
            ...prev,
            steps: nextSteps,
            pLocks: {
              ...prev.pLocks,
              [partId]: nextRow,
            },
          };
        });
        return;
      }

      if (autoRecordRef.current && isPlayingRef.current) {
        const barMs = bpmToBarDurationSec(stateRef.current.bpm) * 1000;
        const excludeKeys =
          humorId === 'fmsynth'
            ? ['level', 'pitch', 'resTune', 'resDetune', 'resDecay', 'resMix', 'resKeyTrack']
            : ['level', 'resTune', 'resDetune', 'resDecay', 'resMix', 'resKeyTrack'];
        registerPatchRecGestures(
          recActiveGesturesRef.current,
          partId,
          humorId,
          nextVoiceParams,
          performance.now(),
          Math.max(2500, barMs),
          excludeKeys
        );
      }

      if (humorId === 'kick' && nextVoiceParams.kickMode === 'tuned') {
        nextVoiceParams.tunedNote = snapMidiToScale(
          Number(nextVoiceParams.tunedNote ?? 36),
          fmScale,
          stateRef.current.scaleRoot,
          21,
          72
        );
      }
      if (engineRef.current) {
        engineRef.current.updateTrackResonator(partId, humorId, nextVoiceParams);
        engineRef.current.updateTrackChorus(partId, nextVoiceParams);
      }

      setSeqState((prev) => ({
        ...prev,
        params: {
          ...prev.params,
          [partId]: {
            ...prev.params[partId],
            [humorId]: nextVoiceParams,
          },
        },
      }));
    },
    [editMode]
  );

  const handleClearPart = useCallback(
    (partId: TrackId) => {
      for (const [mapKey, entry] of recActiveGesturesRef.current.entries()) {
        if (entry.trackId === partId) {
          recActiveGesturesRef.current.delete(mapKey);
        }
      }
      clearRecPitchPreview(partId);
      setSeqState((prev) => ({
        ...prev,
        steps: clearPartInGrid(prev.steps, partId),
        ratchets: clearPartRatchets(prev.ratchets, partId),
        conditions: clearPartConditions(prev.conditions, partId),
        pLocks: clearPartPLocks(prev.pLocks, partId),
        fmNotes: clearPartFmNotes(prev.fmNotes, partId),
      }));
      setPLockTarget((prev) => (prev && prev.partId === partId ? null : prev));
    },
    [clearRecPitchPreview]
  );

  const handleClearAll = useCallback(() => {
    recActiveGesturesRef.current.clear();
    clearRecPitchPreview();
    setSeqState((prev) => ({
      ...prev,
      steps: createEmptySteps(),
      ratchets: createEmptyRatchets(),
      conditions: createEmptyConditions(),
      pLocks: createEmptyPLocks(),
      fmNotes: createDefaultFmNoteLanes(),
    }));
    setPLockTarget(null);
  }, [clearRecPitchPreview]);

  const handleChangeMasterVolume = useCallback((vol: number) => {
    setSeqState((prev) => ({ ...prev, masterVolume: vol }));
    if (engineRef.current) {
      engineRef.current.setMasterVolume(vol);
    }
  }, []);

  const handleChangeBpm = useCallback(
    (nextOrUpdater: number | ((prev: number) => number)) => {
      setSeqState((prev) => {
        const rawNext =
          typeof nextOrUpdater === 'function' ? nextOrUpdater(prev.bpm) : nextOrUpdater;
        const clamped = clampBpm(rawNext);
        engineRef.current?.setBpm(clamped);
        if (loopTakesRef.current.length === 0 && loopPhaseRef.current === 'idle') {
          setLoopSessionMeta((prevMeta) =>
            createLoopSessionMeta({
              bpm: clamped,
              sessionCode: prevMeta.sessionCode,
            })
          );
        }
        if (clamped === prev.bpm) return prev;
        return { ...prev, bpm: clamped };
      });
    },
    []
  );

  const handleChangeSwing = useCallback((nextSwing: number) => {
    setSeqState((prev) => ({ ...prev, swing: clampSwing(nextSwing) }));
  }, []);

  const handleChangeTrackSwing = useCallback((partId: TrackId, nextSwing: number) => {
    const clamped = clampSwing(nextSwing);
    setSeqState((prev) => ({
      ...prev,
      trackSwings: {
        ...prev.trackSwings,
        [partId]: clamped,
      },
    }));
  }, []);

  const handleSelectPart = useCallback((partId: TrackId) => {
    setSeqState((prev) => ({ ...prev, selectedPart: partId }));
    arpTargetTrackRef.current = partId;
    setPLockTarget((prev) => (prev && prev.partId !== partId ? null : prev));
    if (stateRef.current.trackHumors[partId] !== 'fmsynth') {
      setRootEditMode(false);
    }
    if (isPlayingRef.current && stepReadoutRef.current) {
      const step = activePlayheadStepsRef.current[partId];
      stepReadoutRef.current.textContent =
        step >= 0 ? String(step + 1).padStart(2, '0') : '--';
    }
  }, []);

  const handleTogglePitchEditMode = useCallback(() => {
    setPLockTarget(null);
    setRootEditMode(false);
    setEditMode((prev) => (prev === 'pitch' ? 'step' : 'pitch'));
  }, []);

  const handleToggleRootEditMode = useCallback(() => {
    setRootEditMode((prev) => {
      const next = !prev;
      if (next) {
        setPLockTarget(null);
        clearRecPitchPreview();
        setEditMode((mode) => (mode === 'pitch' || mode === 'plock' ? 'step' : mode));
      }
      return next;
    });
  }, [clearRecPitchPreview]);

  const handleResetSynth = useCallback(() => {
    stopSequencer();
    recActiveGesturesRef.current.clear();
    clearRecPitchPreview();
    const fresh = createInitialSequencerState();
    prevBpmRef.current = fresh.bpm;
    prevSeqLengthRef.current = fresh.seqLength;
    prevStepCountsRef.current = { ...fresh.stepCounts };
    prevMasterStepCountRef.current = fresh.masterStepCount;
    activeStepMultipliersRef.current = { ...fresh.stepMultipliers };
    pendingStepMultipliersRef.current = {};
    pendingStepMultiplierLabelsRef.current = {};
    setPendingStepMultipliers({});
    setPendingStepMultiplierLabels({});
    partCursorsRef.current = {
      track1: { cycleStartBar: 0, cycleStepIndex: 0 },
      track2: { cycleStartBar: 0, cycleStepIndex: 0 },
      track3: { cycleStartBar: 0, cycleStepIndex: 0 },
      track4: { cycleStartBar: 0, cycleStepIndex: 0 },
    };
    masterCursorRef.current = { barIndex: 0, stepIndex: 0 };
    lastRawScheduledSecRef.current = {
      master: -Infinity,
      track1: -Infinity,
      track2: -Infinity,
      track3: -Infinity,
      track4: -Infinity,
    };
    lastQuantizedTriggerSecRef.current = {
      track1: -Infinity,
      track2: -Infinity,
      track3: -Infinity,
      track4: -Infinity,
    };

    setAutoRecord(false);
    setArpEnabled(false);
    setArpHold(false);
    setArpMode('up');
    setArpRate('1/16');
    setArpOctaves(1);
    setArpHeldNotes([]);
    setArpLatchedNotes([]);
    arpTargetTrackRef.current = 'track4';
    setPLockTarget(null);
    setEditMode('step');
    setRootEditMode(false);
    setActiveRibbonMidi(48);
    setActiveRatchet(2);
    setActiveCondition('75%');
    setFmScale('chrom');
    setRandomizeScope('pattern');
    setSeqState(fresh);
    setLoopStatusNotice(null);
    if (loopTakesRef.current.length === 0) {
      setLoopSessionMeta((prevMeta) =>
        createLoopSessionMeta({
          bpm: fresh.bpm,
          sessionCode: prevMeta.sessionCode,
        })
      );
    }

    if (engineRef.current) {
      engineRef.current.setBpm(fresh.bpm);
      engineRef.current.setTrackHumors(fresh.trackHumors);
      engineRef.current.setMasterVolume(fresh.masterVolume);
      engineRef.current.setAllChannelVolumes(fresh.mixerLevels);
      engineRef.current.setAllChannelPans?.(fresh.mixerPans);
      engineRef.current.setTrackAudibility(fresh.muted, fresh.soloed);
      const resetLineASec = computeReverbPreDelaySec({
        sync: fresh.masterFx.reverbPreDelaySync,
        freeMs: fresh.masterFx.reverbPreDelayMs,
        track: fresh.masterFx.reverbPreDelayTrack,
        stepDiv: fresh.masterFx.reverbPreDelayDiv,
        bpm: fresh.bpm,
        seqLength: fresh.seqLength,
        masterStepCount: fresh.masterStepCount,
        stepCounts: fresh.stepCounts,
      });
      const resetLineBSec = computeReverbPreDelaySec({
        sync: fresh.masterFx.reverbLineBSync,
        freeMs: fresh.masterFx.reverbLineBMs,
        track: fresh.masterFx.reverbLineBTrack,
        stepDiv: fresh.masterFx.reverbLineBDiv,
        bpm: fresh.bpm,
        seqLength: fresh.seqLength,
        masterStepCount: fresh.masterStepCount,
        stepCounts: fresh.stepCounts,
      });
      engineRef.current.setMasterFx(fresh.masterFx, resetLineASec, resetLineBSec);
      for (const trackId of TRACK_ORDER) {
        const h = fresh.trackHumors[trackId];
        engineRef.current.updateTrackResonator(trackId, h, fresh.params[trackId][h]);
        engineRef.current.updateTrackChorus(trackId, fresh.params[trackId][h]);
      }
    }
  }, [clearRecPitchPreview, stopSequencer]);

  const handleToggleLoopRecord = useCallback(async () => {
    if (activeLoopJobRef.current !== null || loopPhaseRef.current !== 'idle') {
      activeLoopJobRef.current = null;
      engineRef.current?.cancelLoopCapture();
      loopPhaseRef.current = 'idle';
      setLoopPhase('idle');
      setLoopStatusNotice('CANCELLED');
      setLoopProgress({
        currentBar: 0,
        totalBars: loopBarsRef.current,
        progressPercent: 0,
        waitRemainingSec: 0,
      });
      return;
    }

    const barsToRecord = clampLoopBars(loopBarsRef.current);
    const engine = getEngine();
    await engine.ensureLoopCaptureReady();

    // Guard against concurrent double-click while awaiting worklet setup
    if (activeLoopJobRef.current !== null || loopPhaseRef.current !== 'idle') {
      return;
    }

    const snap = stateRef.current;
    const seqLen = clampPartStepCount(snap.seqLength);
    const sampleRate = engine.getSampleRate();

    if (loopTakesRef.current.length === 0) {
      const prevMeta = loopSessionMetaRef.current;
      const lockedMeta = createLoopSessionMeta({
        bpm: snap.bpm,
        sessionCode: prevMeta.sessionCode,
      });
      loopSessionMetaRef.current = lockedMeta;
      setLoopSessionMeta(lockedMeta);
    }

    const wasPlaying = isPlayingRef.current;
    let barOriginSec = barOriginSecRef.current;
    if (!wasPlaying) {
      barOriginSec = startSequencer();
    }

    const currentTimeSec = engine.getCurrentTime();
    let windowResult;
    if (wasPlaying && !loopWaitNextBarRef.current) {
      const barDurSec = bpmToBarDurationSec(snap.bpm, seqLen);
      const totalDurationSec = barsToRecord * barDurSec;
      const startTimeSec = currentTimeSec + 0.02;
      const startFrame = Math.max(0, Math.round(startTimeSec * sampleRate));
      const totalFrames = Math.max(1, Math.round(totalDurationSec * sampleRate));
      const endFrame = startFrame + totalFrames;
      windowResult = {
        startBarIndex: 0,
        startTimeSec,
        endTimeSec: endFrame / sampleRate,
        barDurationSec: barDurSec,
        totalDurationSec,
        startFrame,
        endFrame,
        totalFrames,
      };
    } else {
      windowResult = computeLoopRecordingWindow({
        isPlaying: wasPlaying,
        currentTimeSec,
        barOriginSec,
        bpm: snap.bpm,
        seqLength: seqLen,
        bars: barsToRecord,
        sampleRate,
        minLeadSec: 0.045,
      });
    }

    const jobId = nextLoopJobIdRef.current++;
    activeLoopJobRef.current = {
      jobId,
      bars: barsToRecord,
      bpm: snap.bpm,
      seqLength: seqLen,
      startTimeSec: windowResult.startTimeSec,
      endTimeSec: windowResult.endTimeSec,
      barDurationSec: windowResult.barDurationSec,
    };

    loopPhaseRef.current = 'armed';
    setLoopPhase('armed');
    setLoopStatusNotice(null);
    setLoopProgress(
      computeLoopProgress({
        phase: 'armed',
        currentTimeSec,
        startTimeSec: windowResult.startTimeSec,
        endTimeSec: windowResult.endTimeSec,
        barDurationSec: windowResult.barDurationSec,
        bars: barsToRecord,
      })
    );

    engine.armLoopCapture(jobId, windowResult.startFrame, windowResult.endFrame);
  }, [getEngine, startSequencer]);

  const handleChangeLoopBars = useCallback(
    (nextOrUpdater: number | ((prev: number) => number)) => {
      setLoopBars((prev) => {
        const rawNext =
          typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
        const clamped = clampLoopBars(rawNext);
        if (loopPhaseRef.current === 'idle') {
          setLoopProgress({
            currentBar: 0,
            totalBars: clamped,
            progressPercent: 0,
            waitRemainingSec: 0,
          });
        }
        return clamped;
      });
    },
    []
  );

  const handleToggleLoopWaitNextBar = useCallback(() => {
    setLoopWaitNextBar((prev) => !prev);
  }, []);

  const handlePickLoopDirectory = useCallback(async () => {
    const res = await pickSessionRootDirectory();
    if (res.status === 'picked') {
      linkedRootDirRef.current = res.handle;
      setLinkedFolderName(res.handle.name);
      setLoopStatusNotice('DIR OK');
    } else if (res.status === 'unsupported') {
      setLoopStatusNotice('USE ZIP/DL');
    }
  }, []);

  const handleNewLoopSession = useCallback(() => {
    if (loopPhaseRef.current !== 'idle') return;
    for (const take of loopTakesRef.current) {
      URL.revokeObjectURL(take.wavUrl);
    }
    setLoopTakes([]);
    const freshMeta = createLoopSessionMeta({ bpm: stateRef.current.bpm });
    loopSessionMetaRef.current = freshMeta;
    setLoopSessionMeta(freshMeta);
    setLoopStatusNotice('NEW DIR');
  }, []);

  const handleToggleAutoDownloadLoop = useCallback(() => {
    setAutoDownloadLoop((prev) => !prev);
  }, []);

  const handleDownloadLoopTake = useCallback((takeId: string) => {
    const take = loopTakesRef.current.find((t) => t.id === takeId);
    if (!take) return;
    const copy = new Uint8Array(take.wavBytes.byteLength);
    copy.set(take.wavBytes);
    triggerBlobDownload(new Blob([copy.buffer], { type: 'audio/wav' }), take.fileName);
  }, []);

  const handleDownloadSessionZip = useCallback(() => {
    const takes = loopTakesRef.current;
    if (takes.length === 0) return;
    const meta = loopSessionMetaRef.current;
    const zipBytes = buildStoreZip(
      meta.folderName,
      takes.map((t) => ({
        fileName: t.fileName,
        data: t.wavBytes,
        modifiedAt: t.createdAt,
      }))
    );
    const copy = new Uint8Array(zipBytes.byteLength);
    copy.set(zipBytes);
    triggerBlobDownload(new Blob([copy.buffer], { type: 'application/zip' }), `${meta.folderName}.zip`);
    setLoopStatusNotice('ZIP OK');
  }, []);

  const handleDeleteLoopTake = useCallback((takeId: string) => {
    setLoopTakes((prev) => {
      const target = prev.find((t) => t.id === takeId);
      if (target) {
        URL.revokeObjectURL(target.wavUrl);
      }
      return prev.filter((t) => t.id !== takeId);
    });
  }, []);

  const getReductionDb = useCallback(() => {
    return engineRef.current ? engineRef.current.getCompressionReductionDb() : 0;
  }, []);

  const getSidechainDuckState = useCallback(() => {
    return engineRef.current
      ? engineRef.current.getSidechainDuckState()
      : { gain: 1, depth: 0, reductionDb: 0 };
  }, []);

  const jamSnapshot = useMemo(
    () => ({
      seqState,
      fmScale,
      randomizeScope,
      arp: {
        enabled: arpEnabled,
        hold: arpHold,
        mode: arpMode,
        rate: arpRate,
        octaves: arpOctaves,
        latchedNotes: arpLatchedNotes,
      },
      pendingStepMultipliers,
      pendingStepMultiplierLabels,
    }),
    [
      seqState,
      fmScale,
      randomizeScope,
      arpEnabled,
      arpHold,
      arpMode,
      arpRate,
      arpOctaves,
      arpLatchedNotes,
      pendingStepMultipliers,
      pendingStepMultiplierLabels,
    ]
  );

  const jamLink = useJamLink({
    snapshot: jamSnapshot,
    isPlaying,
    isLocalRecording: autoRecord,
    localRecordingTrack: seqState.selectedPart,
    getBarOriginSec: () => barOriginSecRef.current,
    getAudioTimeSec: () => engineRef.current?.getCurrentTime() ?? 0,
    ensureAudioUnlocked: () => {
      void getEngine();
    },
    setEngineRoomDelayMs: (delayMs) => {
      engineRef.current?.setRoomDelayMs?.(delayMs);
    },
    applyRemoteSnapshot: (next, changed) => {
      const mergedSeq: SequencerState = {
        ...next.seqState,
        selectedPart: stateRef.current.selectedPart,
      };
      stateRef.current = mergedSeq;
      setSeqState(mergedSeq);
      setFmScale(next.fmScale);
      setRandomizeScope(next.randomizeScope);
      setArpEnabled(next.arp.enabled);
      setArpHold(next.arp.hold);
      setArpMode(next.arp.mode);
      setArpRate(next.arp.rate);
      setArpOctaves(next.arp.octaves);
      setArpLatchedNotes(next.arp.latchedNotes);
      if (!isPlayingRef.current) {
        activeStepMultipliersRef.current = { ...mergedSeq.stepMultipliers };
      } else {
        // Also apply immediate 1.0x reset from peer if no pending multiplier is queued
        for (const tid of TRACK_ORDER) {
          if (
            next.pendingStepMultipliers[tid] === undefined &&
            Math.abs(mergedSeq.stepMultipliers[tid] - (activeStepMultipliersRef.current[tid] ?? 1)) >
              1e-4
          ) {
            activeStepMultipliersRef.current[tid] = mergedSeq.stepMultipliers[tid];
          }
        }
      }
      pendingStepMultipliersRef.current = { ...next.pendingStepMultipliers };
      pendingStepMultiplierLabelsRef.current = { ...(next.pendingStepMultiplierLabels ?? {}) };
      setPendingStepMultipliers(next.pendingStepMultipliers);
      setPendingStepMultiplierLabels(next.pendingStepMultiplierLabels ?? {});

      const eng = engineRef.current;
      if (eng) {
        if (changed.bpmChanged) eng.setBpm(mergedSeq.bpm);
        if (changed.humorsChanged) eng.setTrackHumors(mergedSeq.trackHumors);
        if (changed.mixerOrAudibilityChanged) {
          eng.setMasterVolume(mergedSeq.masterVolume);
          eng.setAllChannelVolumes(mergedSeq.mixerLevels);
          eng.setAllChannelPans?.(mergedSeq.mixerPans);
          eng.setTrackAudibility(mergedSeq.muted, mergedSeq.soloed);
        }
        for (const tid of changed.resOrChorusTracks) {
          const h = mergedSeq.trackHumors[tid];
          eng.updateTrackResonator(tid, h, mergedSeq.params[tid][h]);
          eng.updateTrackChorus(tid, mergedSeq.params[tid][h]);
        }
        if (changed.masterFxChanged) {
          const lineASec = computeReverbPreDelaySec({
            sync: mergedSeq.masterFx.reverbPreDelaySync,
            freeMs: mergedSeq.masterFx.reverbPreDelayMs,
            track: mergedSeq.masterFx.reverbPreDelayTrack,
            stepDiv: mergedSeq.masterFx.reverbPreDelayDiv,
            bpm: mergedSeq.bpm,
            seqLength: mergedSeq.seqLength,
            masterStepCount: mergedSeq.masterStepCount,
            stepCounts: mergedSeq.stepCounts,
          });
          const lineBSec = computeReverbPreDelaySec({
            sync: mergedSeq.masterFx.reverbLineBSync,
            freeMs: mergedSeq.masterFx.reverbLineBMs,
            track: mergedSeq.masterFx.reverbLineBTrack,
            stepDiv: mergedSeq.masterFx.reverbLineBDiv,
            bpm: mergedSeq.bpm,
            seqLength: mergedSeq.seqLength,
            masterStepCount: mergedSeq.masterStepCount,
            stepCounts: mergedSeq.stepCounts,
          });
          eng.setMasterFx(mergedSeq.masterFx, lineASec, lineBSec);
        }
      }
    },
    onRemoteStartSequencer: (epoch) => {
      startSequencer(epoch);
    },
    onRemoteStopSequencer: () => {
      stopSequencer();
    },
    onRemoteUpdateTransportPhase: ({ barOriginSec, bpm, seqLength }) => {
      const originJumpSec = Math.abs(barOriginSec - barOriginSecRef.current);
      barOriginSecRef.current = barOriginSec;
      prevBpmRef.current = bpm;
      prevSeqLengthRef.current = seqLength;
      // If reconnect or sync-mode switch jumped the master clock origin, snap cursors cleanly
      // to live time so missed cycles are skipped instead of burst-played
      if (isPlayingRef.current && originJumpSec > 0.04) {
        snapPlayCursorsToLiveClock();
      }
    },
    onRemoteTransportRequest: (playing) => {
      if (playing && !isPlayingRef.current) startSequencer();
      else if (!playing && isPlayingRef.current) stopSequencer();
    },
    onRemoteTriggerPart: (trackId, whenSec, overrideMidi, overrideParams) => {
      const eng = getEngine();
      const humorId = stateRef.current.trackHumors[trackId];
      const effectiveParams = resolveEffectiveStepParams(
        stateRef.current.params[trackId][humorId],
        overrideParams
      );
      eng.triggerPart(trackId, humorId, effectiveParams, whenSec, overrideMidi);
      triggerTrackPulse(trackId);
      if (!isPlayingRef.current) {
        setOscActivityUntilMs(performance.now() + 1600);
      }
    },
    onRemoteNoteOn: (trackId, midi, whenSec) => {
      if (arpConfigRef.current.enabled) {
        arpTargetTrackRef.current = trackId;
        setArpHeldNotes((prev) => (prev.includes(midi) ? prev : [...prev, midi]));
        return;
      }
      const eng = getEngine();
      const humorId = stateRef.current.trackHumors[trackId];
      const midiArg =
        humorId === 'fmsynth'
          ? computeStoredFmNoteForTargetMidi(
              midi,
              Number(stateRef.current.params[trackId].fmsynth.pitch ?? DEFAULT_FM_NOTE)
            )
          : midi;
      eng.triggerPart(
        trackId,
        humorId,
        stateRef.current.params[trackId][humorId],
        whenSec,
        midiArg
      );
      triggerTrackPulse(trackId);
      if (!isPlayingRef.current) {
        setOscActivityUntilMs(performance.now() + 1600);
      }
    },
    onRemoteNoteOff: (_trackId, midi) => {
      setArpHeldNotes((prev) => (prev.includes(midi) ? prev.filter((n) => n !== midi) : prev));
    },
  });
  jamLinkRef.current = jamLink;

  const activeHumorForSelected = seqState.trackHumors[seqState.selectedPart];

  const activeStepPLock =
    pLockTarget && pLockTarget.partId === seqState.selectedPart
      ? seqState.pLocks[seqState.selectedPart][pLockTarget.stepIndex]
      : null;

  const activeStepCondition: TrigCondition =
    pLockTarget && pLockTarget.partId === seqState.selectedPart
      ? seqState.conditions[seqState.selectedPart][pLockTarget.stepIndex] ?? '100%'
      : '100%';

  const activeStepRatchet =
    pLockTarget && pLockTarget.partId === seqState.selectedPart
      ? seqState.ratchets[seqState.selectedPart][pLockTarget.stepIndex] ?? 1
      : 1;

  const selectedStepFmNote =
    pLockTarget && pLockTarget.partId === seqState.selectedPart
      ? activeHumorForSelected === 'fmsynth'
        ? seqState.fmNotes[seqState.selectedPart][pLockTarget.stepIndex]
        : typeof activeStepPLock?.noteMidi === 'number'
          ? activeStepPLock.noteMidi
          : undefined
      : undefined;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncViewportScale = () => {
      setIsDesktopViewport(window.innerWidth >= 768);
      setViewportScale(computeChassisViewportScale(window.innerWidth, window.innerHeight));
    };
    syncViewportScale();
    window.addEventListener('resize', syncViewportScale);
    window.addEventListener('orientationchange', syncViewportScale);
    return () => {
      window.removeEventListener('resize', syncViewportScale);
      window.removeEventListener('orientationchange', syncViewportScale);
    };
  }, []);

  // Re-sync playhead DOM attributes once whenever returning to the mobile Sequencer page during playback
  useEffect(() => {
    if (!seqDeckVisible || !isPlayingRef.current) return;
    for (let i = 0; i < STEP_COUNT; i++) {
      masterStepButtonRefs.current[i]?.removeAttribute('data-playhead');
    }
    const curMaster = activeMasterPlayheadRef.current;
    if (curMaster >= 0) {
      masterStepButtonRefs.current[curMaster]?.setAttribute('data-playhead', 'true');
    }
    for (let t = 0; t < TRACK_ORDER.length; t++) {
      const tid = TRACK_ORDER[t];
      const buttons = stepButtonRefs.current[tid];
      for (let i = 0; i < STEP_COUNT; i++) {
        buttons[i]?.removeAttribute('data-playhead');
      }
      const curStep = activePlayheadStepsRef.current[tid];
      if (curStep >= 0) {
        buttons[curStep]?.setAttribute('data-playhead', 'true');
      }
    }
  }, [seqDeckVisible]);

  return (
    <div
      className={
        viewportScale.scaled
          ? 'h-screen h-dvh w-screen overflow-hidden temple-desktop flex items-center justify-center'
          : 'h-screen h-dvh w-screen overflow-hidden temple-desktop p-0 md:p-[2px] md:[@media(min-height:730px)]:p-[3px] flex items-stretch md:items-center justify-center'
      }
    >
      <main
        ref={mainRef}
        data-beat-pulse="false"
        data-viewport-scale={viewportScale.scale.toFixed(3)}
        style={
          viewportScale.scaled
            ? {
                width: viewportScale.baseWidth,
                height: viewportScale.baseHeight,
                transform: `scale(${viewportScale.scale})`,
                transformOrigin: 'center center',
                willChange: 'transform',
              }
            : undefined
        }
        className={
          viewportScale.scaled
            ? 'shrink-0 temple-chassis overflow-hidden flex flex-col'
            : 'w-full h-full temple-chassis border-0 md:border rounded-none md:rounded-[2px] overflow-hidden flex flex-col'
        }
      >
        <TransportBar
          isPlaying={isPlaying}
          autoRecord={autoRecord}
          bpm={seqState.bpm}
          swing={seqState.swing}
          trackSwings={seqState.trackSwings}
          masterVolume={seqState.masterVolume}
          trackHumors={seqState.trackHumors}
          stepReadoutRef={stepReadoutRef}
          isFullscreen={isFullscreen}
          hideFullscreenButton={!fullscreenSupported}
          tempoLocked={loopPhase === 'recording'}
          jamLinkSlot={<JamLinkToggle controller={jamLink} />}
          remoteControlHalos={jamLink.highlights.remoteControlHalos}
          loopRecorderSlot={
            <LoopRecorderBar
              phase={loopPhase}
              bars={loopBars}
              waitNextBar={loopWaitNextBar}
              progress={loopProgress}
              sessionMeta={loopSessionMeta}
              linkedFolderName={linkedFolderName}
              directoryPickerSupported={directoryPickerSupported}
              autoDownload={autoDownloadLoop}
              takes={loopTakes}
              statusNotice={loopStatusNotice}
              onToggleLoopRecord={handleToggleLoopRecord}
              onChangeBars={handleChangeLoopBars}
              onToggleWaitNextBar={handleToggleLoopWaitNextBar}
              onPickDirectory={handlePickLoopDirectory}
              onNewSession={handleNewLoopSession}
              onToggleAutoDownload={handleToggleAutoDownloadLoop}
              onDownloadTake={handleDownloadLoopTake}
              onDownloadSessionZip={handleDownloadSessionZip}
              onDeleteTake={handleDeleteLoopTake}
            />
          }
          onTogglePlay={handleTogglePlay}
          onToggleAutoRecord={handleToggleAutoRecord}
          onChangeBpm={handleChangeBpm}
          onChangeSwing={handleChangeSwing}
          onChangeTrackSwing={handleChangeTrackSwing}
          onChangeMasterVolume={handleChangeMasterVolume}
          onToggleFullscreen={handleToggleFullscreen}
          onResetSynth={handleResetSynth}
          onExitApp={handleExitApp}
        />

        {/* Persistent 3-Page No-Scroll Mobile Switcher (< md): keeps all 3 pages mounted to preserve step refs, canvas & audio */}
        <nav
          aria-label="Mobile Performance Page Switcher"
          data-testid="mobile-page-switcher"
          className="md:hidden shrink-0 px-1 py-[3px] bg-[#07090F] border-b border-[#262E42] grid grid-cols-3 gap-1"
        >
          <button
            type="button"
            onClick={() => setMobilePage('seq')}
            aria-pressed={mobilePage === 'seq'}
            data-testid="mobile-tab-seq"
            className={`temple-bevel-btn h-[30px] px-1.5 rounded-[2px] border font-mono-tabular text-[10px] font-extrabold uppercase flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              mobilePage === 'seq'
                ? 'bg-[#00D0FF] text-[#07090F] border-[#38BDF8]'
                : 'bg-[#141A28] text-[#94A3B8] border-[#262E42] hover:text-[#F1F5F9]'
            }`}
          >
            <span
              className="w-1.5 h-1.5 rounded-[1px] shrink-0"
              style={{ backgroundColor: mobilePage === 'seq' ? '#07090F' : '#10B981' }}
              aria-hidden="true"
            />
            <span>1 · SEQ</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePage('synth')}
            aria-pressed={mobilePage === 'synth'}
            data-testid="mobile-tab-synth"
            className={`temple-bevel-btn h-[30px] px-1.5 rounded-[2px] border font-mono-tabular text-[10px] font-extrabold uppercase flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              mobilePage === 'synth'
                ? 'bg-[#FF6200] text-[#07090F] border-[#FF8A3D]'
                : 'bg-[#141A28] text-[#94A3B8] border-[#262E42] hover:text-[#F1F5F9]'
            }`}
          >
            <span
              className="w-1.5 h-1.5 rounded-[1px] shrink-0"
              style={{ backgroundColor: mobilePage === 'synth' ? '#07090F' : '#FF6200' }}
              aria-hidden="true"
            />
            <span>2 · SYNTH</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePage('fx')}
            aria-pressed={mobilePage === 'fx'}
            data-testid="mobile-tab-fx"
            className={`temple-bevel-btn h-[30px] px-1.5 rounded-[2px] border font-mono-tabular text-[10px] font-extrabold uppercase flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              mobilePage === 'fx'
                ? 'bg-[#9D4EDD] text-[#07090F] border-[#C084FC]'
                : 'bg-[#141A28] text-[#94A3B8] border-[#262E42] hover:text-[#F1F5F9]'
            }`}
          >
            <span
              className="w-1.5 h-1.5 rounded-[1px] shrink-0"
              style={{ backgroundColor: mobilePage === 'fx' ? '#07090F' : '#9D4EDD' }}
              aria-hidden="true"
            />
            <span>3 · FX &amp; JAM</span>
          </button>
        </nav>

        <div className="px-1 py-[2px] md:[@media(min-height:730px)]:py-[3px] flex flex-col gap-[2px] md:[@media(min-height:730px)]:gap-1 flex-1 min-h-0 overflow-hidden">
          {/* Split Middle Deck: Voice Synth (Mobile Page 2 / Desktop Left) + Master Bus FX, Plate+Echo, Loop Record & Multiplayer (Mobile Page 3 / Desktop Right) */}
          <div
            data-testid="synth-fx-deck"
            className={`${
              mobilePage === 'synth' || mobilePage === 'fx' ? 'flex md:grid' : 'hidden md:grid'
            } flex-col flex-1 min-h-0 md:grid-cols-12 gap-[2px] md:[@media(min-height:730px)]:gap-1 items-stretch md:shrink-0 md:[@media(min-height:730px)]:flex-1 md:[@media(min-height:730px)]:min-h-[246px]`}
          >
            <div
              data-testid="mobile-page-synth"
              className={`${
                mobilePage === 'synth' ? 'flex' : 'hidden md:flex'
              } md:col-span-7 flex-col flex-1 min-h-0 overflow-y-auto md:overflow-visible`}
            >
              <PartSynthPanel
                selectedPart={seqState.selectedPart}
                trackHumors={seqState.trackHumors}
                params={seqState.params[seqState.selectedPart][activeHumorForSelected]}
                pLockMode={editMode === 'plock'}
                pLockTarget={pLockTarget}
                pLockParams={activeStepPLock}
                pLockCondition={activeStepCondition}
                pLockRatchet={activeStepRatchet}
                selectedStepFmNote={selectedStepFmNote}
                activeRibbonMidi={activeRibbonMidi}
                pitchEditMode={editMode === 'pitch'}
                rootEditMode={rootEditMode}
                recPitchPreview={recPitchPreview[seqState.selectedPart] ?? null}
                autoRecord={autoRecord}
                isPlaying={isPlaying}
                arpEnabled={arpEnabled}
                arpHold={arpHold}
                arpMode={arpMode}
                arpRate={arpRate}
                arpOctaves={arpOctaves}
                arpActiveNotes={mergeArpActiveNotes(arpHeldNotes, arpLatchedNotes, arpHold)}
                fmScale={fmScale}
                scaleRoot={seqState.scaleRoot}
                remoteActiveTrack={Boolean(
                  jamLink.highlights.remoteActiveTracks[seqState.selectedPart]
                )}
                localSoftLockedTrack={Boolean(
                  jamLink.highlights.localLockedTracks[seqState.selectedPart]
                )}
                remoteActiveMidi={
                  jamLink.highlights.remoteActiveMidi?.trackId === seqState.selectedPart
                    ? jamLink.highlights.remoteActiveMidi.midi
                    : null
                }
                remoteControlHalos={jamLink.highlights.remoteControlHalos}
                onSelectPart={handleSelectPart}
                onChangeTrackHumor={handleChangeTrackHumor}
                onChangeParam={handleChangeParam}
                onChangeRootTranspose={handleChangeRootTranspose}
                onTriggerPart={handleTriggerPart}
                onRandomizeHumorParams={handleRandomizeHumorParams}
                onPlayRibbonNote={handlePlayRibbonNote}
                onReleaseRibbonNote={handleReleaseRibbonNote}
                onSelectRibbonMidi={setActiveRibbonMidi}
                onTogglePitchEditMode={handleTogglePitchEditMode}
                onToggleRootEditMode={handleToggleRootEditMode}
                onToggleArpEnabled={handleToggleArpEnabled}
                onToggleArpHold={handleToggleArpHold}
                onCycleArpMode={handleCycleArpMode}
                onCycleArpRate={handleCycleArpRate}
                onToggleArpOctaves={handleToggleArpOctaves}
                onClearStepPLock={handleClearStepPLock}
                onUnlockStepParam={handleUnlockStepParam}
                onExitPLockMode={handleTogglePLockEditMode}
                onCyclePLockStepCondition={handleCyclePLockStepCondition}
                onCyclePLockStepRatchet={handleCycleStepRatchet}
                onResetPLockStepRatchet={handleResetStepRatchet}
              />
            </div>

            <div
              data-testid="mobile-page-fx"
              className={`${
                mobilePage === 'fx' ? 'flex' : 'hidden md:flex'
              } md:col-span-5 flex-col gap-1.5 md:gap-1 flex-1 min-h-0 overflow-y-auto md:overflow-visible`}
            >
              <MasterFxPanel
                masterFx={seqState.masterFx}
                analyser={analyser}
                isPlaying={isPlaying}
                isVisible={isDesktopViewport || mobilePage === 'fx'}
                activityUntilMs={oscActivityUntilMs}
                bpm={seqState.bpm}
                seqLength={seqState.seqLength}
                masterStepCount={seqState.masterStepCount}
                stepCounts={seqState.stepCounts}
                trackHumors={seqState.trackHumors}
                getReductionDb={getReductionDb}
                getSidechainDuckState={getSidechainDuckState}
                remoteControlHalos={jamLink.highlights.remoteControlHalos}
                onChangeMasterFx={handleChangeMasterFx}
              />

              {/* Mobile Page 3 Priority Performance Modules: Flex-Weighted Loop Record + Sleek Compact Multiplayer */}
              <LoopRecorderBar
                variant="mobile-card"
                phase={loopPhase}
                bars={loopBars}
                waitNextBar={loopWaitNextBar}
                progress={loopProgress}
                sessionMeta={loopSessionMeta}
                linkedFolderName={linkedFolderName}
                directoryPickerSupported={directoryPickerSupported}
                autoDownload={autoDownloadLoop}
                takes={loopTakes}
                statusNotice={loopStatusNotice}
                onToggleLoopRecord={handleToggleLoopRecord}
                onChangeBars={handleChangeLoopBars}
                onToggleWaitNextBar={handleToggleLoopWaitNextBar}
                onPickDirectory={handlePickLoopDirectory}
                onNewSession={handleNewLoopSession}
                onToggleAutoDownload={handleToggleAutoDownloadLoop}
                onDownloadTake={handleDownloadLoopTake}
                onDownloadSessionZip={handleDownloadSessionZip}
                onDeleteTake={handleDeleteLoopTake}
              />
              <JamLinkToggle controller={jamLink} variant="mobile-strip" />
            </div>
          </div>

          {/* Mobile Page 1 / Desktop Lower Deck: 4-Channel Mix Fader Strip + Step Sequencer */}
          <div
            data-testid="seq-mix-deck"
            className={`${
              mobilePage === 'seq' ? 'flex' : 'hidden md:flex'
            } flex-col gap-[2px] md:[@media(min-height:730px)]:gap-1 flex-1 min-h-0 overflow-y-auto md:overflow-visible`}
          >
            {/* Dedicated 4-Channel Mix Fader Strip Directly Above Sequencer */}
            <FourChannelMixer
              mixerLevels={seqState.mixerLevels}
              mixerPans={seqState.mixerPans}
              trackHumors={seqState.trackHumors}
              muted={seqState.muted}
              soloed={seqState.soloed}
              selectedPart={seqState.selectedPart}
              remoteControlHalos={jamLink.highlights.remoteControlHalos}
              registerSidechainMeterRef={registerSidechainMeterRef}
              onChangeChannelLevel={handleChangeChannelLevel}
              onChangeChannelPan={handleChangeChannelPan}
              onSelectPart={handleSelectPart}
            />

            <StepSequencerGrid
              steps={seqState.steps}
              stepCounts={seqState.stepCounts}
              stepMultipliers={seqState.stepMultipliers}
              stepMultiplierLabels={seqState.stepMultiplierLabels}
              pendingStepMultipliers={pendingStepMultipliers}
              pendingStepMultiplierLabels={pendingStepMultiplierLabels}
              ratchets={seqState.ratchets}
              conditions={seqState.conditions}
              pLocks={seqState.pLocks}
              fmNotes={seqState.fmNotes}
              params={seqState.params}
              trackHumors={seqState.trackHumors}
              masterTarget={seqState.masterTarget}
              seqLength={seqState.seqLength}
              tempoLocked={loopPhase === 'recording'}
              masterStepCount={seqState.masterStepCount}
              masterSteps={seqState.masterSteps}
              quantizeGrid={seqState.quantizeGrid}
              quantize={seqState.quantize}
              selectedPart={seqState.selectedPart}
              muted={seqState.muted}
              soloed={seqState.soloed}
              editMode={editMode}
              activeRatchet={activeRatchet}
              activeCondition={activeCondition}
              activeRibbonMidi={activeRibbonMidi}
              fmScale={fmScale}
              scaleRoot={seqState.scaleRoot}
              randomizeScope={randomizeScope}
              pLockTarget={pLockTarget}
              remoteActiveTracks={jamLink.highlights.remoteActiveTracks}
              localLockedTracks={jamLink.highlights.localLockedTracks}
              remoteActiveSteps={jamLink.highlights.remoteActiveSteps}
              remoteStepOrigins={jamLink.highlights.remoteStepOrigins}
              registerTrackPulseRef={registerTrackPulseRef}
              registerStepButtonRef={registerStepButtonRef}
              registerMasterStepButtonRef={registerMasterStepButtonRef}
              onSelectPart={handleSelectPart}
              onChangeTrackHumor={handleChangeTrackHumor}
              onToggleStep={handleToggleStep}
              onPaintTrackStepRange={handlePaintTrackStepRange}
              onCycleStepRatchet={handleCycleStepRatchet}
              onChangePartStepCount={handleChangePartStepCount}
              onChangeTrackMultiplier={handleChangeTrackMultiplier}
              onResetTrackTiming={handleResetTrackTiming}
              onChangeTrackQuantize={handleChangeTrackQuantize}
              onChangeMasterTarget={handleChangeMasterTarget}
              onChangeSeqLength={handleChangeSeqLength}
              onChangeMasterStepCount={handleChangeMasterStepCount}
              onChangeQuantizeGrid={handleChangeQuantizeGrid}
              onToggleMasterStep={handleToggleMasterStep}
              onPaintMasterStepRange={handlePaintMasterStepRange}
              onResetMasterSteps={handleResetMasterSteps}
              onSelectMasterAsTarget={handleSelectMasterAsTarget}
              onToggleRatchetEditMode={handleToggleRatchetEditMode}
              onSelectActiveRatchet={handleSelectActiveRatchet}
              onToggleConditionEditMode={handleToggleConditionEditMode}
              onCycleActiveCondition={handleCycleActiveCondition}
              onTogglePLockEditMode={handleTogglePLockEditMode}
              onCycleFmScale={handleCycleFmScale}
              onCycleScaleRoot={handleCycleScaleRoot}
              onCycleRandomizeScope={handleCycleRandomizeScope}
              onToggleMute={handleToggleMute}
              onToggleSolo={handleToggleSolo}
              onRandomizePart={handleRandomizePart}
              onRandomizeAll={handleRandomizeAll}
              onClearPart={handleClearPart}
              onClearAll={handleClearAll}
            />
          </div>
        </div>

        {/* Apple Pro Dark Status Bar + Changelog / Roadmap */}
        <footer
          aria-label="Synth Console Status"
          data-testid="tty-status-bar"
          className="shrink-0 bg-[#0A0E17] border-t border-[#262E42] px-2 py-[2px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-1 text-[9px] font-mono-tabular leading-tight rounded-none"
        >
          <div className="flex items-center gap-1 min-w-0 flex-wrap sm:flex-nowrap">
            <span
              className={`win95-status-pane px-1.5 py-[1px] font-bold whitespace-nowrap ${
                isPlaying ? 'text-[#10B981] border-[#10B981]/45' : 'text-[#94A3B8]'
              }`}
            >
              {isPlaying ? 'RUN' : 'HALT'}
            </span>
            <span className="win95-status-pane px-1.5 py-[1px] font-semibold text-[#F1F5F9] whitespace-nowrap truncate max-w-[205px] sm:max-w-none">
              T{TRACK_ORDER.indexOf(seqState.selectedPart) + 1} · {HUMOR_DEFINITIONS[activeHumorForSelected].shortName} · {editMode.toUpperCase()} · {getRandomizeScopeShortLabel(randomizeScope)}/{getScaleRootLabel(seqState.scaleRoot)}·{getFmRandomScaleShortLabel(fmScale)}
              {autoRecord && <span className="text-[#FF6200] font-bold"> · REC</span>}
              {arpEnabled && <span className="text-[#00D0FF] font-bold"> · ARP</span>}
            </span>
            <button
              type="button"
              onClick={() => setChangelogModalOpen(true)}
              data-testid="changelog-open-btn"
              aria-label="Open changelog, roadmap, and architecture docs"
              className="win95-status-pane px-1.5 py-[1px] text-[#C084FC] hover:text-[#F1F5F9] hover:bg-[#161B29] font-bold whitespace-nowrap cursor-pointer"
            >
              {APP_VERSION} · LOG
            </button>
            <OfflineIndicator />
          </div>
          <span className="win95-status-pane px-1.5 py-[1px] text-[#94A3B8] font-medium hidden sm:inline whitespace-nowrap">
            Space Play/Stop · Drag Paint Steps · Right-Click Ratchet
          </span>
        </footer>
      </main>

      <ChangelogRoadmapModal
        open={changelogModalOpen}
        onClose={() => setChangelogModalOpen(false)}
      />

      {/* Mobile Phone Portrait-Only Guard (CSS-only: displays ONLY on landscape phones max-height: 500px; tablets & desktops unaffected) */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Rotate device to portrait"
        data-testid="mobile-landscape-guard"
        className="mobile-landscape-guard fixed inset-0 z-[100] bg-[#07090F]/95 items-center justify-center p-6 text-center"
      >
        <div className="border border-[#262E42] bg-[#0F131E] px-6 py-5 max-w-xs w-full flex flex-col items-center gap-3 rounded-none">
          <div className="w-10 h-10 border border-[#00D0FF] bg-[#07090F] flex items-center justify-center text-[#00D0FF] font-mono-tabular text-lg font-extrabold">
            ⟳
          </div>
          <div className="font-mono-tabular text-[13px] font-extrabold uppercase tracking-wider text-[#F1F5F9]">
            ROTATE TO PORTRAIT
          </div>
          <p className="font-mono-tabular text-[11px] text-[#94A3B8] leading-relaxed">
            Kami Block mobile performance deck is locked to portrait mode for full pad, keyboard, and FX control.
          </p>
        </div>
      </div>

      {exitFallbackNotice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Session halted"
          data-testid="exit-fallback-notice"
          className="fixed inset-0 z-50 bg-[#080A10]/80 backdrop-blur-[4px] flex items-center justify-center p-4"
        >
          <div className="temple-window max-w-xs w-full p-3 flex flex-col gap-2.5 border border-[#FF6B00]/70">
            <div className="flex items-center justify-between border-b border-[#222638] pb-1.5">
              <span className="font-mono-tabular text-[11px] font-extrabold uppercase tracking-wider text-[#fb923c]">
                AUDIO HALTED · READY TO CLOSE
              </span>
            </div>
            <p className="font-mono-tabular text-[10.5px] text-[#d8dde8] leading-relaxed">
              Sequencer stopped and audio engine suspended. Browser security prevents tabs from closing themselves automatically—you may safely close this tab now.
            </p>
            <div className="flex items-center justify-end gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setExitFallbackNotice(false)}
                data-testid="exit-fallback-dismiss-btn"
                className="temple-bevel-btn h-7 px-3 rounded-[2px] border border-[#22d3ee] bg-[#0e1929] hover:bg-[#132238] text-[#22d3ee] font-mono-tabular text-[10px] font-extrabold uppercase cursor-pointer"
              >
                Resume Session
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
