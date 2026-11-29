interface KairoCoreEmblemProps {
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
}

const SIZE_MAP = {
  sm: 26,
  md: 42,
  lg: 58,
};

export function KairoCoreEmblem({ size = 'md', active = false }: KairoCoreEmblemProps) {
  const px = SIZE_MAP[size];

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0 kairo-core-halo"
    >
      {/* Subtle radial calibration ticks (North, East, South, West) */}
      <g className="stroke-cyan-500/45 dark:stroke-cyan-400/55" strokeWidth="1.25" strokeLinecap="round">
        <line x1="32" y1="2" x2="32" y2="6" />
        <line x1="32" y1="58" x2="32" y2="62" />
        <line x1="2" y1="32" x2="6" y2="32" />
        <line x1="58" y1="32" x2="62" y2="32" />
      </g>

      {/* Outer segmented holographic HUD arc */}
      <circle
        cx="32"
        cy="32"
        r="26"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="22 8 6 8 14 8"
        strokeLinecap="round"
        className={`text-sky-600/75 dark:text-cyan-400/85 ${
          active ? 'kairo-ring-fast' : 'kairo-ring-cw'
        }`}
      />

      {/* Fine calibration hair-ring */}
      <circle
        cx="32"
        cy="32"
        r="21"
        stroke="currentColor"
        strokeWidth="0.85"
        strokeDasharray="2 5"
        className="text-sky-500/40 dark:text-cyan-300/45"
      />

      {/* Middle counter-rotating precision telemetry track */}
      <circle
        cx="32"
        cy="32"
        r="16"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="16 10 6 10"
        strokeLinecap="round"
        className="text-sky-600/60 dark:text-sky-300/75 kairo-ring-ccw"
      />

      {/* Inner arc-reactor ring */}
      <circle
        cx="32"
        cy="32"
        r="9.5"
        stroke="currentColor"
        strokeWidth="1.75"
        className="text-sky-600 dark:text-cyan-300"
      />

      {/* Soft translucent core aura */}
      <circle cx="32" cy="32" r="6" className="fill-sky-500/15 dark:fill-cyan-400/20" />

      {/* Center focal point */}
      <circle cx="32" cy="32" r="2.75" className="fill-sky-600 dark:fill-cyan-300" />
    </svg>
  );
}
