interface KairoCoreEmblemProps {
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
}

const SIZE_MAP = {
  sm: 24,
  md: 40,
  lg: 56,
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
      className="shrink-0"
    >
      {/* Outer segmented HUD arc */}
      <circle
        cx="32"
        cy="32"
        r="28"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="24 10 8 10"
        strokeLinecap="round"
        className={`text-sky-500/70 dark:text-sky-400/75 ${
          active ? 'kairo-ring-fast' : 'kairo-ring-cw'
        }`}
      />
      {/* Middle precision track */}
      <circle
        cx="32"
        cy="32"
        r="20"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeDasharray="14 8"
        strokeLinecap="round"
        className="text-sky-600/50 dark:text-sky-300/60 kairo-ring-ccw"
      />
      {/* Inner core ring */}
      <circle
        cx="32"
        cy="32"
        r="11"
        stroke="currentColor"
        strokeWidth="1.75"
        className="text-sky-600 dark:text-sky-400"
      />
      {/* Geometric center reticle */}
      <circle cx="32" cy="32" r="3.25" className="fill-sky-600 dark:fill-sky-300" />
    </svg>
  );
}
