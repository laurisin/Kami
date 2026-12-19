import React, { useCallback, useRef, useState } from 'react';
import { Sliders } from 'lucide-react';
import {
  clampMixerLevel,
  clampMixerPan,
  formatMixerPan,
  isPartAudible,
  MixerLevels,
  MixerPans,
} from '../audio/sequencerLogic';
import {
  HUMOR_DEFINITIONS,
  resolveTrackAccentColors,
  TRACK_ORDER,
  TrackHumorMap,
  TrackId,
} from '../audio/synthConfig';

interface FourChannelMixerProps {
  mixerLevels: MixerLevels;
  mixerPans: MixerPans;
  trackHumors: TrackHumorMap;
  muted: Record<TrackId, boolean>;
  soloed: Record<TrackId, boolean>;
  selectedPart: TrackId;
  remoteControlHalos?: Record<string, 'p1' | 'p2'>;
  registerSidechainMeterRef?: (partId: TrackId, el: HTMLDivElement | null) => void;
  onChangeChannelLevel: (partId: TrackId, level: number) => void;
  onChangeChannelPan: (partId: TrackId, pan: number) => void;
  onSelectPart: (partId: TrackId) => void;
}

export const FourChannelMixer: React.FC<FourChannelMixerProps> = React.memo(({
  mixerLevels,
  mixerPans,
  trackHumors,
  muted,
  soloed,
  selectedPart,
  remoteControlHalos,
  registerSidechainMeterRef,
  onChangeChannelLevel,
  onChangeChannelPan,
  onSelectPart,
}) => {
  const [draggingTrack, setDraggingTrack] = useState<TrackId | null>(null);
  const [draggingPanTrack, setDraggingPanTrack] = useState<TrackId | null>(null);
  const draggingTrackRef = useRef<{ trackId: TrackId; pointerId: number } | null>(null);
  const draggingPanRef = useRef<{ trackId: TrackId; pointerId: number } | null>(null);

  const updateFromClientX = useCallback(
    (trackId: TrackId, el: HTMLDivElement, clientX: number) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = (clientX - rect.left) / rect.width;
      const next = clampMixerLevel(ratio * 100);
      onChangeChannelLevel(trackId, next);
    },
    [onChangeChannelLevel]
  );

  const updatePanFromClientX = useCallback(
    (trackId: TrackId, el: HTMLDivElement, clientX: number) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const raw = (ratio * 2 - 1) * 100;
      const snapped = Math.abs(raw) <= 4 ? 0 : raw;
      onChangeChannelPan(trackId, clampMixerPan(snapped));
    },
    [onChangeChannelPan]
  );

  return (
    <section
      aria-label="4-Channel Track Mixer"
      data-testid="four-channel-mixer"
      className="shrink-0 temple-window px-1 md:px-1.5 py-[2px] md:py-[3px] md:[@media(min-height:730px)]:py-[4px] flex flex-col sm:flex-row items-stretch sm:items-center gap-1 md:gap-1.5"
    >
      <div className="hidden sm:flex items-center gap-1.5 shrink-0 pr-0.5">
        <Sliders className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
        <span className="font-mono-tabular text-[9.5px] font-semibold uppercase tracking-wider text-[#94A3B8] whitespace-nowrap">
          MIXER
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 flex-1 min-w-0">
        {(() => {
          const trackColors = resolveTrackAccentColors(trackHumors);
          return TRACK_ORDER.map((trackId, idx) => {
          const def = HUMOR_DEFINITIONS[trackHumors[trackId]];
          const slotAccent = trackColors[trackId];
          const level = clampMixerLevel(mixerLevels[trackId]);
          const pan = clampMixerPan(mixerPans[trackId] ?? 0);
          const panLabel = formatMixerPan(pan);
          const audible = isPartAudible(trackId, muted, soloed);
          const isSelected = selectedPart === trackId;
          const isDragging = draggingTrack === trackId;
          const isDraggingPan = draggingPanTrack === trackId;

          return (
            <div
              key={trackId}
              className={`flex items-center gap-1 px-1.5 py-[2px] rounded-[2px] border ${
                isSelected
                  ? 'bg-[#171E2E]'
                  : 'bg-[#090C14] border-[#1E2538]'
              }`}
              style={isSelected ? { borderColor: slotAccent } : undefined}
            >
              <button
                type="button"
                onClick={() => onSelectPart(trackId)}
                aria-label={`Select mixer channel Slot ${idx + 1} ${def.name}`}
                className="flex items-center gap-1 shrink-0 cursor-pointer hover:opacity-85 py-0.5 touch-none"
              >
                <span
                  className="w-1.5 h-3.5 rounded-[1px] border border-[#08090e] shrink-0"
                  style={{
                    backgroundColor: audible ? slotAccent : '#2c324a',
                    opacity: audible ? 1 : 0.45,
                  }}
                  aria-hidden="true"
                />
                <span
                  className={`font-mono-tabular text-[9.5px] font-extrabold whitespace-nowrap ${
                    audible ? 'text-[#d8dde8]' : 'text-[#646d8a] line-through'
                  }`}
                >
                  {idx + 1}.{def.shortName}
                </span>
              </button>

              {/* Touch-Locked Horizontal Level Fader */}
              <div
                role="slider"
                tabIndex={0}
                aria-label={`Slot ${idx + 1} ${def.name} mixer level`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={level}
                aria-valuetext={audible ? `${level}%` : 'Muted'}
                data-testid={`mixer-fader-${trackId}`}
                style={{ touchAction: 'none', borderColor: isDragging ? slotAccent : undefined }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.focus({ preventScroll: true });
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore synthetic or non-capturable pointers
                  }
                  draggingTrackRef.current = { trackId, pointerId: e.pointerId };
                  setDraggingTrack(trackId);
                  updateFromClientX(trackId, e.currentTarget, e.clientX);
                }}
                onPointerMove={(e) => {
                  const active = draggingTrackRef.current;
                  if (!active || active.trackId !== trackId || active.pointerId !== e.pointerId) {
                    return;
                  }
                  updateFromClientX(trackId, e.currentTarget, e.clientX);
                }}
                onPointerUp={(e) => {
                  const active = draggingTrackRef.current;
                  if (active && active.trackId === trackId && active.pointerId === e.pointerId) {
                    draggingTrackRef.current = null;
                    setDraggingTrack(null);
                    try {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    } catch {
                      // Ignore synthetic or already-released capture
                    }
                  }
                }}
                onPointerCancel={(e) => {
                  const active = draggingTrackRef.current;
                  if (active && active.trackId === trackId && active.pointerId === e.pointerId) {
                    draggingTrackRef.current = null;
                    setDraggingTrack(null);
                    try {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    } catch {
                      // Ignore synthetic or already-released capture
                    }
                  }
                }}
                onDoubleClick={() => onChangeChannelLevel(trackId, 80)}
                onKeyDown={(e) => {
                  const delta = e.shiftKey ? 10 : 2;
                  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    onChangeChannelLevel(trackId, clampMixerLevel(level + delta));
                  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    onChangeChannelLevel(trackId, clampMixerLevel(level - delta));
                  } else if (e.key === 'Home') {
                    e.preventDefault();
                    onChangeChannelLevel(trackId, 0);
                  } else if (e.key === 'End') {
                    e.preventDefault();
                    onChangeChannelLevel(trackId, 100);
                  }
                }}
                onWheel={(e) => {
                  e.preventDefault();
                  const dir = e.deltaY < 0 ? 1 : -1;
                  onChangeChannelLevel(trackId, clampMixerLevel(level + dir * (e.shiftKey ? 8 : 3)));
                }}
                className={`relative flex-1 min-w-[44px] h-[20px] md:h-[24px] md:[@media(min-height:730px)]:h-[26px] bg-[#06080E] border border-[#232B3E] rounded-[2px] flex items-center overflow-hidden cursor-ew-resize select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#00D0FF] ${
                  remoteControlHalos?.[`ml:${trackId}`] === 'p1'
                    ? 'remote-halo-p1'
                    : remoteControlHalos?.[`ml:${trackId}`] === 'p2'
                    ? 'remote-halo-p2'
                    : ''
                }`}
                title={`Channel ${idx + 1} level: ${level}% (slide horizontally, double-tap resets to 80%)`}
              >
                <div
                  className="absolute inset-y-0 left-0 pointer-events-none"
                  style={{
                    width: `${level}%`,
                    backgroundColor: audible ? slotAccent : '#262E42',
                    opacity: audible ? (isDragging ? 0.95 : 0.82) : 0.35,
                  }}
                />
                {/* Real-time T1 Sidechain Pump Ducking Indicator (T2–T4 only, GPU scaleX, zero React re-renders) */}
                {trackId !== 'track1' && (
                  <div
                    ref={(el) => registerSidechainMeterRef?.(trackId, el)}
                    data-testid={`sc-duck-bar-${trackId}`}
                    aria-hidden="true"
                    className="absolute inset-y-0 right-0 w-full pointer-events-none origin-right bg-[#07090F]/72 border-l border-[#FF6200]/80"
                    style={{ transform: 'scaleX(0)', opacity: 0, willChange: 'transform, opacity' }}
                  />
                )}
                {/* 80% Nominal Reference Notch */}
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-[80%] w-[1px] bg-[#F1F5F9]/25 pointer-events-none"
                />
                <span
                  className="absolute right-0.5 z-10 min-w-[28px] text-center px-0.5 bg-[#06080E]/92 border border-[#232B3E] rounded-[1px] font-mono-tabular text-[8px] font-bold pointer-events-none leading-none"
                  style={{ color: isDragging ? slotAccent : '#F1F5F9' }}
                >
                  {audible ? `${level}%` : 'MUT'}
                </span>
              </div>

              {/* Compact Bipolar Pan Slider (L100..C..R100, double-tap resets to Center) */}
              <div
                role="slider"
                tabIndex={0}
                aria-label={`Slot ${idx + 1} ${def.name} stereo pan`}
                aria-valuemin={-100}
                aria-valuemax={100}
                aria-valuenow={pan}
                aria-valuetext={panLabel}
                data-testid={`mixer-pan-${trackId}`}
                style={{ touchAction: 'none', borderColor: isDraggingPan ? slotAccent : undefined }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.focus({ preventScroll: true });
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore synthetic or non-capturable pointers
                  }
                  draggingPanRef.current = { trackId, pointerId: e.pointerId };
                  setDraggingPanTrack(trackId);
                  updatePanFromClientX(trackId, e.currentTarget, e.clientX);
                }}
                onPointerMove={(e) => {
                  const active = draggingPanRef.current;
                  if (!active || active.trackId !== trackId || active.pointerId !== e.pointerId) {
                    return;
                  }
                  updatePanFromClientX(trackId, e.currentTarget, e.clientX);
                }}
                onPointerUp={(e) => {
                  const active = draggingPanRef.current;
                  if (active && active.trackId === trackId && active.pointerId === e.pointerId) {
                    draggingPanRef.current = null;
                    setDraggingPanTrack(null);
                    try {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    } catch {
                      // Ignore synthetic or already-released capture
                    }
                  }
                }}
                onPointerCancel={(e) => {
                  const active = draggingPanRef.current;
                  if (active && active.trackId === trackId && active.pointerId === e.pointerId) {
                    draggingPanRef.current = null;
                    setDraggingPanTrack(null);
                    try {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    } catch {
                      // Ignore synthetic or already-released capture
                    }
                  }
                }}
                onDoubleClick={() => onChangeChannelPan(trackId, 0)}
                onKeyDown={(e) => {
                  const delta = e.shiftKey ? 20 : 5;
                  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    onChangeChannelPan(trackId, clampMixerPan(pan + delta));
                  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    onChangeChannelPan(trackId, clampMixerPan(pan - delta));
                  } else if (e.key === 'Home') {
                    e.preventDefault();
                    onChangeChannelPan(trackId, -100);
                  } else if (e.key === 'End') {
                    e.preventDefault();
                    onChangeChannelPan(trackId, 100);
                  }
                }}
                onWheel={(e) => {
                  e.preventDefault();
                  const dir = e.deltaY < 0 ? 1 : -1;
                  onChangeChannelPan(trackId, clampMixerPan(pan + dir * (e.shiftKey ? 15 : 5)));
                }}
                className={`relative w-[38px] sm:w-[46px] shrink-0 h-[20px] md:h-[24px] md:[@media(min-height:730px)]:h-[26px] bg-[#06080E] border border-[#232B3E] rounded-[2px] flex items-center justify-center overflow-hidden cursor-ew-resize select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#00D2FF] ${
                  remoteControlHalos?.[`mpan:${trackId}`] === 'p1'
                    ? 'remote-halo-p1'
                    : remoteControlHalos?.[`mpan:${trackId}`] === 'p2'
                    ? 'remote-halo-p2'
                    : ''
                }`}
                title={`Channel ${idx + 1} Pan: ${panLabel} (slide L/R, double-tap resets Center)`}
              >
                {/* Center Zero Tick */}
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-1/2 w-[1px] bg-[#2C354A] pointer-events-none"
                />
                {/* Bipolar Pan Fill from Center */}
                {pan !== 0 && (
                  <div
                    className="absolute inset-y-0 pointer-events-none"
                    style={{
                      left: pan < 0 ? `${50 + pan / 2}%` : '50%',
                      width: `${Math.abs(pan) / 2}%`,
                      backgroundColor: audible ? slotAccent : '#2C354A',
                      opacity: audible ? 0.55 : 0.25,
                    }}
                  />
                )}
                <span
                  className="relative z-10 px-1 py-[1px] rounded-[1px] bg-[#06080E]/92 font-mono-tabular text-[8px] font-bold leading-none pointer-events-none"
                  style={{ color: isDraggingPan ? slotAccent : pan === 0 ? '#94A3B8' : '#F1F5F9' }}
                >
                  {panLabel}
                </span>
              </div>
            </div>
          );
          });
        })()}
      </div>
    </section>
  );
});

