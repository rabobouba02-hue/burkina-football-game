import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { remapJoystick } from '../game/locomotion';

interface TouchControlsProps {
  hasBall: boolean;
  isWingCrossZone?: boolean;
  ballInAirNearUser?: boolean;
  shotCharge: number;
  passCharge: number;
  onMove: (x: number, z: number) => void;
  onSprint: (active: boolean) => void;
  onPassStart: () => void;
  onPassEnd: () => void;
  onShootStart: () => void;
  onShootEnd: () => void;
  onTackleOrLob: () => void;
  onSwitchPlayer: () => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  hasBall,
  isWingCrossZone = false,
  ballInAirNearUser = false,
  shotCharge,
  passCharge,
  onMove,
  onSprint,
  onPassStart,
  onPassEnd,
  onShootStart,
  onShootEnd,
  onTackleOrLob,
  onSwitchPlayer,
}) => {
  const stickRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [sprinting, setSprinting] = useState(false);

  const MAX_RADIUS = 44;

  useEffect(() => {
    const resetSprint = () => {
      setSprinting(false);
      onSprint(false);
    };
    window.addEventListener('blur', resetSprint);
    return () => {
      window.removeEventListener('blur', resetSprint);
      onSprint(false);
    };
  }, [onSprint]);

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) {
      dx = (dx / dist) * MAX_RADIUS;
      dy = (dy / dist) * MAX_RADIUS;
    }
    setKnob({ x: dx, y: dy });
    const mapped = remapJoystick(dx / MAX_RADIUS, dy / MAX_RADIUS);
    onMove(mapped.x, mapped.z);
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerIdRef.current = e.pointerId;
    updateStick(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    updateStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const shotCircumference = 2 * Math.PI * 34;
  const shotOffset = shotCircumference * (1 - Math.min(1, shotCharge));
  const passCircumference = 2 * Math.PI * 28;
  const passOffset = passCircumference * (1 - Math.min(1, passCharge));

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-4 pb-4 sm:px-7 sm:pb-6">
      {/* LEFT: Analog Virtual Joystick (DLS style) */}
      <div
        ref={stickRef}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        aria-label="Joystick de déplacement"
        className="pointer-events-auto relative flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-full border-2 border-white/25 bg-[rgba(10,16,13,0.42)] touch-none"
      >
        {/* Subtle cardinal direction notches */}
        <div className="pointer-events-none absolute top-2 h-1.5 w-1.5 rounded-full bg-white/30" />
        <div className="pointer-events-none absolute bottom-2 h-1.5 w-1.5 rounded-full bg-white/30" />
        <div className="pointer-events-none absolute left-2 h-1.5 w-1.5 rounded-full bg-white/30" />
        <div className="pointer-events-none absolute right-2 h-1.5 w-1.5 rounded-full bg-white/30" />
        <div className="pointer-events-none h-12 w-12 rounded-full border border-white/15 bg-white/5" />

        {/* Thumb knob */}
        <div
          style={{
            transform: `translate(${knob.x}px, ${knob.y}px)`,
          }}
          className="pointer-events-none absolute h-12 w-12 sm:h-14 sm:w-14 rounded-full border-2 border-[#FCD116]/90 bg-[rgba(248,250,247,0.88)] shadow-lg"
        />
      </div>

      {/* RIGHT: DLS Action Cluster */}
      <div className="pointer-events-auto relative flex flex-col items-end gap-2.5">
        {/* Top row: Switch Player & Sprint */}
        <div className="flex items-center gap-3 pr-1">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onSwitchPlayer();
            }}
            aria-label="Changer de joueur"
            className="dls-btn flex h-12 px-3 items-center gap-1.5 justify-center rounded-full border border-white/30 bg-[rgba(11,18,14,0.74)] text-white/95 active:border-[#FCD116]"
          >
            <RefreshCw className="h-4 w-4" />
            <span className="font-display text-[11px] font-bold uppercase tracking-wide">Changer</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setSprinting(true);
              onSprint(true);
            }}
            onPointerUp={() => {
              setSprinting(false);
              onSprint(false);
            }}
            onPointerCancel={() => {
              setSprinting(false);
              onSprint(false);
            }}
            aria-label="Sprint"
            className={`dls-btn flex h-12 px-4 items-center justify-center rounded-full border text-xs font-display font-bold tracking-wider uppercase ${
              sprinting
                ? 'border-[#FCD116] bg-[#FCD116] text-[#0d1912]'
                : 'border-white/30 bg-[rgba(11,18,14,0.74)] text-white'
            }`}
          >
            Sprint
          </button>
        </div>

        {/* Bottom row: Primary soccer actions */}
        <div className="flex items-end gap-3">
          {/* Tackle (defending) / Lob (attacking) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTackleOrLob();
            }}
            className="dls-btn flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center rounded-full border-2 border-[#009E49]/90 bg-[rgba(0,115,54,0.86)] text-white shadow-md"
          >
            <span className="font-display text-xs sm:text-sm font-extrabold tracking-wide uppercase leading-none">
              {hasBall ? (isWingCrossZone ? 'Centre' : 'Lob') : 'Tacle'}
            </span>
          </button>

          {/* Pass */}
          <div className="relative">
            {passCharge > 0.05 && (
              <svg className="pointer-events-none absolute -inset-1 h-[calc(100%+8px)] w-[calc(100%+8px)] -rotate-90" viewBox="0 0 64 64">
                <circle
                  cx="32"
                  cy="32"
                  r="28"
                  fill="none"
                  stroke="#FCD116"
                  strokeWidth="4"
                  strokeDasharray={passCircumference}
                  strokeDashoffset={passOffset}
                />
              </svg>
            )}
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                onPassStart();
              }}
              onPointerUp={onPassEnd}
              onPointerCancel={onPassEnd}
              className="dls-btn flex h-16 w-16 sm:h-[70px] sm:w-[70px] flex-col items-center justify-center rounded-full border-2 border-white/80 bg-[rgba(18,92,155,0.88)] text-white shadow-md"
            >
              <span className="font-display text-xs sm:text-sm font-extrabold tracking-wide uppercase leading-none">
                {hasBall ? 'Passer' : 'Press'}
              </span>
            </button>
          </div>

          {/* Shoot (larger primary button with live power ring) */}
          <div className="relative">
            {shotCharge > 0.05 && (
              <svg className="pointer-events-none absolute -inset-1.5 h-[calc(100%+12px)] w-[calc(100%+12px)] -rotate-90" viewBox="0 0 76 76">
                <circle
                  cx="38"
                  cy="38"
                  r="34"
                  fill="none"
                  stroke="#FCD116"
                  strokeWidth="5"
                  strokeDasharray={shotCircumference}
                  strokeDashoffset={shotOffset}
                />
              </svg>
            )}
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                onShootStart();
              }}
              onPointerUp={onShootEnd}
              onPointerCancel={onShootEnd}
              className="dls-btn flex h-[74px] w-[74px] sm:h-20 sm:w-20 flex-col items-center justify-center rounded-full border-2 border-[#FCD116] bg-[rgba(207,33,36,0.92)] text-white shadow-lg"
            >
              <span className="font-display text-sm sm:text-base font-extrabold tracking-wider uppercase leading-none">
                {ballInAirNearUser ? 'Tête' : 'Tirer'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
