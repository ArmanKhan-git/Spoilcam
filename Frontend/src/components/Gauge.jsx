import { useEffect, useState } from "react";

// Semicircle "freshness meter": 0% spoiled = left (green), 100% = right (red).
const R = 88;
const CX = 110;
const CY = 108;
const LEN = Math.PI * R;

export default function Gauge({ value, tone }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setV(value));
    return () => cancelAnimationFrame(id);
  }, [value]);

  const angle = Math.PI * (1 - v);
  const x = CX + R * Math.cos(angle);
  const y = CY - R * Math.sin(angle);

  return (
    <div className={`gauge tone-${tone}`}>
      <svg viewBox="0 0 220 128" role="img" aria-label={`Spoilage probability ${(value * 100).toFixed(1)}%`}>
        <defs>
          <linearGradient id="gauge-grad" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#22c55e" />
            <stop offset="0.5" stopColor="#f59e0b" />
            <stop offset="1" stopColor="#ef4444" />
          </linearGradient>
        </defs>
        <path d={`M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`} className="gauge-track" />
        <path
          d={`M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`}
          className="gauge-fill"
          stroke="url(#gauge-grad)"
          strokeDasharray={LEN}
          strokeDashoffset={LEN * (1 - v)}
        />
        <circle cx={x} cy={y} r="9" className="gauge-knob" />
      </svg>
      <div className="gauge-center">
        <span className="gauge-value">{(value * 100).toFixed(0)}<small>%</small></span>
        <span className="gauge-label">spoilage risk</span>
      </div>
      <div className="gauge-ends">
        <span>Fresh</span>
        <span>Spoiled</span>
      </div>
    </div>
  );
}
