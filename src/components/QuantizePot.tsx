import React from 'react';
import { isTrackQuantizeEnabled, toggleBinaryQuantize } from '../audio/sequencerLogic';

interface QuantizeToggleProps {
  trackName: string;
  testId: string;
  value: number;
  onChange: (nextPercent: number) => void;
}

export const QuantizeToggle: React.FC<QuantizeToggleProps> = React.memo(({
  trackName,
  testId,
  value,
  onChange,
}) => {
  const isEngaged = isTrackQuantizeEnabled(value);

  return (
    <button
      type="button"
      aria-pressed={isEngaged}
      aria-label={`Quantize ${trackName} to M-Track (${isEngaged ? 'ON' : 'OFF'})`}
      data-testid={testId}
      style={{ touchAction: 'none' }}
      onClick={() => onChange(toggleBinaryQuantize(value))}
      title={`${trackName} M-Track Quantize: ${
        isEngaged ? 'ON (100% locked to M-Track)' : 'OFF (Free polyrhythm)'
      } — tap to toggle`}
      className={`temple-bevel-btn h-[22px] md:h-[26px] md:[@media(min-height:730px)]:h-[32px] w-[42px] md:w-[48px] px-1 py-[1.5px] md:py-[2px] md:[@media(min-height:730px)]:py-[3px] rounded-[2px] border flex flex-col items-center justify-between select-none cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22d3ee] ${
        isEngaged
          ? 'bg-[#0e1929] hover:bg-[#132238] border-[#22d3ee] text-[#22d3ee]'
          : 'bg-[#171a27] hover:bg-[#1e2334] border-[#222638] text-[#8a93ad]'
      }`}
    >
      <span
        className="w-[82%] h-[3px] rounded-[1px] border border-[#08090e]/40 pointer-events-none"
        style={{ backgroundColor: isEngaged ? '#22d3ee' : '#2c324a' }}
        aria-hidden="true"
      />
      <span className="w-full flex items-center justify-between px-[1px] font-mono-tabular leading-none pointer-events-none">
        <span
          className={`text-[7.5px] md:text-[8px] font-extrabold uppercase tracking-tight ${
            isEngaged ? 'text-[#c084fc]' : 'text-[#646d8a]'
          }`}
        >
          QNT
        </span>
        <span
          className={`text-[8.5px] md:text-[9px] font-extrabold uppercase ${
            isEngaged ? 'text-[#22d3ee]' : 'text-[#8a93ad]'
          }`}
        >
          {isEngaged ? 'ON' : 'OFF'}
        </span>
      </span>
    </button>
  );
});

export const QuantizePot = QuantizeToggle;
