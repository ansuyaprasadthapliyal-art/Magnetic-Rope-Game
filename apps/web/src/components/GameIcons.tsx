import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

export const DiamondIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="gemTop" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#9be7ff" />
        <stop offset="50%" stopColor="#29b6f6" />
        <stop offset="100%" stopColor="#0277bd" />
      </linearGradient>
    </defs>
    <polygon points="8,5 24,5 30,13 16,28 2,13" fill="url(#gemTop)" stroke="#01579b" strokeWidth="1.4" strokeLinejoin="round" />
    <polygon points="8,5 16,13 24,5" fill="#e1f5fe" opacity="0.7" />
    <polygon points="10,13 16,28 22,13" fill="#0288d1" opacity="0.55" />
    <line x1="2" y1="13" x2="30" y2="13" stroke="#b3e5fc" strokeWidth="1.2" opacity="0.85" />
  </svg>
);

export const CoinIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="coinGrad" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#fff176" />
        <stop offset="55%" stopColor="#fbc02d" />
        <stop offset="100%" stopColor="#e65100" />
      </radialGradient>
    </defs>
    <circle cx="16" cy="16" r="13.5" fill="url(#coinGrad)" stroke="#b26a00" strokeWidth="1.6" />
    <circle cx="16" cy="16" r="10" fill="none" stroke="#fff59d" strokeWidth="1.2" opacity="0.75" />
    <text x="16" y="20.5" textAnchor="middle" fontSize="13" fontWeight="900" fill="#8d4e00" fontFamily="system-ui, sans-serif">S</text>
  </svg>
);

export const CrownIcon: React.FC<IconProps> = ({ size = 18, className }) => (
  <svg width={size} height={size} viewBox="0 0 28 24" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="crownG" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#ffe57f" />
        <stop offset="100%" stopColor="#f57f17" />
      </linearGradient>
    </defs>
    <path d="M3 19L1.5 6l7 5.5L14 3l5.5 8.5 7-5.5L25 19H3z" fill="url(#crownG)" stroke="#a15500" strokeWidth="1.5" strokeLinejoin="round" />
    <rect x="3" y="19" width="22" height="3" rx="1.5" fill="#f9a825" stroke="#a15500" strokeWidth="1.2" />
  </svg>
);

export const LaurelTrophyBadge: React.FC<IconProps> = ({ size = 42, className }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="shieldBg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#3c7a2f" />
        <stop offset="100%" stopColor="#1b4314" />
      </linearGradient>
      <linearGradient id="cupGold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fff176" />
        <stop offset="50%" stopColor="#fbc02d" />
        <stop offset="100%" stopColor="#ef6c00" />
      </linearGradient>
    </defs>
    <path d="M24 5L40 11v13c0 10-7 16-16 19C15 40 8 34 8 24V11L24 5z" fill="url(#shieldBg)" stroke="#e5c158" strokeWidth="2.4" />
    <path d="M17 15h14v7a7 7 0 0 1-14 0v-7z" fill="url(#cupGold)" stroke="#7a4100" strokeWidth="1.2" />
    <path d="M17 17h-3c0 4 2 5 3 5M31 17h3c0 4-2 5-3 5" fill="none" stroke="#ffd54f" strokeWidth="2" strokeLinecap="round" />
    <rect x="22" y="28" width="4" height="5" fill="#fbc02d" />
    <rect x="18" y="33" width="12" height="3" rx="1" fill="#e65100" />
    <path d="M9 28c-3-4-3-10 0-14M39 28c3-4 3-10 0-14" fill="none" stroke="#d4af37" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="3 3" />
  </svg>
);

