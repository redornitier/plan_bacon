import type { CSSProperties, ReactNode } from 'react';

// Each export is centred on the same 107-unit opening and trimmed to its own ornaments.
const frameDiameters = [
  120, 126, 134, 134, 150, 156, 158, 162, 160, 164, 172, 174,
  168, 178, 182, 192, 182, 186, 200, 202, 202, 204, 206, 226,
];

export function PringueAvatar({ nivel, children }: { nivel?: number | null; children: ReactNode }) {
  if (nivel == null || !Number.isInteger(nivel) || nivel < 1 || nivel > frameDiameters.length) return <>{children}</>;

  const scale = frameDiameters[nivel - 1] / 107;
  return <span className="pringue-avatar" data-nivel={nivel} style={{ '--frame-scale': scale } as CSSProperties}>
    {children}
    <img className="pringue-avatar-frame" src={`/pringue/marcos/${nivel}.webp`} alt="" aria-hidden="true"/>
  </span>;
}
