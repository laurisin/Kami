import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyJamDeltaOps,
  BoundedAsyncActionQueue,
  buildJamIceServers,
  chunkDeltaOps,
  clampRoomDelayMs,
  classifyLatencyQuality,
  ClockSyncFilter,
  cloneJamSyncSnapshot,
  computeNext16thGridSnapTimeSec,
  computeNtpSample,
  computePhaseAlignedBarStart,
  computeReconnectBackoffMs,
  computeRemoteEventScheduleSec,
  computeSameRoomStartEpoch,
  computeStateDigest,
  CONTINUOUS_THROTTLE_MS,
  DialOwnershipTracker,
  diffJamStateToOps,
  evaluateHeartbeatHealth,
  filterIncomingOpsWithRecLock,
  filterOpsForSyncMode,
  formatJamLatencyBadge,
  getDialKeyForOp,
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_MISS_THRESHOLD,
  isSignificantFloatChange,
  JAM_FAST_CHANNEL_INIT,
  JAM_RELIABLE_CHANNEL_OPTIONS,
  JamDeltaOp,
  JamSyncSnapshot,
  MAX_DELTA_PACKET_BYTES,
  MAX_INBOUND_QUEUE,
  RECONNECT_WINDOW_MS,
  REMOTE_HALO_TTL_MS,
  remoteMsToLocalMs,
  remoteOriginMsToAudioSec,
  RemoteParamSmoother,
  resolveP2RoomDelayAdjustment,
  SAME_ROOM_LAUNCH_OFFSET_MS,
  sanitizeJamPacket,
  shouldSyncMusicalContent,
} from './jamLink';
import { createInitialSequencerState } from '../audio/sequencerLogic';

function makeSnapshot(): JamSyncSnapshot {
  return {
    seqState: createInitialSequencerState(),
    fmScale: 'chrom',
    randomizeScope: 'pattern',
    arp: {
      enabled: false,
      hold: false,
      mode: 'up',
      rate: '1/16',
      octaves: 1,
      latchedNotes: [],
    },
    pendingStepMultipliers: {},
  };
}

test('WebRTC ICE & DataChannel configuration uses Google STUN + optional TURN and dual ordered/unordered channels', () => {
  const defaultIce = buildJamIceServers();
  const urls = defaultIce.map((s) => s.urls);
  assert.ok(urls.includes('stun:stun.l.google.com:19302'));
  assert.ok(urls.includes('stun:stun1.l.google.com:19302'));

  const withTurn = buildJamIceServers([
    { urls: 'turn:relay.example.net:3478', username: 'u', credential: 'p' },
  ]);
  assert.equal(withTurn.length, defaultIce.length + 1);

  assert.equal(JAM_FAST_CHANNEL_INIT.ordered, false);
  assert.equal(JAM_FAST_CHANNEL_INIT.maxRetransmits, 0);
  assert.equal(JAM_RELIABLE_CHANNEL_OPTIONS.reliable, true);
});

test('NTP clock offset, drift skew, and latency quality thresholds classify <100ms, 100-250ms, and drops', () => {
  const sample1 = computeNtpSample(1000, 50072, 50074, 1146);
  assert.equal(sample1.rttMs, 144);
  assert.equal(sample1.offsetMs, 49000);
  assert.equal(remoteMsToLocalMs(50500, sample1.offsetMs), 1500);

  const filter = new ClockSyncFilter(10);
  filter.push(sample1);
  filter.push(computeNtpSample(2000, 51072, 51073, 2321));
  const est = filter.push(computeNtpSample(3000, 52071, 52072, 3143));
  assert.equal(est.rttMs, 142);
  assert.ok(Math.abs(est.offsetMs - 49000) < 2);

  const diag = filter.getDiagnostics(false);
  assert.equal(diag.quality, 'fair');
  assert.equal(classifyLatencyQuality(65, false), 'good');
  assert.equal(classifyLatencyQuality(160, false), 'fair');
  assert.equal(classifyLatencyQuality(290, false), 'dropped');
  assert.equal(classifyLatencyQuality(45, true), 'dropped');
});

