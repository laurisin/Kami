import React from 'react';
import {
  clampSwing,
  formatSwingValue,
  knobNormToSwing,
  MAX_SWING,
  MIN_SWING,
  swingToKnobNorm,
  TrackSwings,
} from '../audio/sequencerLogic';
import {
  resolveTrackAccentColors,
  TRACK_ORDER,
  TrackHumorMap,
  TrackId,
} from '../audio/synthConfig';
import { RotaryKnob } from './RotaryKnob';

interface SwingMixerProps {
  globalSwing: number;
  trackSwings: TrackSwings;
  trackHumors: TrackHumorMap;
  onChangeGlobalSwing: (nextSwing: number) => void;
  onChangeTrackSwing: (trackId: TrackId, nextSwing: number) => void;
}

export const SwingMixer: React.FC<SwingMixerProps> = React.memo(({
  globalSwing,
  trackSwings,
  trackHumors,
  onChangeGlobalSwing,
  onChangeTrackSwing,
}) => {
  const trackColors = resolveTrackAccentColors(trackHumors);
  return (
    <div
      className="win95-sunken flex items-center gap-1 md:gap-1.5 px-1 md:px-2 py-[2px] md:[@media(min-height:730px)]:py-[3px] shrink-0"
      data-testid="swing-mixer"
      aria-label="Swing Mixer (-50% to +50%, fine resolution up to +/-12%)"
    >
      <RotaryKnob
        label="Swing"
        value={clampSwing(globalSwing)}
        min={MIN_SWING}
        max={MAX_SWING}
        step={1}
        defaultValue={0}
        displayValue={formatSwingValue(globalSwing)}
        accentColor="#00D2FF"
        size="xs"
        testId="swing-pot-global"
        valueToNorm={swingToKnobNorm}
        normToValue={knobNormToSwing}
        onChange={onChangeGlobalSwing}
      />

      <div className="h-9 md:h-10 md:[@media(min-height:730px)]:h-12 w-[1px] bg-[#232B3E] mx-[1px] md:mx-0.5 shrink-0" aria-hidden="true" />

      <div className="flex items-center gap-1 md:gap-1.5">
        {TRACK_ORDER.map((trackId, idx) => {
          const val = clampSwing(trackSwings[trackId] ?? 0);
          return (
            <RotaryKnob
              key={trackId}
              label={`T${idx + 1} Swg`}
              value={val}
              min={MIN_SWING}
              max={MAX_SWING}
              step={1}
              defaultValue={0}
              displayValue={formatSwingValue(val)}
              accentColor={trackColors[trackId]}
              size="xs"
              testId={`swing-pot-${trackId}`}
              valueToNorm={swingToKnobNorm}
              normToValue={knobNormToSwing}
              onChange={(nextVal) => onChangeTrackSwing(trackId, nextVal)}
            />
          );
        })}
      </div>
    </div>
  );
});
