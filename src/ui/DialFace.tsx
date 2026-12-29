import { useRef, type PointerEvent } from 'react';

const CX = 160;
const CY = 148;
const R = 112;

export function dialPoint(value: number, radius = R): { x: number; y: number } {
  const t = Math.max(0, Math.min(100, value)) / 100;
  const angle = Math.PI * (1 - t);
  return { x: CX + radius * Math.cos(angle), y: CY - radius * Math.sin(angle) };
}

export function valueFromPoint(x: number, y: number): number {
  const dx = x - CX;
  const dy = CY - y;
  let angle = Math.atan2(dy, dx);
  if (angle < 0) angle = 0;
  if (angle > Math.PI) angle = Math.PI;
  return Math.round((1 - angle / Math.PI) * 100);
}

export interface DialMark {
  value: number;
  label: string;
  color: string;
}

export const DIAL_TARGET_COLOR = '#ffc857';

const DIAL_PLAYER_COLORS = [
  '#5dffb0',
  '#5b8cff',
  '#ff4fd8',
  '#ff8b98',
  '#c084fc',
  '#38bdf8',
  '#fb923c',
  '#a3e635',
  '#f472b6',
  '#818cf8',
  '#2dd4bf',
  '#f97316',
];

export function dialPlayerColor(index: number): string {
  return DIAL_PLAYER_COLORS[index % DIAL_PLAYER_COLORS.length]!;
}

export function dialPlayerColorsAreDistinct(count: number): boolean {
  const colors = Array.from({ length: count }, (_, index) => dialPlayerColor(index));
  return new Set(colors).size === count && colors.every((color) => color !== DIAL_TARGET_COLOR);
}

export function DialFace({
  left,
  right,
  value,
  marks = [],
  interactive = false,
  onChange,
}: {
  left: string;
  right: string;
  value: number;
  marks?: DialMark[];
  interactive?: boolean;
  onChange?: (value: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const needle = dialPoint(value);
  const arc = `M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`;

  function pointFromEvent(event: PointerEvent<SVGSVGElement>): number | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 320;
    const y = ((event.clientY - rect.top) / rect.height) * 190;
    return valueFromPoint(x, y);
  }

  return (
    <div className="dial-face" data-testid="dial-face">
      <svg
        ref={svgRef}
        viewBox="0 0 320 190"
        role="img"
        aria-label={`${left} to ${right}, ${value}`}
        onPointerDown={(event) => {
          if (!interactive || !onChange) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const next = pointFromEvent(event);
          if (next != null) onChange(next);
        }}
        onPointerMove={(event) => {
          if (!interactive || !onChange || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const next = pointFromEvent(event);
          if (next != null) onChange(next);
        }}
      >
        <defs>
          <linearGradient id="dial-spectrum" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#5b8cff" />
            <stop offset="50%" stopColor="#ffc857" />
            <stop offset="100%" stopColor="#ff5a6a" />
          </linearGradient>
        </defs>
        <path d={arc} fill="none" stroke="#2a3148" strokeWidth="22" strokeLinecap="round" />
        <path d={arc} fill="none" stroke="url(#dial-spectrum)" strokeWidth="14" strokeLinecap="round" />
        <line x1={CX} y1={CY} x2={needle.x} y2={needle.y} stroke="#f6f3ea" strokeWidth="4" strokeLinecap="round" />
        <circle cx={CX} cy={CY} r="8" fill="#f6f3ea" />
        <circle cx={needle.x} cy={needle.y} r="11" fill="#ffc857" stroke="#140b10" strokeWidth="2" />
        <text x={needle.x} y={Math.max(16, needle.y - 16)} textAnchor="middle" fill="#f6f3ea" fontSize="16" fontWeight="800">
          {value}
        </text>
        {marks.map((mark) => {
          const point = dialPoint(mark.value, R + 2);
          return (
            <g key={`${mark.label}-${mark.value}`}>
              <circle cx={point.x} cy={point.y} r="7" fill={mark.color} stroke="#0e101a" strokeWidth="2" />
            </g>
          );
        })}
        <text x="18" y="178" fill="#a7adc2" fontSize="13" fontWeight="700">
          {left}
        </text>
        <text x="302" y="178" textAnchor="end" fill="#a7adc2" fontSize="13" fontWeight="700">
          {right}
        </text>
      </svg>
    </div>
  );
}
