import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface TouchSelectOption {
  value: string;
  label: string;
  shortLabel?: string;
  swatchColor?: string;
  subLabel?: string;
}

interface TouchSelectProps {
  value: string;
  options: readonly TouchSelectOption[];
  onChange: (nextValue: string) => void;
  ariaLabel: string;
  testId?: string;
  disabled?: boolean;
  variant?: 'track' | 'synth' | 'purple' | 'compact';
  menuTitle?: string;
  className?: string;
}

interface PopoverPos {
  left: number;
  top?: number;
  bottom?: number;
  minWidth: number;
  maxHeight: number;
}

export const TouchSelect: React.FC<TouchSelectProps> = React.memo(({
  value,
  options,
  onChange,
  ariaLabel,
  testId,
  disabled = false,
  variant = 'track',
  menuTitle,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<PopoverPos | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];

  const computePosition = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const rowHeight = 42;
    const headerHeight = menuTitle ? 24 : 8;
    const estHeight = Math.min(280, options.length * rowHeight + headerHeight + 12);
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUpward = spaceBelow < estHeight && spaceAbove > spaceBelow;

    const minWidth = Math.min(
      Math.max(140, window.innerWidth - 16),
      Math.max(rect.width, variant === 'compact' ? 168 : 208)
    );
    const maxLeft = Math.max(8, window.innerWidth - minWidth - 8);
    const left = Math.max(8, Math.min(maxLeft, rect.left));

    if (openUpward) {
      setPos({
        left,
        bottom: Math.max(8, window.innerHeight - rect.top + 4),
        minWidth,
        maxHeight: Math.max(160, spaceAbove - 4),
      });
    } else {
      setPos({
        left,
        top: Math.max(8, rect.bottom + 4),
        minWidth,
        maxHeight: Math.max(160, spaceBelow - 4),
      });
    }
  };

  const handleToggle = () => {
    if (disabled) return;
    if (open) {
      setOpen(false);
    } else {
      computePosition();
      setOpen(true);
    }
  };

  useEffect(() => {
    if (!open) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const idx = options.findIndex((o) => o.value === value);
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = (idx + dir + options.length) % options.length;
        onChange(options[nextIdx].value);
      } else if (e.key === 'Enter') {
        const activeEl = document.activeElement;
        if (activeEl === triggerRef.current) {
          e.preventDefault();
          setOpen(false);
        }
      }
    };

    const handleResizeOrScroll = () => {
      computePosition();
    };

    window.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleResizeOrScroll);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleResizeOrScroll);
    };
  }, [open, options, value, onChange]);

  const variantClasses =
    variant === 'purple'
      ? 'h-[22px] [@media(min-height:730px)]:h-[28px] bg-[#161322] hover:bg-[#1e1a2e] text-[#d8dde8] border-[#a855f7]/70 px-2 text-[10px] rounded-[2px]'
      : variant === 'synth'
      ? 'h-[22px] [@media(min-height:730px)]:h-[28px] bg-[#171a27] hover:bg-[#1e2233] text-[#d8dde8] border-[#2c324a] px-2 text-[10px] rounded-[2px]'
      : variant === 'compact'
      ? 'h-[15px] [@media(min-height:730px)]:h-[17px] bg-[#171a27] hover:bg-[#1e2233] text-[#d8dde8] border-[#2c324a] px-1 text-[7.5px] rounded-[2px]'
      : 'h-[24px] md:h-[26px] [@media(min-height:730px)]:h-[32px] bg-[#171a27] hover:bg-[#1e2233] text-[#d8dde8] border-[#2c324a] px-1.5 text-[10px] md:text-[10.5px] rounded-[2px]';

  const isCompact = variant === 'compact';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            computePosition();
            setOpen(true);
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        data-testid={testId}
        data-value={value}
        className={`temple-bevel-btn border font-mono-tabular font-extrabold uppercase flex items-center justify-between ${
          isCompact ? 'gap-0.5' : 'gap-1.5'
        } cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22d3ee] min-w-0 ${
          open ? 'ring-1 ring-[#22d3ee] border-[#22d3ee]' : ''
        } ${variantClasses} ${className}`}
      >
        <span className={`flex items-center ${isCompact ? 'gap-1' : 'gap-1.5'} min-w-0`}>
          {selectedOption?.swatchColor && (
            <span
              className={`${
                isCompact ? 'w-1.5 h-1.5' : 'w-2.5 h-2.5'
              } border border-[#08090e] rounded-[1px] shrink-0`}
              style={{ backgroundColor: selectedOption.swatchColor }}
              aria-hidden="true"
            />
          )}
          <span className="truncate">
            {selectedOption?.shortLabel ?? selectedOption?.label ?? value}
          </span>
        </span>
        <ChevronDown
          className={`${isCompact ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'} shrink-0 ${
            variant === 'purple' ? 'text-[#c084fc]' : 'text-[#8a93ad]'
          } ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] bg-[#08090e]/65"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
              }
            }}
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              data-testid={testId ? `${testId}-listbox` : undefined}
              style={{
                position: 'fixed',
                left: pos.left,
                top: pos.top,
                bottom: pos.bottom,
                minWidth: pos.minWidth,
                maxHeight: pos.maxHeight,
              }}
              className="overflow-y-auto rounded-[2px] border border-[#22d3ee] bg-[#0f111a] p-1.5 flex flex-col gap-1"
            >
              {menuTitle && (
                <div className="px-2 py-0.5 border-b border-[#222638] text-[9px] font-mono-tabular font-extrabold uppercase tracking-wider text-[#c084fc]">
                  {menuTitle}
                </div>
              )}
              {options.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-value={opt.value}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className={`min-h-[40px] w-full px-2.5 py-1.5 rounded-[2px] border font-mono-tabular text-left flex items-center justify-between gap-2.5 cursor-pointer ${
                      isSelected
                        ? 'bg-[#171a27] border-[#22d3ee] text-[#d8dde8]'
                        : 'bg-[#12141e] hover:bg-[#1e2233] border-[#222638] text-[#d8dde8]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {opt.swatchColor && (
                        <span
                          className="w-3.5 h-3.5 border border-[#08090e] rounded-[1px] shrink-0"
                          style={{ backgroundColor: opt.swatchColor }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-[11px] font-extrabold uppercase truncate">
                        {opt.label}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {opt.subLabel && (
                        <span className="text-[9px] font-bold uppercase text-[#8a93ad]">
                          {opt.subLabel}
                        </span>
                      )}
                      {isSelected && (
                        <Check className="w-4 h-4 text-[#22d3ee] shrink-0" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
});
