/** A client's logo when it has one, or its initials in its colour. */
export default function ClientMark({ name, color, logo, size = 52 }: { name: string; color: string; logo?: string | null; size?: number }) {
  if (logo) {
    return (
      <div className="client-mark logo" style={{ height: size, borderColor: color }} aria-hidden="true">
        <img src={logo} alt="" style={{ height: size - 10 }} />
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