test('remoteOriginMsToAudioSec and computePhaseAlignedBarStart lock P2 onto next bar downbeat when P1 is mid-bar', () => {
  const rawOriginSec = remoteOriginMsToAudioSec({
    remoteOriginPerfMs: 48800,
    offsetRemoteMinusLocalMs: 49000,
    localPerfNowMs: 1000,
    localAudioTimeSec: 10.0,
  });
  assert.ok(Math.abs(rawOriginSec - 8.8) < 1e-6);

  const downbeatStart = computePhaseAlignedBarStart({
    currentTimeSec: 10.0,
    rawOriginSec,
    barDurSec: 2.0,
    lockToNextDownbeat: true,
  });
  assert.equal(downbeatStart.barOriginSec, rawOriginSec);
  assert.equal(downbeatStart.startBarIndex, 1);
  assert.ok(Math.abs(downbeatStart.barOriginSec + downbeatStart.startBarIndex * 2.0 - 10.8) < 1e-6);
});

test('computeNext16thGridSnapTimeSec and computeRemoteEventScheduleSec support Sync Play and jitter-buffered triggers', () => {
  const snapped = computeNext16thGridSnapTimeSec({
    currentTimeSec: 4.19,
    barOriginSec: 4.0,
    bpm: 120,
    minLeadSec: 0.008,
  });
  assert.ok(Math.abs(snapped - 4.25) < 1e-6);

  const syncPlayWhen = computeRemoteEventScheduleSec({
    syncPlay: true,
    isPlaying: true,
    remoteEventTsMs: 51000,
    offsetRemoteMinusLocalMs: 49000,
    ntpReady: true,
    localPerfNowMs: 2005,
    localAudioTimeSec: 4.19,
    barOriginSec: 4.0,
    bpm: 120,
  });
  assert.ok(syncPlayWhen !== undefined && Math.abs(syncPlayWhen - 4.25) < 1e-6);

  const liveWhen = computeRemoteEventScheduleSec({
    syncPlay: false,
    isPlaying: true,
    remoteEventTsMs: 51000,
    offsetRemoteMinusLocalMs: 49000,
    ntpReady: true,
    localPerfNowMs: 2005,
    localAudioTimeSec: 4.19,
    barOriginSec: 4.0,
    bpm: 120,
  });
  assert.ok(liveWhen !== undefined && liveWhen >= 4.194 && liveWhen <= 4.265);
});

test('diffJamStateToOps produces <150B compact tuple packets, isolates selectedPart, and round-trips cleanly', () => {
  const a = makeSnapshot();
  const b = makeSnapshot();

  // Local track focus change should NEVER transmit to partner
  b.seqState.selectedPart = 'track4';
  assert.deepEqual(diffJamStateToOps(a, b), []);

  // Step toggle, kick tuned mode, chorus, Plate+Echo mix, SC PUMP T1, multiplier, multi-key P-lock, arp hold
  b.seqState.steps.track1[4] = true;
  b.seqState.params.track1.kick.kickMode = 'tuned';
  b.seqState.params.track1.kick.tunedNote = 43;
  b.seqState.params.track4.fmsynth.chorusMode = '2';
  b.seqState.masterFx.scPump = 42;
  b.seqState.masterFx.reverbMix = 28;
  b.seqState.stepMultipliers.track3 = 2.5;
  b.seqState.pLocks.track4[2] = { cutoff: 1850, res: 0.42, modIndex: 3.1 };
  b.arp.enabled = true;
  b.arp.hold = true;
  b.arp.latchedNotes = [48, 55, 60];

  const ops = diffJamStateToOps(a, b);
  assert.ok(ops.some((op) => op[0] === 'step' && op[1] === 0 && op[2] === 4 && op[3] === 1));
  assert.ok(ops.some((op) => op[0] === 'mult' && op[1] === 'track3' && op[2] === 2.5));
  assert.ok(ops.some((op) => op[0] === 'param' && op[1] === 'track4' && op[3] === 'chorusMode'));

  const chunks = chunkDeltaOps(ops, 144, 'p1');
  assert.ok(chunks.length >= 1);
  for (const chunk of chunks) {
    const bytes = JSON.stringify({ t: 'd', o: 'p1', ops: chunk }).length;
    assert.ok(bytes < 150, `Expected packet < 150 bytes, got ${bytes}`);
  }

  let rehydrated = a;
  for (const chunk of chunks) {
    rehydrated = applyJamDeltaOps(rehydrated, chunk);
  }
  rehydrated.seqState.selectedPart = b.seqState.selectedPart;
  assert.deepEqual(diffJamStateToOps(rehydrated, b), []);
});

