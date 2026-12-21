/**
 * Three alcoves side by side: two sealed, one open and lit. The product in a
 * single picture — one shared device, separate spaces, one person's open.
 * Decorative only; the text beside it carries the meaning.
 */
const ARCHES = [
  { x: 22, hue: 18, open: false },
  { x: 120, hue: 205, open: true },
  { x: 218, hue: 275, open: false },
];

const W = 80;   // arch width
const TOP = 34; // top of the arch curve
const BASE = 168;

function archPath(x: number) {
  const r = W / 2;
  return `M${x} ${BASE} V${TOP + r} A${r} ${r} 0 0 1 ${x + W} ${TOP + r} V${BASE}`;
}

export default function AlcoveArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 320 196" aria-hidden="true" focusable="false">
      <defs>
        {ARCHES.map(({ hue, open }) => (
          <linearGradient key={hue} id={`aa-fill-${hue}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={`hsl(${hue} 80% 70%)`} stopOpacity={open ? 0.95 : 0.16} />
            <stop offset="1" stopColor={`hsl(${hue} 70% 45%)`} stopOpacity={open ? 0.25 : 0.04} />
          </linearGradient>
        ))}
        <radialGradient id="aa-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="hsl(205 90% 70%)" stopOpacity="0.75" />
          <stop offset="1" stopColor="hsl(205 90% 60%)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="aa-floor" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset="0.5" stopColor="currentColor" stopOpacity="0.35" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        <filter id="aa-blur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
      </defs>

      {/* light spilling out of the open alcove */}
      <ellipse className="aa-glow" cx="160" cy="112" rx="96" ry="78" fill="url(#aa-glow)" filter="url(#aa-blur)" />

      {ARCHES.map(({ x, hue, open }) => (
        <g key={hue}>
          <path d={archPath(x)} fill={`url(#aa-fill-${hue})`} />
          <path
            d={archPath(x)}
            fill="none"
            stroke={`hsl(${hue} 70% ${open ? 72 : 60}%)`}
            strokeOpacity={open ? 1 : 0.55}
            strokeWidth={open ? 2.5 : 1.75}
            strokeLinecap="round"
          />
          {open ? (
            <g className="aa-open">
              <circle cx={x + W / 2} cy={110} r="9" fill="hsl(40 100% 92%)" />
              <circle cx={x + W / 2} cy={110} r="16" fill="hsl(40 100% 85%)" opacity="0.25" />
            </g>
          ) : (
            <g transform={`translate(${x + W / 2 - 8} ${100})`} stroke={`hsl(${hue} 60% 66%)`} strokeOpacity="0.8" fill="none" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <rect x="1" y="7" width="14" height="11" rx="2.5" />
              <path d="M4 7V4.5a4 4 0 0 1 8 0V7" />
            </g>
          )}
        </g>
      ))}

      {/* floor and soft reflection */}
      <rect x="6" y={BASE} width="308" height="1.5" fill="url(#aa-floor)" />
      <ellipse cx="160" cy={BASE + 10} rx="44" ry="5" fill="hsl(205 90% 70%)" opacity="0.18" filter="url(#aa-blur)" />
    </svg>
  );
}
