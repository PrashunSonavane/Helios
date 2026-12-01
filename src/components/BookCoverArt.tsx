import { useState } from 'react';

interface BookCoverArtProps {
  title: string;
  author: string;
  coverUrl?: string;
  percent?: number;
  size?: 'sm' | 'md';
}

const COVER_PALETTES = [
  {
    bg: 'from-[#0D1B2A] via-[#13293D] to-[#0B1320]',
    accent: 'text-sky-300',
    line: 'border-sky-400/35',
    bar: 'bg-sky-400',
  },
  {
    bg: 'from-[#111B2E] via-[#1B2B4B] to-[#0B111E]',
    accent: 'text-indigo-300',
    line: 'border-indigo-400/35',
    bar: 'bg-indigo-400',
  },
  {
    bg: 'from-[#0B1F24] via-[#12323A] to-[#091519]',
    accent: 'text-teal-300',
    line: 'border-teal-400/35',
    bar: 'bg-teal-400',
  },
  {
    bg: 'from-[#1D1A14] via-[#2B2418] to-[#110F0B]',
    accent: 'text-amber-300',
    line: 'border-amber-400/35',
    bar: 'bg-amber-400',
  },
  {
    bg: 'from-[#181629] via-[#241F3E] to-[#0F0E1B]',
    accent: 'text-violet-300',
    line: 'border-violet-400/35',
    bar: 'bg-violet-400',
  },
];

function hashTitle(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (h * 31 + text.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function BookCoverArt({
  title,
  author,
  coverUrl,
  percent,
  size = 'md',
}: BookCoverArtProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const palette = COVER_PALETTES[hashTitle(title || 'Helios') % COVER_PALETTES.length];
  const dims = size === 'sm' ? 'w-12 h-16' : 'w-20 h-28 sm:w-22 sm:h-32';

  if (coverUrl && !imgFailed) {
    return (
      <div
        className={`${dims} shrink-0 rounded-lg overflow-hidden border border-slate-200 dark:border-sky-400/20 bg-slate-100 dark:bg-[#0B111E] relative shadow-sm`}
      >
        <img
          src={coverUrl}
          alt={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
        {typeof percent === 'number' && percent > 0 && (
          <div className="absolute bottom-0 inset-x-0 h-1 bg-slate-950/60">
            <div className="h-full bg-sky-400 transition-all" style={{ width: `${Math.min(100, percent)}%` }} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`${dims} shrink-0 rounded-lg overflow-hidden border border-slate-300/60 dark:border-sky-400/25 bg-gradient-to-br ${palette.bg} relative flex flex-col justify-between p-2 shadow-sm select-none`}
      aria-label={`Typographic cover for ${title}`}
    >
      {/* Subtle J.A.R.V.I.S. technical grid hairline */}
      <div
        className={`absolute inset-1.5 rounded border ${palette.line} pointer-events-none opacity-60`}
      />
      <div className="relative z-10 flex items-center justify-between">
        <span className={`text-[8px] font-mono uppercase tracking-[0.18em] ${palette.accent}`}>
          VOL
        </span>
        <span className="text-[8px] font-mono text-slate-400 tabular-nums">
          {typeof percent === 'number' ? `${percent}%` : '—'}
        </span>
      </div>

      <div className="relative z-10 space-y-1 my-auto py-0.5">
        <p
          className={`font-display font-semibold text-white leading-tight line-clamp-3 ${
            size === 'sm' ? 'text-[9px]' : 'text-[11px]'
          }`}
        >
          {title}
        </p>
        {size !== 'sm' && (
          <p className="text-[9px] text-slate-300/80 line-clamp-1 font-sans">{author}</p>
        )}
      </div>

      <div className="relative z-10 h-0.5 w-full bg-white/10 rounded-full overflow-hidden">
        <div
          className={`h-full ${palette.bar}`}
          style={{ width: `${Math.min(100, Math.max(8, percent ?? 15))}%` }}
        />
      </div>
    </div>
  );
}