test('DialOwnershipTracker enforces 2s soft-ownership on same dial without blocking independent tracks', () => {
  const tracker = new DialOwnershipTracker(2000);
  tracker.touchLocal('param:track1:kick:cutoff', 'track1', 1000);

  // Same dial locked locally at t=1500ms, unlocked at t=3001ms
  assert.equal(tracker.isLockedLocally('param:track1:kick:cutoff', 1500), true);
  assert.equal(tracker.isLockedLocally('param:track1:kick:cutoff', 3001), false);

  // Different track or dial stays open for non-destructive multi-tracking
  const t4Dial = getDialKeyForOp(['param', 'track4', 'fmsynth', 'cutoff', 1200]);
  assert.ok(t4Dial);
  assert.equal(tracker.isLockedLocally(t4Dial.dialKey, 1500), false);

  // Step toggles have no dial lock conflict
  assert.equal(getDialKeyForOp(['step', 0, 4, 1, 0]), null);
});

test('RemoteParamSmoother interpolates continuous values smoothly within 0.02s-0.05s time constant', () => {
  const smoother = new RemoteParamSmoother(0.032);
  smoother.setTarget('param:track4:fmsynth:cutoff', 400, 2400);

  const step1 = smoother.step(0.016);
  const v1 = step1.get('param:track4:fmsynth:cutoff');
  assert.ok(v1 !== undefined && v1 > 400 && v1 < 2400);

  let latest = v1;
  for (let i = 0; i < 15; i++) {
    const res = smoother.step(0.016);
    const val = res.get('param:track4:fmsynth:cutoff');
    if (val !== undefined) latest = val;
  }
  assert.ok(Math.abs((latest ?? 0) - 2400) < 5);
});

test('sanitizeJamPacket handles compact note tuples, roll calls, rejects removed Theremin packets, and enforces prototype/range guards', () => {
  assert.equal(sanitizeJamPacket(null), null);
  assert.equal(sanitizeJamPacket({ t: 'unknown' }), null);

  // Removed Theremin packet kinds must be cleanly rejected
  assert.equal(sanitizeJamPacket({ t: 'l', o: 'p1', ts: 5000, ku: [60, 261.63, 2400, 3.1, 2.2, 18, 0.7, 0.12, 0.35, 0.4] }), null);
  assert.equal(sanitizeJamPacket({ t: 'l', k: 'ku', p: { midi: 60 } }), null);
  assert.equal(sanitizeJamPacket({ t: 'l', k: 'ks' }), null);

  const noteTuplePkt = sanitizeJamPacket({
    t: 'l',
    o: 'p2',
    ts: 5000,
    n: ['note', 'track4', 64, 100, 0],
  });
  assert.ok(noteTuplePkt && noteTuplePkt.t === 'l' && noteTuplePkt.k === 'no' && noteTuplePkt.m === 64);

  const rcPkt = sanitizeJamPacket({ t: 'rc', id: 12, o: 'p1', ts: 9000 });
  assert.ok(rcPkt && rcPkt.t === 'rc' && rcPkt.id === 12);

  const validTrig = sanitizeJamPacket({
    t: 'l',
    o: 'p1',
    k: 'tg',
    tr: 'track2',
    m: 64.4,
    p: { pitch: 220, __proto__: { hacked: 1 } },
  });
  assert.ok(validTrig && validTrig.t === 'l' && validTrig.k === 'tg');
  if (validTrig && validTrig.t === 'l' && validTrig.k === 'tg') {
    assert.equal(validTrig.m, 64);
    assert.equal(Object.prototype.hasOwnProperty.call(validTrig.p ?? {}, '__proto__'), false);
  }

  const base = makeSnapshot();
  const nastyOps: JamDeltaOp[] = [
    ['bpm', 9999],
    ['swg', -500],
    ['ml', 'track1', 250],
    ['mult', 'track2', 99, null],
  ];
  const clamped = applyJamDeltaOps(base, nastyOps);
  assert.equal(clamped.seqState.bpm, 333);
  assert.equal(clamped.seqState.swing, -50);
  assert.equal(clamped.seqState.mixerLevels.track1, 100);
  assert.equal(clamped.seqState.stepMultipliers.track2, 16);
});

