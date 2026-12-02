import { useState } from 'react';

export function StaticSvgIllustration() {
  const [active, setActive] = useState(false);

  return (
    <div onClick={() => setActive(!active)}>
      <svg viewBox="0 0 100 100">
        <path d="M0 0 L10 10" />
        <path d="M1 1 L10 10" />
        <path d="M2 2 L10 10" />
        <path d="M3 3 L10 10" />
        <path d="M4 4 L10 10" />
        <path d="M5 5 L10 10" />
        <path d="M6 6 L10 10" />
        <path d="M7 7 L10 10" />
        <path d="M8 8 L10 10" />
        <path d="M9 9 L10 10" />
        <path d="M10 10 L20 20" />
        <path d="M11 11 L20 20" />
        <path d="M12 12 L20 20" />
        <path d="M13 13 L20 20" />
        <path d="M14 14 L20 20" />
        <path d="M15 15 L20 20" />
        <path d="M16 16 L20 20" />
        <path d="M17 17 L20 20" />
        <path d="M18 18 L20 20" />
        <path d="M19 19 L20 20" />
        <path d="M20 20 L30 30" />
        <path d="M21 21 L30 30" />
        <path d="M22 22 L30 30" />
        <path d="M23 23 L30 30" />
        <path d="M24 24 L30 30" />
        <path d="M25 25 L30 30" />
        <path d="M26 26 L30 30" />
        <path d="M27 27 L30 30" />
        <path d="M28 28 L30 30" />
        <path d="M29 29 L30 30" />
        <path d="M30 30 L40 40" />
        <path d="M31 31 L40 40" />
        <path d="M32 32 L40 40" />
        <path d="M33 33 L40 40" />
        <path d="M34 34 L40 40" />
        <path d="M35 35 L40 40" />
        <path d="M36 36 L40 40" />
        <path d="M37 37 L40 40" />
        <path d="M38 38 L40 40" />
        <path d="M39 39 L40 40" />
        <path d="M40 40 L50 50" />
        <path d="M41 41 L50 50" />
        <path d="M42 42 L50 50" />
        <path d="M43 43 L50 50" />
        <path d="M44 44 L50 50" />
        <path d="M45 45 L50 50" />
        <path d="M46 46 L50 50" />
        <path d="M47 47 L50 50" />
        <path d="M48 48 L50 50" />
        <path d="M49 49 L50 50" />
      </svg>
      <span>{active ? 'on' : 'off'}</span>
    </div>
  );
}
