import React, { useCallback, useRef, useState } from 'react';

interface RotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  displayValue: string;
  accentColor: string;
  size?: 'xs' | 'sm' | 'md';
  ribbed?: boolean;
  remoteHalo?: 'p1' | 'p2' | null;
  testId?: string;
  titleOverride?: string;
  ariaLabelOverride?: string;
  valueToNorm?: (val: number) => number;
  normToValue?: (norm: number) => number;
  onChange: (nextValue: number) => void;
}

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  displayValue,
  accentColor,
  size = 'md',
  ribbed = false,
  remoteHalo = null,
  testId,
  titleOverride,
  ariaLabelOverride,
  valueToNorm,
  normToValue,
  onChange,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{
    pointerId: number;
    startY: number;
    startValue: number;
    startNorm: number;
    scale: number;
  } | null>(null);

  const safeStep = Number.isFinite(step) && step > 0 ? step : 1;
  const safeValue = Number.isFinite(value) ? value : defaultValue;

  const rawNorm = valueToNorm
    ? valueToNorm(safeValue)
    : max > min
    ? (safeValue - min) / (max - min)
    : 0;
  const normalized = Number.isFinite(rawNorm) ? rawNorm : 0;
  const clampedNorm = Math.max(0, Math.min(1, normalized));
  const angleDeg = -135 + clampedNorm * 270;

  const snapValue = useCallback(
    (raw: number) => {
      if (!Number.isFinite(raw)) return defaultValue;
      const clamped = Math.max(min, Math.min(max, raw));
      const stepped = min + Math.round((clamped - min) / safeStep) * safeStep;
      const decimals = safeStep < 0.05 ? 2 : safeStep < 1 ? 1 : 0;
      return Number(Math.max(min, Math.min(max, stepped)).toFixed(decimals));
    },
    [defaultValue, min, max, safeStep]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic or non-capturable pointer events
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const layoutH = e.currentTarget.offsetHeight;
    const rawScale = layoutH > 0 ? rect.height / layoutH : 1;
    const scale = Number.isFinite(rawScale) && rawScale > 0.1 ? rawScale : 1;
    setIsDragging(true);
    dragStartRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startValue: safeValue,
      startNorm: clampedNorm,
      scale,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || dragStartRef.current.pointerId !== e.pointerId) return;
    const deltaY = (dragStartRef.current.startY - e.clientY) / dragStartRef.current.scale;
    const fineFactor = e.shiftKey ? 2.4 : 1;
    let nextVal: number;
    if (normToValue) {
      const nextNorm = Math.max(
        0,
        Math.min(1, dragStartRef.current.startNorm + deltaY / (140 * fineFactor))
      );
      nextVal = snapValue(normToValue(nextNorm));
    } else {
      const range = max - min;
      const nextRaw = dragStartRef.current.startValue + (deltaY / (135 * fineFactor)) * range;
      nextVal = snapValue(nextRaw);
    }
    if (Number.isFinite(nextVal) && nextVal !== safeValue) {
      onChange(nextVal);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current && dragStartRef.current.pointerId === e.pointerId) {
      dragStartRef.current = null;
      setIsDragging(false);
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore synthetic or already-released capture
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const isPage = e.key === 'PageUp' || e.key === 'PageDown';
    const isInc = e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'PageUp';
    const isDec = e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'PageDown';

    if (isInc || isDec) {
      e.preventDefault();
      const dir = isInc ? 1 : -1;
      if (normToValue) {
        const normStep = isPage ? 0.14 : e.shiftKey ? 0.09 : 0.04;
        const nextNorm = Math.max(0, Math.min(1, clampedNorm + dir * normStep));
        let nextVal = snapValue(normToValue(nextNorm));
        if (nextVal === safeValue && ((dir > 0 && safeValue < max) || (dir < 0 && safeValue > min))) {
          nextVal = snapValue(safeValue + dir * safeStep);
        }
        onChange(nextVal);
      } else {
        const coarseStep = Math.max(safeStep, (max - min) / (isPage ? 8 : 16));
        const delta = isPage || e.shiftKey ? coarseStep : safeStep;
        onChange(snapValue(safeValue + dir * delta));
      }
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(max);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    if (normToValue) {
      const nextNorm = Math.max(0, Math.min(1, clampedNorm + dir * 0.035));
      let nextVal = snapValue(normToValue(nextNorm));
      if (nextVal === safeValue && ((dir > 0 && safeValue < max) || (dir < 0 && safeValue > min))) {
        nextVal = snapValue(safeValue + dir * safeStep);
      }
      onChange(nextVal);
    } else {
      const delta = Math.max(safeStep, (max - min) / 40);
      onChange(snapValue(safeValue + dir * delta));
    }
  };

  // Unified anodized Apple Pro circular rotary encoder geometry
  const dim = size === 'xs' ? 30 : size === 'sm' ? 36 : 42;
  const center = dim / 2;
  const radius = size === 'xs' ? 12 : size === 'sm' ? 14.5 : 17.5;
  const capDim = size === 'xs' ? 20 : size === 'sm' ? 24 : 29;
  const ptrHeight = size === 'xs' ? 5.5 : size === 'sm' ? 7 : 8.5;
  const strokeW = size === 'xs' ? 2.1 : size === 'sm' ? 2.4 : 2.6;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 270 / 360;
  const trackLength = circumference * arcFraction;
  const activeLength = trackLength * clampedNorm;

  return (
    <div className="flex flex-col items-center select-none">
      <span
        className={`${
          size === 'xs' ? 'text-[8.5px] mb-[2px]' : 'text-[9px] mb-[2px]'
        } font-mono-tabular font-semibold uppercase tracking-wider text-[#94A3B8] leading-none whitespace-nowrap`}
      >
        {label}
      </span>

      <div
        role="slider"
        tabIndex={0}
        aria-label={ariaLabelOverride ?? label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={displayValue}
        data-testid={testId}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => onChange(defaultValue)}
        onKeyDown={handleKeyDown}
        onWheel={handleWheel}
        style={{ width: dim, height: dim, touchAction: 'none' }}
        data-ribbed={ribbed ? 'true' : undefined}
        data-remote-halo={remoteHalo ?? undefined}
        className={`relative flex items-center justify-center rounded-full cursor-ns-resize focus:outline-none focus-visible:ring-1 focus-visible:ring-[#00D2FF] before:content-[''] before:absolute before:-inset-1 before:rounded-full ${
          remoteHalo === 'p1'
            ? 'remote-halo-p1'
            : remoteHalo === 'p2'
            ? 'remote-halo-p2'
            : isDragging
            ? 'ring-1 ring-[#F1F5F9]/50'
            : ''
        }`}
        title={titleOverride ?? `${label}: ${displayValue} (drag or double-tap to reset)`}
      >
        <svg
          width={dim}
          height={dim}
          viewBox={`0 0 ${dim} ${dim}`}
          className="absolute inset-0 pointer-events-none"
        >
          {/* Minimalist precision recessed arc track */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="#1E2538"
            strokeWidth={strokeW}
            strokeDasharray={`${trackLength} ${circumference}`}
            strokeLinecap="round"
            transform={`rotate(135 ${center} ${center})`}
          />
          {/* Illuminated value arc */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={accentColor}
            strokeWidth={strokeW}
            strokeDasharray={`${activeLength} ${circumference}`}
            strokeLinecap="round"
            transform={`rotate(135 ${center} ${center})`}
          />
        </svg>

        {/* Anodized Space-Gray Rotary Cap with Subtle Machined Knurling & Illuminated Micro-Notch */}
        <div
          style={{
            width: capDim,
            height: capDim,
            transform: `translate3d(0, 0, 0) rotate(${angleDeg}deg)`,
            willChange: 'transform',
            background: ribbed
              ? 'repeating-conic-gradient(from 0deg, rgba(255,255,255,0.06) 0deg 10deg, rgba(7,9,15,0.22) 10deg 20deg), linear-gradient(180deg, #1E2538 0%, #141A28 100%)'
              : 'linear-gradient(180deg, #1E2538 0%, #141A28 100%)',
          }}
          className="relative rounded-full border border-[#262E42] shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_2px_4px_rgba(0,0,0,0.45)] flex items-start justify-center pointer-events-none"
        >
          <span
            className="w-[2px] mt-[2.5px] rounded-full"
            style={{
              height: ptrHeight,
              backgroundColor: accentColor,
            }}
          />
        </div>
      </div>

      <span
        className={`${
          size === 'xs'
            ? 'mt-[2px] min-w-[40px] px-1 py-[0.5px] text-[8.5px] leading-[1.15]'
            : 'mt-[2px] min-w-[46px] px-1.5 py-[1px] text-[9px] leading-tight'
        } text-center bg-[#06080E] border rounded-[2px] font-mono-tabular font-semibold whitespace-nowrap ${
          remoteHalo === 'p1'
            ? 'border-[#00D0FF]'
            : remoteHalo === 'p2'
            ? 'border-[#FF6200]'
            : isDragging
            ? 'border-[#F1F5F9]/60'
            : 'border-[#232B3E]'
        }`}
        style={{ color: isDragging ? accentColor : '#E2E8F0' }}
      >
        {displayValue}
      </span>
    </div>
  );
};