test('mixerPans (mpan) deltas round-trip, clamp to [-100, 100], and map to dial ownership keys', () => {
  const a = makeSnapshot();
  const b = makeSnapshot();
  b.seqState.mixerPans.track1 = -65;
  b.seqState.mixerPans.track4 = 42;

  const ops = diffJamStateToOps(a, b);
  assert.ok(ops.some((op) => op[0] === 'mpan' && op[1] === 'track1' && op[2] === -65));
  assert.ok(ops.some((op) => op[0] === 'mpan' && op[1] === 'track4' && op[2] === 42));
  assert.deepEqual(getDialKeyForOp(['mpan', 'track1', -65]), {
    dialKey: 'mpan:track1',
    trackId: 'track1',
  });

  const applied = applyJamDeltaOps(a, [
    ['mpan', 'track1', -250],
    ['mpan', 'track4', 42],
  ]);
  assert.equal(applied.seqState.mixerPans.track1, -100);
  assert.equal(applied.seqState.mixerPans.track4, 42);
});

test('SYNC TIME mode isolates tempo & bar length while suppressing patterns, mixer, pan, and FX deltas', () => {
  assert.equal(shouldSyncMusicalContent('standard'), true);
  assert.equal(shouldSyncMusicalContent('same_room'), true);
  assert.equal(shouldSyncMusicalContent('sync_time'), false);

  const ops: JamDeltaOp[] = [
    ['bpm', 132],
    ['sl', 12],
    ['step', 0, 4, 1, 0],
    ['ml', 'track1', 64],
    ['mpan', 'track2', -35],
    ['fx', 'reverbMix', 45],
    ['param', 'track4', 'fmsynth', 'cutoff', 2400],
  ];
  const isolated = filterOpsForSyncMode(ops, 'sync_time');
  assert.deepEqual(isolated, [
    ['bpm', 132],
    ['sl', 12],
  ]);
  assert.equal(filterOpsForSyncMode(ops, 'standard').length, ops.length);
});

test('SAME ROOM predictive +100ms launch epoch & -50..+50ms Room Delay adjustment calibrate P2 playback', () => {
  assert.equal(SAME_ROOM_LAUNCH_OFFSET_MS, 100);
  assert.equal(clampRoomDelayMs(-120), -50);
  assert.equal(clampRoomDelayMs(120), 50);

  const epoch = computeSameRoomStartEpoch({
    nowPerfMs: 10000,
    audioTimeSec: 25.5,
  });
  assert.equal(epoch.barOriginPerfMs, 10100);
  assert.ok(Math.abs(epoch.barOriginAudioSec - 25.6) < 1e-9);

  // Positive delay routes through P2 AudioContext DelayNode; negative delay advances scheduler
  assert.deepEqual(resolveP2RoomDelayAdjustment(18), { engineDelayMs: 18, schedulerOffsetSec: 0 });
  assert.deepEqual(resolveP2RoomDelayAdjustment(-12), {
    engineDelayMs: 0,
    schedulerOffsetSec: -0.012,
  });

  const rdelPkt = sanitizeJamPacket({ t: 'rdel', o: 'p1', roomDelayMs: 120 });
  assert.deepEqual(rdelPkt, { t: 'rdel', o: 'p1', roomDelayMs: 50 });
  assert.equal(sanitizeJamPacket({ t: 'rdel', o: 'p1', roomDelayMs: Number.NaN }), null);
});

test('Track-level REC locking blocks peer step/note/P-lock writes on locked track while validating lt & cs packets', () => {
  const locked = { track4: true };
  const incoming: JamDeltaOp[] = [
    ['step', 3, 2, 1, 0], // track4 blocked
    ['fn', 'track4', 2, 60], // track4 blocked
    ['plk', 'track4', 2, 'cutoff', 1800], // track4 blocked
    ['step', 0, 2, 1, 0], // track1 allowed
    ['ml', 'track4', 75], // non-step mix allowed
  ];
  const filtered = filterIncomingOpsWithRecLock(incoming, locked);
  assert.deepEqual(filtered, [
    ['step', 0, 2, 1, 0],
    ['ml', 'track4', 75],
  ]);

  const ltPkt = sanitizeJamPacket({ t: 'lt', o: 'p1', op: ['lockTrack', 3] });
  assert.ok(ltPkt && ltPkt.t === 'lt' && ltPkt.op[0] === 'lockTrack' && ltPkt.op[1] === 3);

  const csPkt = sanitizeJamPacket({
    t: 'cs',
    o: 'p1',
    op: ['captureStep', 3, 5, { active: true, fmNote: 12, pLock: { cutoff: 2200, __proto__: { x: 1 } } }],
  });
  assert.ok(csPkt && csPkt.t === 'cs' && csPkt.op[2] === 5 && csPkt.op[3].fmNote === 12);
  if (csPkt && csPkt.t === 'cs') {
    assert.equal(Object.prototype.hasOwnProperty.call(csPkt.op[3].pLock ?? {}, '__proto__'), false);
  }
});