export const BellIcon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" fill="#f7e4b4" stroke="#4a3822" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M13.73 21a2 2 0 01-3.46 0" stroke="#4a3822" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const GearIcon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="3.2" fill="#d8ccb4" stroke="#4a3822" strokeWidth="2" />
    <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" stroke="#4a3822" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const GlobeOrbitIcon: React.FC<IconProps> = ({ size = 54, className }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="oceanGrad" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#64e5ff" />
        <stop offset="60%" stopColor="#0288d1" />
        <stop offset="100%" stopColor="#014f86" />
      </radialGradient>
    </defs>
    <circle cx="32" cy="32" r="22" fill="url(#oceanGrad)" stroke="#0d3b66" strokeWidth="2" />
    <path d="M21 17c5-2 10 1 11 5 1 3-3 5-2 9 1 3 5 3 6 7 1 4-4 8-8 7-5-1-10-8-10-16 0-5 1-10 3-12z" fill="#52b788" stroke="#2d6a4f" strokeWidth="1" />
    <path d="M38 19c4 0 8 4 9 9 0 4-3 6-6 5-3-1-5-4-5-8 0-3 1-6 2-6z" fill="#74c69d" stroke="#2d6a4f" strokeWidth="1" />
    <ellipse cx="32" cy="33" rx="28" ry="10" transform="rotate(-18 32 33)" fill="none" stroke="#ffd166" strokeWidth="2.8" />
    <circle cx="57" cy="24" r="3" fill="#ffe066" stroke="#996515" strokeWidth="1" />
  </svg>
);

export const Gamepad3DIcon: React.FC<IconProps> = ({ size = 54, className }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="padBody" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#f5f5f5" />
        <stop offset="100%" stopColor="#b0b8c1" />
      </linearGradient>
    </defs>
    <path d="M16 20h32c6 0 11 5 12 13l1.5 10c.5 4-2.5 7-6 7-3 0-5.5-2-7.5-5l-3.5-5H19.5l-3.5 5c-2 3-4.5 5-7.5 5-3.5 0-6.5-3-6-7L4 33c1-8 6-13 12-13z" fill="url(#padBody)" stroke="#495057" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M16 28v10M11 33h10" stroke="#343a40" strokeWidth="3.5" strokeLinecap="round" />
    <circle cx="44" cy="29" r="2.3" fill="#e63946" />
    <circle cx="49" cy="33" r="2.3" fill="#2a9d8f" />
    <circle cx="44" cy="37" r="2.3" fill="#457b9d" />
    <circle cx="39" cy="33" r="2.3" fill="#f4a261" />
    <circle cx="27" cy="31" r="1.8" fill="#6c757d" />
    <circle cx="33" cy="31" r="1.8" fill="#6c757d" />
  </svg>
);

export const PadlockShieldIcon: React.FC<IconProps> = ({ size = 54, className }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="greenShield" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#52b788" />
        <stop offset="100%" stopColor="#1b4332" />
      </linearGradient>
      <linearGradient id="goldLock" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#ffe066" />
        <stop offset="100%" stopColor="#e09f3e" />
      </linearGradient>
    </defs>
    <path d="M32 6L52 14v17c0 13-9 21-20 26C21 52 12 44 12 31V14L32 6z" fill="url(#greenShield)" stroke="#f8f3e3" strokeWidth="3" />
    <path d="M32 10L48 16.5v14.5c0 10.5-7 17-16 21.2C23 48 16 41.5 16 31V16.5L32 10z" fill="none" stroke="#95d5b2" strokeWidth="1.5" opacity="0.6" />
    <path d="M25 29v-4a7 7 0 0114 0v4" fill="none" stroke="#fff3b0" strokeWidth="3.5" strokeLinecap="round" />
    <rect x="21" y="29" width="22" height="16" rx="4" fill="url(#goldLock)" stroke="#7f4f24" strokeWidth="1.8" />
    <circle cx="32" cy="36" r="2.2" fill="#582f0e" />
    <rect x="31" y="37" width="2" height="4" rx="1" fill="#582f0e" />
  </svg>
);

export const Magnet3DIcon: React.FC<IconProps> = ({ size = 28, className }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" className={className} aria-hidden="true">
    <path d="M9 7v11a9 9 0 0018 0V7" fill="none" stroke="#d62828" strokeWidth="6" strokeLinecap="butt" />
    <path d="M18 27a9 9 0 009-9V7" fill="none" stroke="#1d3557" strokeWidth="6" strokeLinecap="butt" />
    <rect x="6" y="4" width="6" height="5" rx="1" fill="#e5e5e5" stroke="#555" strokeWidth="0.9" />
    <rect x="24" y="4" width="6" height="5" rx="1" fill="#e5e5e5" stroke="#555" strokeWidth="0.9" />
  </svg>
);

