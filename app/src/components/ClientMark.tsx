import { useState } from 'react';

/** True when a logo picture is about as tall as it is wide. Such logos fill a square box with no frame. */
export function useSquareLogo(): [boolean, (e: React.SyntheticEvent<HTMLImageElement>) => void] {
  const [square, setSquare] = useState(false);
  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    setSquare(w > 0 && h > 0 && Math.abs(w - h) / Math.max(w, h) < 0.08);
  };
  return [square, onLoad];
}

/** A client's logo when it has one, or its initials in its colour. */
export default function ClientMark({ name, color, logo, size = 52 }: { name: string; color: string; logo?: string | null; size?: number }) {
  const [square, onLoad] = useSquareLogo();
  if (logo) {
    if (square) {
      return <img className="client-mark logo-square" src={logo} alt="" aria-hidden="true" onLoad={onLoad}
        style={{ width: size, height: size, borderRadius: Math.round(size / 4.3) }} />;
    }
    return (
      <div className="client-mark logo" style={{ height: size, borderColor: color }} aria-hidden="true">
        <img src={logo} alt="" style={{ height: size - 10 }} onLoad={onLoad} />
      </div>
    );
  }
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  return (
    <div className="client-mark" aria-hidden="true"
      style={{ width: size, height: size, background: `${color}33`, border: `2px solid ${color}`, borderRadius: Math.round(size / 3.7) }}>
      {initials}
    </div>
  );
}
