import type { FlightSample } from '@skyfocus/flight-core';

type Rgb = [number, number, number];
const mixRgb = (a: Rgb, b: Rgb, k: number): string => {
  const t = Math.max(0, Math.min(1, k));
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r} ${g} ${bl})`;
};
const mixRgbTriple = (night: Rgb, dayCol: Rgb, duskCol: Rgb, day: number, dusk: number): string => {
  const base: Rgb = [
    night[0] + (dayCol[0] - night[0]) * day,
    night[1] + (dayCol[1] - night[1]) * day,
    night[2] + (dayCol[2] - night[2]) * day,
  ];
  return mixRgb(base, duskCol, dusk * 0.45);
};

/**
 * Day/night-adaptive airliner cabin window surround (window camera mode).
 * Softly dims into a dark restful cabin interior at night and warms at sunset,
 * with a recessed bezel, pulled-up blind edge, glass reflection streak and acrylic breather hole.
 */
export function CabinWindow({ day, dusk }: { day: number; dusk: number }) {
  const wallOuter = mixRgbTriple([15, 20, 31], [192, 198, 208], [138, 114, 106], day, dusk);
  const wallInner = mixRgbTriple([26, 33, 48], [218, 223, 231], [176, 146, 132], day, dusk);
  const rimHighlight = mixRgbTriple([48, 58, 78], [242, 245, 249], [224, 186, 158], day, dusk);
  const rimShadow = mixRgbTriple([6, 9, 15], [108, 116, 130], [72, 54, 52], day, dusk);
  const shadeColor = mixRgbTriple([34, 42, 58], [230, 234, 240], [196, 168, 152], day, dusk);
  const glassGlintOpacity = 0.04 + 0.08 * day + 0.06 * dusk;

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[1] overflow-hidden">
      <svg viewBox="0 0 1000 700" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
        <defs>
          <radialGradient id="sf-cabin-wall" cx="50%" cy="48%" r="65%">
            <stop offset="32%" stopColor={wallInner} />
            <stop offset="100%" stopColor={wallOuter} />
          </radialGradient>
          <linearGradient id="sf-bezel" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={rimShadow} />
            <stop offset="48%" stopColor={wallInner} />
            <stop offset="100%" stopColor={rimHighlight} />
          </linearGradient>
          <linearGradient id="sf-glass-glint" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="42%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="49%" stopColor="#ffffff" stopOpacity={glassGlintOpacity} />
            <stop offset="56%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <mask id="sf-window-cutout">
            <rect width="1000" height="700" fill="#ffffff" />
            <rect x="290" y="95" width="420" height="510" rx="190" ry="190" fill="#000000" />
          </mask>
          <clipPath id="sf-window-pane">
            <rect x="290" y="95" width="420" height="510" rx="190" ry="190" />
          </clipPath>
        </defs>

        {/* Subtle interior vignette inside the glass aperture */}
        <g clipPath="url(#sf-window-pane)">
          <rect x="290" y="95" width="420" height="510" fill="url(#sf-glass-glint)" />
          {/* Slightly tucked window shade lip at the very top */}
          <rect x="290" y="88" width="420" height="24" fill={shadeColor} opacity="0.95" />
          <rect x="466" y="106" width="68" height="4" rx="2" fill={rimShadow} opacity="0.55" />
          {/* Inner acrylic depth shadow along the frame */}
          <rect
            x="290"
            y="95"
            width="420"
            height="510"
            rx="190"
            ry="190"
            fill="none"
            stroke="#000000"
            strokeOpacity="0.42"
            strokeWidth="20"
          />
          {/* Classic tiny airliner breather hole near the bottom of the inner pane */}
          <circle
            cx="500"
            cy="566"
            r="2.2"
            fill="#ffffff"
            fillOpacity="0.22"
            stroke="#000000"
            strokeOpacity="0.35"
            strokeWidth="0.8"
          />
        </g>

        {/* Cabin wall with window cutout */}
        <g mask="url(#sf-window-cutout)">
          <rect width="1000" height="700" fill="url(#sf-cabin-wall)" />
          {/* Vertical cabin panel seams */}
          <line
            x1="150"
            y1="0"
            x2="150"
            y2="700"
            stroke={rimShadow}
            strokeOpacity="0.22"
            strokeWidth="1.5"
          />
          <line
            x1="850"
            y1="0"
            x2="850"
            y2="700"
            stroke={rimShadow}
            strokeOpacity="0.22"
            strokeWidth="1.5"
          />
          {/* Soft ambient vignette around the cabin edges */}
          <rect width="1000" height="700" fill="radial-gradient(transparent, #000)" opacity="0" />
        </g>

        {/* Molded recessed window frame bezel */}
        <rect
          x="278"
          y="83"
          width="444"
          height="534"
          rx="202"
          ry="202"
          fill="none"
          stroke="url(#sf-bezel)"
          strokeWidth="24"
        />
        <rect
          x="266"
          y="71"
          width="468"
          height="558"
          rx="214"
          ry="214"
          fill="none"
          stroke={rimShadow}
          strokeOpacity="0.35"
          strokeWidth="2"
        />
        <rect
          x="291"
          y="96"
          width="418"
          height="508"
          rx="189"
          ry="189"
          fill="none"
          stroke={rimHighlight}
          strokeOpacity="0.35"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}

const CARDINAL: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };

/**
 * Translucent green aviation Head-Up Display for cockpit camera mode:
 * heading tape, artificial horizon / pitch ladder, bank angle arc, flight-path vector, and tape readouts.
 */
export function CockpitHud({ sample, hidden }: { sample: FlightSample; hidden: boolean }) {
  const hdg = ((sample.headingDeg % 360) + 360) % 360;
  const pitchOffset = Math.max(-25, Math.min(25, sample.pitchDeg)) * 5.2; // px per degree
  const bank = Math.max(-40, Math.min(40, sample.bankDeg));
  const baseTick = Math.floor(hdg / 5) * 5;
  const ticks: { deg: number; x: number; major: boolean; label: string | null }[] = [];
  for (let d = baseTick - 30; d <= baseTick + 35; d += 5) {
    const norm = ((d % 360) + 360) % 360;
    const diff = d - hdg;
    const x = 180 + diff * 4.5;
    if (x < 30 || x > 330) continue;
    const major = norm % 10 === 0;
    const label = major ? (CARDINAL[norm] ?? String(norm / 10).padStart(2, '0')) : null;
    ticks.push({ deg: d, x, major, label });
  }

  const fade = `fade-ui ${hidden ? 'opacity-0 pointer-events-none' : 'opacity-100'}`;

  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 ${fade}`}>
      {/* Center translucent green HUD glass */}
      <div className="absolute inset-0 flex items-center justify-center">
        <svg
          viewBox="0 0 360 300"
          className="h-[min(58vh,360px)] w-[min(86vw,420px)] text-emerald-300/85 drop-shadow-[0_0_6px_rgba(52,211,153,0.45)]"
        >
          <defs>
            <clipPath id="sf-hud-pitch">
              <rect x="64" y="62" width="232" height="176" rx="18" />
            </clipPath>
          </defs>

          {/* Heading tape */}
          <g stroke="currentColor" fill="currentColor" fontFamily="var(--font-mono)">
            <line x1="40" y1="36" x2="320" y2="36" strokeWidth="1" strokeOpacity="0.55" />
            {ticks.map((tk) => (
              <g key={tk.deg} transform={`translate(${tk.x.toFixed(1)}, 36)`}>
                <line y1="0" y2={tk.major ? -7 : -4} strokeWidth="1.2" />
                {tk.label && (
                  <text y="-11" textAnchor="middle" fontSize="9" opacity="0.9">
                    {tk.label}
                  </text>
                )}
              </g>
            ))}
            {/* Lubber pointer */}
            <polygon points="180,37 176,44 184,44" fill="currentColor" />
          </g>

          {/* Bank angle scale arc */}
          <g transform="translate(180, 150)" stroke="currentColor" fill="none">
            <path d="M -52 -72 A 89 89 0 0 1 52 -72" strokeWidth="1" strokeOpacity="0.5" />
            {[-30, -20, -10, 0, 10, 20, 30].map((a) => (
              <line
                key={a}
                x1="0"
                y1="-89"
                x2="0"
                y2={a === 0 ? -96 : -94}
                strokeWidth={a === 0 ? 1.6 : 1.1}
                transform={`rotate(${a})`}
              />
            ))}
            {/* Moving roll triangle */}
            <polygon
              points="0,-88 -4,-81 4,-81"
              fill="currentColor"
              transform={`rotate(${(-bank).toFixed(1)})`}
            />
          </g>

          {/* Clipped artificial horizon & pitch ladder */}
          <g clipPath="url(#sf-hud-pitch)">
            <g
              transform={`translate(180, 150) rotate(${(-bank).toFixed(1)}) translate(0, ${pitchOffset.toFixed(1)})`}
              stroke="currentColor"
              fill="currentColor"
              fontFamily="var(--font-mono)"
            >
              {/* Artificial horizon line with central gap */}
              <line x1="-110" y1="0" x2="-22" y2="0" strokeWidth="1.4" strokeOpacity="0.85" />
              <line x1="22" y1="0" x2="110" y2="0" strokeWidth="1.4" strokeOpacity="0.85" />
              {/* Pitch bars every 5° */}
              {[-15, -10, -5, 5, 10, 15].map((deg) => {
                const y = -deg * 5.2;
                const neg = deg < 0;
                const w = Math.abs(deg) % 10 === 0 ? 44 : 28;
                return (
                  <g key={deg} opacity="0.72">
                    <line
                      x1={-w}
                      y1={y}
                      x2={-14}
                      y2={y}
                      strokeWidth="1.2"
                      strokeDasharray={neg ? '4 3' : undefined}
                    />
                    <line
                      x1={14}
                      y1={y}
                      x2={w}
                      y2={y}
                      strokeWidth="1.2"
                      strokeDasharray={neg ? '4 3' : undefined}
                    />
                    <line x1={-w} y1={y} x2={-w} y2={y + (neg ? -5 : 5)} strokeWidth="1.2" />
                    <line x1={w} y1={y} x2={w} y2={y + (neg ? -5 : 5)} strokeWidth="1.2" />
                    {Math.abs(deg) % 10 === 0 && (
                      <>
                        <text x={-w - 6} y={y + 3} textAnchor="end" fontSize="8">
                          {Math.abs(deg)}
                        </text>
                        <text x={w + 6} y={y + 3} textAnchor="start" fontSize="8">
                          {Math.abs(deg)}
                        </text>
                      </>
                    )}
                  </g>
                );
              })}
            </g>
          </g>

          {/* Fixed center boresight / Flight Path Vector */}
          <g transform="translate(180, 150)" stroke="currentColor" fill="none" strokeWidth="1.6">
            <circle r="6" />
            <line x1="-16" y1="0" x2="-6" y2="0" />
            <line x1="6" y1="0" x2="16" y2="0" />
            <line x1="0" y1="-6" x2="0" y2="-13" />
          </g>
        </svg>
      </div>

      {/* Compact instrument bar above the bottom controls */}
      <div className="absolute inset-x-0 bottom-28 mx-auto flex w-fit gap-5 rounded-md border border-emerald-400/35 bg-black/35 px-4 py-1.5 font-mono text-sm text-emerald-300 tabular-nums backdrop-blur-sm">
        <span>GS {Math.round(sample.gsKt)}</span>
        <span>HDG {String(Math.round(hdg) % 360).padStart(3, '0')}</span>
        <span>ALT {Math.round(sample.altFt / 10) * 10}</span>
        <span>VS {Math.round(sample.vsFpm / 100) * 100}</span>
      </div>
    </div>
  );
}

/** Monochrome inline icons for flight HUD controls (consistent across OSes). */
export function CameraIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="inline-block h-4 w-4 shrink-0 align-[-0.18em]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      aria-hidden
    >
      <rect x="2.2" y="5.2" width="10.8" height="9.6" rx="2" />
      <path d="M13 8.2L17.8 5.6v8.8L13 11.8z" strokeLinejoin="round" />
    </svg>
  );
}

export function SoundIcon({ muted }: { muted: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="inline-block h-4 w-4 shrink-0 align-[-0.18em]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3.2 7.8h3l4.1-3.3v11l-4.1-3.3h-3z" />
      {muted ? (
        <path d="M13.6 7.5l3.8 5M17.4 7.5l-3.8 5" />
      ) : (
        <>
          <path d="M13.5 7.2a4 4 0 0 1 0 5.6" />
          <path d="M15.8 5a7 7 0 0 1 0 10" />
        </>
      )}
    </svg>
  );
}
