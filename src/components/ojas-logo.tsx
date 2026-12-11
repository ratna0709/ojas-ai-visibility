/** OJAS mark: a glowing sphere with a radar sweep, an orbit ring and a spark (from the brand artwork). */
export function OjasMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id="ojas-sphere" x1="10" y1="8" x2="54" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#38bdf8" />
          <stop offset="0.5" stopColor="#6366f1" />
          <stop offset="1" stopColor="#a855f7" />
        </linearGradient>
        <linearGradient id="ojas-orbit" x1="4" y1="40" x2="60" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#c084fc" />
          <stop offset="1" stopColor="#38bdf8" />
        </linearGradient>
        <radialGradient id="ojas-core" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="30" cy="32" r="20" fill="url(#ojas-sphere)" />
      <circle cx="30" cy="32" r="13" fill="#0b1026" opacity="0.85" />
      <circle cx="30" cy="32" r="8.5" fill="none" stroke="#818cf8" strokeOpacity="0.6" strokeWidth="1" />
      <path d="M30 19v26M17 32h26" stroke="#818cf8" strokeOpacity="0.45" strokeWidth="0.8" />
      <path d="M30 32 L40 23 A13 13 0 0 1 43 32 Z" fill="#38bdf8" opacity="0.55" />
      <circle cx="30" cy="32" r="4" fill="url(#ojas-core)" />
      <circle cx="30" cy="32" r="1.6" fill="#fff" />
      <path d="M6 44c6 6 30 2 46-12 6-5 8-9 6-11" fill="none" stroke="url(#ojas-orbit)" strokeWidth="3" strokeLinecap="round" />
      <path d="M53 6l1.4 3.6L58 11l-3.6 1.4L53 16l-1.4-3.6L48 11l3.6-1.4z" fill="#e9d5ff" />
    </svg>
  );
}