export const StopwatchIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="13" r="8" fill="#fffdf5" stroke="#2c3e2d" strokeWidth="2" />
    <path d="M12 9v4l2.5 2.5M9 2h6M12 2v3" stroke="#2c3e2d" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const Trophy3DIcon: React.FC<IconProps> = ({ size = 44, className }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="trophyG" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fff59d" />
        <stop offset="50%" stopColor="#fbc02d" />
        <stop offset="100%" stopColor="#e65100" />
      </linearGradient>
    </defs>
    <path d="M14 8h20v12a10 10 0 01-20 0V8z" fill="url(#trophyG)" stroke="#8d4e00" strokeWidth="1.8" />
    <path d="M14 11H9c0 6 3 9 5 9M34 11h5c0 6-3 9-5 9" fill="none" stroke="#ffd54f" strokeWidth="2.8" strokeLinecap="round" />
    <rect x="21" y="30" width="6" height="7" fill="#f9a825" stroke="#8d4e00" strokeWidth="1.2" />
    <rect x="15" y="37" width="18" height="5" rx="2" fill="#d84315" stroke="#6d2100" strokeWidth="1.4" />
  </svg>
);

export const GiftBox3DIcon: React.FC<IconProps> = ({ size = 44, className }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden="true">
    <rect x="9" y="20" width="30" height="22" rx="3" fill="#fff3d6" stroke="#b07d3c" strokeWidth="1.8" />
    <rect x="7" y="14" width="34" height="8" rx="2" fill="#ffe8b8" stroke="#b07d3c" strokeWidth="1.8" />
    <rect x="21" y="14" width="6" height="28" fill="#e63946" />
    <rect x="9" y="24" width="30" height="5" fill="#e63946" opacity="0.9" />
    <path d="M24 14c-4-5-10-4-9 0 1 3 9 0 9 0zm0 0c4-5 10-4 9 0-1 3-9 0-9 0z" fill="#e63946" stroke="#9b2226" strokeWidth="1.4" />
  </svg>
);

export const NavHomeIcon: React.FC<IconProps> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 3l9 7.5V21a1 1 0 01-1 1h-5.5v-6.5h-5V22H4a1 1 0 01-1-1V10.5L12 3z" />
  </svg>
);

export const NavCustomizeIcon: React.FC<IconProps> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2C6.48 2 2 6.03 2 11c0 2.76 2.24 5 5 5h1.5c.83 0 1.5.67 1.5 1.5 0 .38-.14.74-.39 1.01-.24.27-.38.62-.38.99 0 .83.67 1.5 1.5 1.5H12c5.52 0 10-4.48 10-10S17.52 2 12 2zm-4.5 9a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm3-3a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm4 0a1.5 1.5 0 110-3 1.5 1.5 0 010 3zm3 3a1.5 1.5 0 110-3 1.5 1.5 0 010 3z" />
  </svg>
);

export const NavTasksIcon: React.FC<IconProps> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
    <rect x="4" y="5" width="16" height="16" rx="3" />
    <path d="M8 3v4M16 3v4M4 10h16M9 15l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const NavAchievementsIcon: React.FC<IconProps> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M6 3h12v6a6 6 0 01-12 0V3zm-3 2h2v4c0 1.5-.8 2.8-2 3.2V5zm16 0h2v7.2c-1.2-.4-2-1.7-2-3.2V5zm-8 11h2v3h4v2H7v-2h4v-3z" />
  </svg>
);

export const NavLeaderboardIcon: React.FC<IconProps> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="3" y="11" width="5" height="10" rx="1" />
    <rect x="9.5" y="4" width="5" height="17" rx="1" />
    <rect x="16" y="8" width="5" height="13" rx="1" />
  </svg>
);

export const NavProfileIcon: React.FC<IconProps> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5v1H4v-1z" />
  </svg>
);

export const NavExitIcon: React.FC<IconProps> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <path d="M12 3v8" />
    <path d="M17.5 6.5a8 8 0 11-11 0" />
  </svg>
);
