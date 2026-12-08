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

/** Procedural passport stamp (spec §6.4): shape, ink and tilt come from the airport + date. */
export function Stamp({ country, iata, date, animate }: StampProps) {
  const h = hash(`${iata}${date}`);
  const ink = INKS[h % INKS.length] ?? '#1d4ed8';
  const shape = SHAPES[(h >>> 4) % SHAPES.length] ?? 'circle';
  const rot = ((h >>> 8) % 25) - 12;
  const common = { fill: 'none', stroke: ink, strokeWidth: 3 };
  return (
    <svg
      viewBox="0 0 120 120"
      role="img"
      aria-label={t().stamp(country, iata, date)}
      className={`h-36 w-36 ${animate ? 'stamp-in' : ''}`}
      style={{ '--rot': `${rot}deg`, transform: `rotate(${rot}deg)` } as React.CSSProperties}
    >
      {shape === 'circle' && (
        <>
          <circle cx={60} cy={60} r={54} {...common} />
          <circle cx={60} cy={60} r={46} {...common} strokeWidth={1.5} />
        </>
      )}
      {shape === 'rect' && (
        <>
          <rect x={8} y={22} width={104} height={76} rx={8} {...common} />
          <rect x={14} y={28} width={92} height={64} rx={5} {...common} strokeWidth={1.5} />
        </>
      )}
      {shape === 'hex' && (
        <polygon
          points="60,6 107,33 107,87 60,114 13,87 13,33"
          {...common}
          strokeLinejoin="round"
        />
      )}
      {shape === 'oval' && <ellipse cx={60} cy={60} rx={56} ry={40} {...common} />}
      <g fill={ink} textAnchor="middle" fontFamily="var(--font-mono)" fontWeight={700}>
        {/* textLength keeps every line inside the smallest shape, whatever the font. */}
        <text x={60} y={46} fontSize={10} textLength={78} lengthAdjust="spacingAndGlyphs">
          GİRİŞ · ARRIVED
        </text>
        <text x={60} y={72} fontSize={26}>
          {country}
        </text>
        <text x={60} y={88} fontSize={10} textLength={76} lengthAdjust="spacingAndGlyphs">
          {iata} · {date}
        </text>
      </g>
    </svg>
  );
}
