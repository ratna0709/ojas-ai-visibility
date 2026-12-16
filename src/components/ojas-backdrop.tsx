/** Decorative translucent compass rose & flowing wave ribbons for hero & auth surfaces. */
export function OjasBackdrop({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 800 420"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      <defs>
        <linearGradient id="ojas-wave-a" x1="0" y1="220" x2="800" y2="180" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2b7a91" stopOpacity="0" />
          <stop offset="0.35" stopColor="#2b7a91" stopOpacity="0.24" />
          <stop offset="0.7" stopColor="#4fa3bc" stopOpacity="0.28" />
          <stop offset="1" stopColor="#2b7a91" stopOpacity="0.04" />
        </linearGradient>
        <linearGradient id="ojas-wave-b" x1="0" y1="260" x2="800" y2="210" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#56a8c0" stopOpacity="0" />
          <stop offset="0.45" stopColor="#2b7a91" stopOpacity="0.18" />
          <stop offset="1" stopColor="#88c9db" stopOpacity="0.06" />
        </linearGradient>
        <radialGradient id="ojas-compass-glow" cx="540" cy="195" r="170" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#56a8c0" stopOpacity="0.14" />
          <stop offset="1" stopColor="#56a8c0" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft compass halo */}
      <circle cx="540" cy="195" r="170" fill="url(#ojas-compass-glow)" />

      {/* Compass concentric rings */}
      <circle cx="540" cy="195" r="138" stroke="#2b7a91" strokeOpacity="0.14" strokeWidth="1" />
      <circle cx="540" cy="195" r="118" stroke="#2b7a91" strokeOpacity="0.18" strokeWidth="1" strokeDasharray="4 5" />
      <circle cx="540" cy="195" r="88" stroke="#2b7a91" strokeOpacity="0.14" strokeWidth="1" />
      <circle cx="540" cy="195" r="54" stroke="#2b7a91" strokeOpacity="0.18" strokeWidth="1" strokeDasharray="2 4" />

      {/* Compass crosshairs & star */}
      <path d="M540 42 V348 M387 195 H693" stroke="#2b7a91" strokeOpacity="0.13" strokeWidth="1" />
      <path d="M432 87 L648 303 M648 87 L432 303" stroke="#2b7a91" strokeOpacity="0.1" strokeWidth="1" />
      <path d="M540 82 L554 181 L540 195 L526 181 Z" fill="#2b7a91" fillOpacity="0.16" />
      <path d="M540 308 L526 209 L540 195 L554 209 Z" fill="#2b7a91" fillOpacity="0.1" />
      <path d="M427 195 L526 181 L540 195 L526 209 Z" fill="#2b7a91" fillOpacity="0.1" />
      <path d="M653 195 L554 209 L540 195 L554 181 Z" fill="#2b7a91" fillOpacity="0.16" />

      {/* Flowing wave ribbons */}
      <path d="M40 248 C190 190, 310 310, 470 225 C610 150, 700 220, 800 185" stroke="url(#ojas-wave-a)" strokeWidth="2.2" />
      <path d="M20 262 C180 205, 305 322, 475 236 C618 162, 705 232, 800 198" stroke="url(#ojas-wave-a)" strokeWidth="1.6" />
      <path d="M60 276 C200 220, 320 332, 485 248 C625 176, 710 245, 800 212" stroke="url(#ojas-wave-b)" strokeWidth="1.4" />
      <path d="M100 232 C230 178, 340 288, 490 210 C620 142, 705 206, 800 172" stroke="url(#ojas-wave-b)" strokeWidth="1.2" />
      <path d="M140 288 C260 238, 360 338, 510 258 C640 190, 720 252, 800 225" stroke="url(#ojas-wave-b)" strokeWidth="1" />
    </svg>
  );
}
