import React from 'react';
import type { ArtworkTheme } from '../types/video';

interface VideoPosterArtworkProps {
  theme?: ArtworkTheme;
  title: string;
  category: string;
}

export const VideoPosterArtwork: React.FC<VideoPosterArtworkProps> = ({
  theme = 'custom-fallback',
  title,
  category,
}) => {
  switch (theme) {
    case 'tech-gpu':
      return (
        <svg
          viewBox="0 0 640 360"
          className="h-full w-full object-cover"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="gpu-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0b1220" />
              <stop offset="55%" stopColor="#13223f" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
            <linearGradient id="gpu-beam" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.1" />
              <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#818cf8" stopOpacity="0.15" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" fill="url(#gpu-bg)" />
          <g opacity="0.22" stroke="#38bdf8" strokeWidth="1">
            {Array.from({ length: 12 }).map((_, i) => (
              <line key={`v-${i}`} x1={i * 58} y1="0" x2={i * 58} y2="360" />
            ))}
            {Array.from({ length: 7 }).map((_, i) => (
              <line key={`h-${i}`} x1="0" y1={i * 56} x2="640" y2={i * 56} />
            ))}
          </g>
          <polygon points="180,260 320,90 460,260" fill="#1e293b" stroke="#38bdf8" strokeWidth="2.5" />
          <polygon points="235,235 320,130 405,235" fill="#0f172a" stroke="#60a5fa" strokeWidth="1.5" />
          <circle cx="320" cy="195" r="38" fill="none" stroke="url(#gpu-beam)" strokeWidth="4" />
          <circle cx="320" cy="195" r="14" fill="#38bdf8" opacity="0.85" />
          <path d="M90 280 Q 320 215 550 280" fill="none" stroke="#818cf8" strokeWidth="2" opacity="0.7" />
        </svg>
      );

    case 'news-fiber':
      return (
        <svg
          viewBox="0 0 640 360"
          className="h-full w-full object-cover"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="fiber-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#091524" />
              <stop offset="100%" stopColor="#172538" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" fill="url(#fiber-bg)" />
          <circle cx="320" cy="180" r="130" fill="none" stroke="#334155" strokeWidth="1.5" />
          <ellipse cx="320" cy="180" rx="130" ry="48" fill="none" stroke="#475569" strokeWidth="1.2" />
          <ellipse cx="320" cy="180" rx="55" ry="130" fill="none" stroke="#475569" strokeWidth="1.2" />
          <path d="M70 210 C 170 110, 290 250, 410 140 C 470 90, 530 145, 585 125" fill="none" stroke="#f43f5e" strokeWidth="3.5" />
          <path d="M60 245 C 185 180, 295 270, 445 190 C 505 160, 555 185, 600 175" fill="none" stroke="#38bdf8" strokeWidth="2.5" opacity="0.85" />
          <circle cx="195" cy="154" r="6" fill="#f43f5e" />
          <circle cx="410" cy="140" r="6" fill="#f43f5e" />
          <circle cx="315" cy="226" r="5" fill="#38bdf8" />
        </svg>
      );

    case 'news-transit':
      return (
        <svg
          viewBox="0 0 640 360"
          className="h-full w-full object-cover"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="transit-bg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#18181b" />
              <stop offset="100%" stopColor="#27272a" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" fill="url(#transit-bg)" />
          <path d="M0 285 L220 190 L420 190 L640 285" fill="#111827" stroke="#52525b" strokeWidth="2" />
          <line x1="320" y1="190" x2="320" y2="360" stroke="#f59e0b" strokeWidth="3" strokeDasharray="16 14" />
          <path d="M120 165 Q 320 95 520 165" fill="none" stroke="#38bdf8" strokeWidth="2" opacity="0.7" />
          <path d="M170 145 Q 320 85 470 145" fill="none" stroke="#38bdf8" strokeWidth="1.5" opacity="0.45" />
          <rect x="250" y="160" width="140" height="58" rx="14" fill="#3f3f46" stroke="#a1a1aa" strokeWidth="2" />
          <circle cx="282" cy="218" r="14" fill="#18181b" stroke="#e4e4e7" strokeWidth="3" />
          <circle cx="358" cy="218" r="14" fill="#18181b" stroke="#e4e4e7" strokeWidth="3" />
        </svg>
      );

    case 'music-acoustics':
      return (
        <svg
          viewBox="0 0 640 360"
          className="h-full w-full object-cover"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="music-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1a102b" />
              <stop offset="100%" stopColor="#2e1065" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" fill="url(#music-bg)" />
          {Array.from({ length: 24 }).map((_, i) => {
            const h = 36 + Math.abs(Math.sin(i * 0.55)) * 165;
            return (
              <rect
                key={i}
                x={64 + i * 22}
                y={180 - h / 2}
                width="12"
                height={h}
                rx="6"
                fill={i % 2 === 0 ? '#a855f7' : '#f472b6'}
                opacity={0.7 + (i % 3) * 0.1}
              />
            );
          })}
          <circle cx="320" cy="180" r="145" fill="none" stroke="#c084fc" strokeWidth="1.2" opacity="0.25" />
        </svg>
      );

    case 'edu-physics':
      return (
        <svg
          viewBox="0 0 640 360"
          className="h-full w-full object-cover"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="edu-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#082f49" />
              <stop offset="100%" stopColor="#111827" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" fill="url(#edu-bg)" />
          <path d="M60 250 C 160 250, 220 110, 320 110 C 420 110, 480 250, 580 250" fill="none" stroke="#22d3ee" strokeWidth="3" />
          <path d="M60 215 C 180 215, 240 145, 320 145 C 400 145, 460 215, 580 215" fill="none" stroke="#38bdf8" strokeWidth="2" strokeDasharray="6 6" opacity="0.7" />
          <circle cx="320" cy="110" r="10" fill="#facc15" />
          <line x1="320" y1="110" x2="430" y2="110" stroke="#facc15" strokeWidth="2" />
          <polygon points="430,104 445,110 430,116" fill="#facc15" />
          <line x1="60" y1="275" x2="580" y2="275" stroke="#475569" strokeWidth="1.5" />
        </svg>
      );

    case 'gaming-rally':
      return (
        <svg
          viewBox="0 0 640 360"
          className="h-full w-full object-cover"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="rally-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2b0b0e" />
              <stop offset="60%" stopColor="#450a0a" />
              <stop offset="100%" stopColor="#18181b" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" fill="url(#rally-bg)" />
          <polygon points="0,250 180,155 310,205 460,120 640,210 640,360 0,360" fill="#18181b" opacity="0.78" />
          <path d="M90 360 L290 210 L350 210 L550 360" fill="#27272a" />
          <line x1="320" y1="210" x2="320" y2="360" stroke="#ef4444" strokeWidth="4" strokeDasharray="18 12" />
          <circle cx="485" cy="95" r="36" fill="#f97316" opacity="0.85" />
        </svg>
      );

    case 'custom-fallback':
    default:
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-neutral-800 via-neutral-900 to-black p-6 text-center">
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white">
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
              <path d="M8 5.14v14l11-7-11-7z" />
            </svg>
          </div>
          <p className="line-clamp-2 max-w-xs text-xs font-medium text-neutral-300">
            {title || category}
          </p>
        </div>
      );
  }
};
