import { useId } from 'react';
import { hash } from '../terminal/ticket';
import { t } from '../i18n';

const INKS = ['#1d4ed8', '#b91c1c', '#047857', '#6d28d9', '#0f766e', '#9a3412'];
const SHAPES = ['circle', 'rect', 'hex', 'oval'] as const;

export interface StampProps {
  country: string;
  iata: string;
  /** Shown as-is, e.g. "04.12.2026". */
  date: string;
  animate?: boolean;
}

/** Procedural passport stamp (spec §6.4): shape, ink, subtle rubber-ink texture and tilt. */
export function Stamp({ country, iata, date, animate }: StampProps) {
  const filterId = useId();
  const h = hash(`${iata}${date}`);
  const ink = INKS[h % INKS.length] ?? '#1d4ed8';
  const shape = SHAPES[(h >>> 4) % SHAPES.length] ?? 'circle';
  const rot = ((h >>> 8) % 25) - 12;
  const seed = (h >>> 12) % 97;
  const common = { fill: 'none', stroke: ink, strokeWidth: 3 };
  return (
    <svg
      viewBox="0 0 120 120"
      role="img"
      aria-label={t().stamp(country, iata, date)}
      className={`h-36 w-36 ${animate ? 'stamp-in' : ''}`}
      style={{ '--rot': `${rot}deg`, transform: `rotate(${rot}deg)` } as React.CSSProperties}
    >
      <defs>
        <filter id={filterId} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.16"
            numOctaves="2"
            seed={seed}
            result="n"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="1.6"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
      <g filter={`url(#${filterId})`} opacity="0.9">
        {shape === 'circle' && (
          <>
            <circle cx={60} cy={60} r={54} {...common} />
            <circle cx={60} cy={60} r={46} {...common} strokeWidth={1.5} strokeDasharray="4 2" />
          </>
        )}
        {shape === 'rect' && (
          <>
            <rect x={8} y={20} width={104} height={80} rx={8} {...common} />
            <rect x={14} y={26} width={92} height={68} rx={5} {...common} strokeWidth={1.5} />
          </>
        )}
        {shape === 'hex' && (
          <>
            <polygon
              points="60,6 107,33 107,87 60,114 13,87 13,33"
              {...common}
              strokeLinejoin="round"
            />
            <polygon
              points="60,13 101,37 101,83 60,107 19,83 19,37"
              {...common}
              strokeWidth={1.4}
              strokeLinejoin="round"
            />
          </>
        )}
        {shape === 'oval' && (
          <>
            <ellipse cx={60} cy={60} rx={56} ry={42} {...common} />
            <ellipse cx={60} cy={60} rx={50} ry={36} {...common} strokeWidth={1.4} />
          </>
        )}
        {/* Small aviation emblem at top */}
        <path
          fill={ink}
          d="M60 27.5l1.1 3.6 4.4 2.1v1.2l-4.4-1.1v2.6l1.4 1.1v.9L60 37.2l-2.5.7v-.9l1.4-1.1v-2.6l-4.4 1.1v-1.2l4.4-2.1z"
        />
        <g fill={ink} textAnchor="middle" fontFamily="var(--font-mono)" fontWeight={700}>
          {/* textLength keeps every line inside the smallest shape, whatever the font. */}
          <text x={60} y={48} fontSize={9.5} textLength={76} lengthAdjust="spacingAndGlyphs">
            GİRİŞ · ARRIVED
          </text>
          <text x={60} y={73} fontSize={25}>
            {country}
          </text>
          <text x={60} y={89} fontSize={9.5} textLength={74} lengthAdjust="spacingAndGlyphs">
            {iata} · {date}
          </text>
        </g>
      </g>
    </svg>
  );
}