test('40Hz throttle, 0.01 micro-jitter suppression, and BoundedAsyncActionQueue prevent mobile channel saturation', () => {
  assert.equal(CONTINUOUS_THROTTLE_MS, 25);
  assert.equal(isSignificantFloatChange(0.5, 0.505), false);
  assert.equal(isSignificantFloatChange(0.5, 0.52), true);
  assert.equal(isSignificantFloatChange(0.004, 0), true); // Snap to zero always propagates

  const a = makeSnapshot();
  const b = makeSnapshot();
  const baseRes = Number(a.seqState.params.track3.hihat.resonance);
  b.seqState.params.track3.hihat.resonance = baseRes + 0.005;
  assert.deepEqual(diffJamStateToOps(a, b), []);
  b.seqState.params.track3.hihat.resonance = baseRes + 0.05;
  assert.equal(diffJamStateToOps(a, b).length, 1);

  const queue = new BoundedAsyncActionQueue<number>(Math.min(8, MAX_INBOUND_QUEUE));
  for (let i = 1; i <= 12; i++) queue.enqueue(i);
  assert.equal(queue.size(), 8);
  assert.deepEqual(queue.drain(), [5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(queue.size(), 0);
});

test('v3.5 heartbeat watchdog enters reconnecting after 3 missed beats (3.6s), spares hidden tabs, and honors 12s window', () => {
  assert.equal(HEARTBEAT_INTERVAL_MS, 1200);
  assert.equal(HEARTBEAT_MISS_THRESHOLD, 3);
  assert.equal(RECONNECT_WINDOW_MS, 12000);
  assert.equal(REMOTE_HALO_TTL_MS, 1200);

  // 2 missed beats (2.4s) -> stays healthy
  const ok = evaluateHeartbeatHealth({
    nowMs: 12400,
    lastRxMs: 10000,
    reconnectStartedAtMs: null,
    isHidden: false,
  });
  assert.equal(ok.shouldEnterReconnecting, false);
  assert.equal(ok.shouldRestartIce, false);
  assert.equal(ok.timedOut, false);
  assert.equal(ok.missedBeats, 2);

  // 3 missed beats (3.6s) -> triggers reconnecting + ICE restart
  const drop = evaluateHeartbeatHealth({
    nowMs: 13600,
    lastRxMs: 10000,
    reconnectStartedAtMs: null,
    isHidden: false,
  });
  assert.equal(drop.shouldEnterReconnecting, true);
  assert.equal(drop.shouldRestartIce, true);
  assert.equal(drop.timedOut, false);
  assert.equal(drop.missedBeats, 3);

  // Backgrounded/sleeping tab never falsely drops peer slot
  const hidden = evaluateHeartbeatHealth({
    nowMs: 50000,
    lastRxMs: 10000,
    reconnectStartedAtMs: null,
    isHidden: true,
  });
  assert.equal(hidden.shouldEnterReconnecting, false);
  assert.equal(hidden.timedOut, false);

  // 12s recovery window expiration
  const expired = evaluateHeartbeatHealth({
    nowMs: 26000,
    lastRxMs: 10000,
    reconnectStartedAtMs: 13600,
    isHidden: false,
  });
  assert.equal(expired.shouldEnterReconnecting, true);
  assert.equal(expired.timedOut, true);
});

test('v3.4 computeStateDigest detects parameter/step/mixer/BD-mode/Chorus mutations and reSync/hb/wake packets sanitize cleanly', () => {
  const base = makeSnapshot();
  const digestA = computeStateDigest(base);
  const digestA2 = computeStateDigest(makeSnapshot());
  assert.equal(digestA, digestA2);

  // Local selectedPart should not alter collaborative state digest
  const localFocus = makeSnapshot();
  localFocus.seqState.selectedPart = 'track4';
  assert.equal(computeStateDigest(localFocus), digestA);

  // Musical changes alter digest
  const mutated = makeSnapshot();
  mutated.seqState.params.track1.kick.kickMode = 'tuned';
  mutated.seqState.params.track4.fmsynth.chorusMode = '3';
  mutated.seqState.mixerPans.track2 = -45;
  const digestB = computeStateDigest(mutated);
  assert.notEqual(digestA, digestB);

  const hbPkt = sanitizeJamPacket({ t: 'hb', o: 'p1', id: 7, ts: 12000 });
  assert.deepEqual(hbPkt, { t: 'hb', o: 'p1', id: 7, ts: 12000 });

  const hbaPkt = sanitizeJamPacket({ t: 'hba', o: 'p2', id: 7, ts: 12020 });
  assert.deepEqual(hbaPkt, { t: 'hba', o: 'p2', id: 7, ts: 12020 });

  const wakePkt = sanitizeJamPacket({ t: 'wake', o: 'p2', ts: 12100, digest: digestB });
  assert.deepEqual(wakePkt, { t: 'wake', o: 'p2', ts: 12100, digest: digestB });

  const reSyncPkt = sanitizeJamPacket({
    t: 'reSync',
    o: 'p1',
    op: ['reSync', 12450, '1:128:16:standard:1', digestA],
    playing: true,
    bpm: 128,
    seqLength: 16,
    barOriginPerfMs: 10000,
    sentAtMs: 12450,
    ops: [['bpm', 128]],
  });
  assert.ok(
    reSyncPkt &&
      reSyncPkt.t === 'reSync' &&
      reSyncPkt.op[0] === 'reSync' &&
      reSyncPkt.op[1] === 12450 &&
      reSyncPkt.op[2] === '1:128:16:standard:1' &&
      reSyncPkt.op[3] === digestA &&
      reSyncPkt.ops?.length === 1
  );

  // Reject malformed reSync packet
  assert.equal(sanitizeJamPacket({ t: 'reSync', o: 'p1', op: ['bad', 1, 'x'] }), null);
});

test('v3.5 formatJamLatencyBadge formats SAME ROOM, STANDARD, TRANSATLANTIC, RECONNECTING, and DISCONNECTED badges', () => {
  const sameRoom = formatJamLatencyBadge({
    status: 'linked',
    syncMode: 'same_room',
    rttMs: 12,
    quality: 'good',
  });
  assert.equal(sameRoom.label, '12ms (SAME ROOM)');
  assert.equal(sameRoom.tone, 'cyan');
  assert.equal(sameRoom.pulsing, false);

  const standard = formatJamLatencyBadge({
    status: 'linked',
    syncMode: 'standard',
    rttMs: 42,
    quality: 'good',
  });
  assert.equal(standard.label, '42ms (STANDARD)');
  assert.equal(standard.tone, 'green');

  const transatlantic = formatJamLatencyBadge({
    status: 'linked',
    syncMode: 'standard',
    rttMs: 148,
    quality: 'fair',
  });
  assert.equal(transatlantic.label, '148ms (TRANSATLANTIC)');
  assert.equal(transatlantic.tone, 'amber');

  const reconnecting = formatJamLatencyBadge({
    status: 'reconnecting',
    syncMode: 'standard',
    rttMs: 0,
    quality: 'dropped',
  });
  assert.equal(reconnecting.label, 'RECONNECTING');
  assert.equal(reconnecting.tone, 'amber');
  assert.equal(reconnecting.pulsing, true);

  const disconnected = formatJamLatencyBadge({
    status: 'disconnected',
    syncMode: 'standard',
    rttMs: 0,
    quality: 'dropped',
  });
  assert.equal(disconnected.label, 'DISCONNECTED');
  assert.equal(disconnected.tone, 'red');
  assert.equal(disconnected.pulsing, false);
});

test('v3.7 jamLink syncs per-instrument SQUELCH (0..100 clamped) and exact rational multipliers (4/3x) + RESET to 16 steps / 1.0x', () => {
  const base = makeSnapshot();
  const next = cloneJamSyncSnapshot(base);

  // 1. Adjust SQUELCH on T1 Bass Drum and T4 FM Synth
  next.seqState.params.track1.kick.squelch = 45;
  next.seqState.params.track4.fmsynth.squelch = 70;
  // 2. Apply exact rational multiplier 4/3 on T1 with 12 steps
  next.seqState.stepCounts.track1 = 12;
  next.seqState.stepMultipliers.track1 = 4 / 3;
  next.seqState.stepMultiplierLabels = {
    ...(next.seqState.stepMultiplierLabels ?? {
      track1: null,
      track2: null,
      track3: null,
      track4: null,
    }),
    track1: '4/3',
  };

  const ops = diffJamStateToOps(base, next);
  const chunks = chunkDeltaOps(ops, MAX_DELTA_PACKET_BYTES, 'p1');
  for (const ch of chunks) {
    assert.ok(JSON.stringify({ t: 'd', o: 'p1', ops: ch }).length <= MAX_DELTA_PACKET_BYTES);
  }

  // Receiver reconstructs exact 4/3 double precision + "4/3" label + squelch values
  const synced = applyJamDeltaOps(base, ops);
  assert.equal(synced.seqState.params.track1.kick.squelch, 45);
  assert.equal(synced.seqState.params.track4.fmsynth.squelch, 70);
  assert.equal(synced.seqState.stepCounts.track1, 12);
  assert.equal(synced.seqState.stepMultipliers.track1, 4 / 3);
  assert.equal(synced.seqState.stepMultiplierLabels?.track1, '4/3');
  assert.equal(computeStateDigest(synced), computeStateDigest(next));

  // Malformed out-of-range squelch from untrusted peer is clamped strictly to 0..100
  const clampedSquelch = applyJamDeltaOps(synced, [
    ['param', 'track2', 'snare', 'squelch', 999],
    ['param', 'track3', 'hihat', 'squelch', -42],
  ]);
  assert.equal(clampedSquelch.seqState.params.track2.snare.squelch, 100);
  assert.equal(clampedSquelch.seqState.params.track3.hihat.squelch, 0);

  // Explicit RESET on T1 restores 16 steps × 1.0x and clears "4/3" label cleanly across peers
  const resetTarget = cloneJamSyncSnapshot(synced);
  resetTarget.seqState.stepCounts.track1 = 16;
  resetTarget.seqState.stepMultipliers.track1 = 1;
  resetTarget.seqState.stepMultiplierLabels!.track1 = null;
  const resetOps = diffJamStateToOps(synced, resetTarget);
  const afterReset = applyJamDeltaOps(synced, resetOps);
  assert.equal(afterReset.seqState.stepCounts.track1, 16);
  assert.equal(afterReset.seqState.stepMultipliers.track1, 1);
  assert.equal(afterReset.seqState.stepMultiplierLabels?.track1, null);
});

test('v3.8 jamLink syncs per-instrument OCT (-2..+2), OCT INSTAB (0..100%), and P-locked octave with strict clamping', () => {
  const base = makeSnapshot();
  const next = cloneJamSyncSnapshot(base);

  // 1. Set base octave and octInstability across T1..T4 + P-lock octave on T1 step 4
  next.seqState.params.track1.kick.octave = -1;
  next.seqState.params.track1.kick.octInstability = 35;
  next.seqState.params.track2.snare.octave = 2;
  next.seqState.params.track3.hihat.octave = -2;
  next.seqState.params.track3.hihat.octInstability = 50;
  next.seqState.params.track4.fmsynth.octave = 1;
  next.seqState.params.track4.fmsynth.octInstability = 80;
  next.seqState.pLocks.track1[4] = { octave: 2, octInstability: 100 };

  const ops = diffJamStateToOps(base, next);
  const chunks = chunkDeltaOps(ops, MAX_DELTA_PACKET_BYTES, 'p1');
  for (const ch of chunks) {
    assert.ok(JSON.stringify({ t: 'd', o: 'p1', ops: ch }).length <= MAX_DELTA_PACKET_BYTES);
  }

  const synced = applyJamDeltaOps(base, ops);
  assert.equal(synced.seqState.params.track1.kick.octave, -1);
  assert.equal(synced.seqState.params.track1.kick.octInstability, 35);
  assert.equal(synced.seqState.params.track2.snare.octave, 2);
  assert.equal(synced.seqState.params.track3.hihat.octave, -2);
  assert.equal(synced.seqState.params.track3.hihat.octInstability, 50);
  assert.equal(synced.seqState.params.track4.fmsynth.octave, 1);
  assert.equal(synced.seqState.params.track4.fmsynth.octInstability, 80);
  assert.equal(synced.seqState.pLocks.track1[4]?.octave, 2);
  assert.equal(synced.seqState.pLocks.track1[4]?.octInstability, 100);
  assert.equal(computeStateDigest(synced), computeStateDigest(next));

  // 2. Untrusted peer out-of-range octave/octInstability values clamp cleanly on params & P-locks
  const clamped = applyJamDeltaOps(synced, [
    ['param', 'track1', 'kick', 'octave', 99],
    ['param', 'track2', 'snare', 'octave', -99],
    ['param', 'track3', 'hihat', 'octInstability', 250],
    ['param', 'track4', 'fmsynth', 'octInstability', -15],
    ['plk', 'track2', 2, 'octave', -7],
    ['plk', 'track2', 2, 'octInstability', 140],
  ]);
  assert.equal(clamped.seqState.params.track1.kick.octave, 2);
  assert.equal(clamped.seqState.params.track2.snare.octave, -2);
  assert.equal(clamped.seqState.params.track3.hihat.octInstability, 100);
  assert.equal(clamped.seqState.params.track4.fmsynth.octInstability, 0);
  assert.equal(clamped.seqState.pLocks.track2[2]?.octave, -2);
  assert.equal(clamped.seqState.pLocks.track2[2]?.octInstability, 100);
});

test('Surgical multiplayer reconnect backoff progresses exponentially and v4.0 Beat Pulse quantizeGrid (1/2x | 1x | 2x | 3x | 4x) syncs cleanly', () => {
  assert.equal(computeReconnectBackoffMs(0), 1000);
  assert.equal(computeReconnectBackoffMs(1), 2000);
  assert.equal(computeReconnectBackoffMs(2), 4000);
  assert.equal(computeReconnectBackoffMs(3), 8000);
  assert.equal(computeReconnectBackoffMs(4), 15000);
  assert.equal(computeReconnectBackoffMs(12), 15000);

  const base = makeSnapshot();
  assert.equal(base.seqState.quantizeGrid, '1x');
  const next = cloneJamSyncSnapshot(base);
  next.seqState.quantizeGrid = '3x';
  next.seqState.params.track1.kick.resDetune = -7;

  const ops = diffJamStateToOps(base, next);
  assert.ok(ops.some((op) => op[0] === 'qg' && op[1] === '3x'));

  const synced = applyJamDeltaOps(base, ops);
  assert.equal(synced.seqState.quantizeGrid, '3x');
  assert.equal(synced.seqState.params.track1.kick.resDetune, -7);
  assert.equal(computeStateDigest(synced), computeStateDigest(next));

  const half = applyJamDeltaOps(synced, [['qg', '1/2x']]);
  assert.equal(half.seqState.quantizeGrid, '1/2x');

  const quad = applyJamDeltaOps(half, [['qg', '4x']]);
  assert.equal(quad.seqState.quantizeGrid, '4x');

  // Adversarial check: every single Beat Pulse grid mode must produce a distinct wake/reconnect state digest
  const digests = new Set<string>();
  for (const mode of ['1/2x', '1x', '2x', '3x', '4x'] as const) {
    const snap = cloneJamSyncSnapshot(base);
    snap.seqState.quantizeGrid = mode;
    digests.add(computeStateDigest(snap));
  }
  assert.equal(digests.size, 5, 'Every Beat Pulse quantizeGrid mode must yield a unique state digest');

  // Changing Master Beat step count or active mask must also alter the reconnect digest
  const mBeatModified = cloneJamSyncSnapshot(base);
  mBeatModified.seqState.masterStepCount = 13;
  assert.notEqual(computeStateDigest(mBeatModified), computeStateDigest(base));

  // Legacy '1/16', '1/8', '1/N' wire values sanitize cleanly to default '1x'
  for (const legacyMode of ['1/16', '1/8', '1/N', 'invalid']) {
    const legacySynced = applyJamDeltaOps(base, [['qg', legacyMode as unknown as '1x']]);
    assert.equal(legacySynced.seqState.quantizeGrid, '1x');
  }

  // Upgraded Arpeggiator 9 modes (converge, diverge, order, chord, downup) & 1..4 OCT sync and clamp cleanly
  const arpSynced = applyJamDeltaOps(base, [
    ['arp', 'mode', 'chord'],
    ['arp', 'octaves', 4],
  ]);
  assert.equal(arpSynced.arp.mode, 'chord');
  assert.equal(arpSynced.arp.octaves, 4);

  const arpOrder = applyJamDeltaOps(arpSynced, [
    ['arp', 'mode', 'order'],
    ['arp', 'octaves', 3],
  ]);
  assert.equal(arpOrder.arp.mode, 'order');
  assert.equal(arpOrder.arp.octaves, 3);

  const arpClamped = applyJamDeltaOps(arpOrder, [
    ['arp', 'mode', 'converge'],
    ['arp', 'octaves', 99],
  ]);
  assert.equal(arpClamped.arp.mode, 'converge');
  assert.equal(arpClamped.arp.octaves, 4);
});
