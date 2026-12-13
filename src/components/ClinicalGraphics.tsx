import React, { useId, useRef, useState, useEffect } from 'react';

interface SparklineCurveProps {
  samples: number[];
  color?: string;
  height?: number;
}

export const SparklineCurve: React.FC<SparklineCurveProps> = ({
  samples,
  color = '#22d3ee',
  height = 42
}) => {
  const gradId = useId().replace(/:/g, '');
  const slice = samples.slice(-36);
  const w = 180;
  const h = height;
  const padY = 5;

  const min = Math.min(...slice);
  const max = Math.max(...slice);
  const span = Math.max(0.004, max - min);

  const pts = slice.map((v, idx) => {
    const x = slice.length > 1 ? (idx / (slice.length - 1)) * w : w / 2;
    const y = h - padY - ((v - min) / span) * (h - padY * 2);
    return { x, y };
  });

  let path = '';
  if (pts.length > 1) {
    path = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
  }

  const area = path ? `${path} L ${w} ${h} L 0 ${h} Z` : '';
  const last = pts[pts.length - 1];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-10 block overflow-visible">
      <defs>
        <linearGradient id={`spark-${gradId}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={color} stopOpacity="0.34" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {area && <path d={area} fill={`url(#spark-${gradId})`} />}
      {path && (
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {last && <circle cx={last.x} cy={last.y} r="2.8" fill={color} />}
    </svg>
  );
};

interface RadialArcGaugeProps {
  value: number;
  max?: number;
  color: string;
  size?: number;
}

export const RadialArcGauge: React.FC<RadialArcGaugeProps> = ({
  value,
  max = 100,
  color,
  size = 56
}) => {
  const clamped = Math.max(0, Math.min(max, value));
  const pct = max > 0 ? clamped / max : 0;
  const r = 21;
  const cx = 28;
  const cy = 28;
  // 240-degree sweep from 150deg to 390deg
  const arcSpan = (240 / 360) * 2 * Math.PI * r;
  const fullCircumference = 2 * Math.PI * r;
  const filled = arcSpan * pct;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 56 56"
      className="shrink-0 block"
      aria-hidden="true"
    >
      <g transform={`rotate(150 ${cx} ${cy})`}>
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="#1e293b"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={`${arcSpan} ${fullCircumference}`}
        />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${fullCircumference}`}
          className="transition-all duration-300"
        />
      </g>
      <text
        x={cx}
        y={cy + 3}
        textAnchor="middle"
        fill="#cbd5e1"
        fontSize="10"
        fontFamily="JetBrains Mono, monospace"
        fontWeight="600"
      >
        {Math.round(pct * 100)}%
      </text>
    </svg>
  );
};

interface RespirationSineWaveProps {
  rateBrM: number;
  color?: string;
}

export const RespirationSineWave: React.FC<RespirationSineWaveProps> = ({
  rateBrM,
  color = '#818cf8'
}) => {
  const gradId = useId().replace(/:/g, '');
  const cycles = Math.max(1.8, Math.min(3.6, rateBrM / 6));
  const w = 180;
  const h = 40;
  const points: string[] = [];
  for (let x = 0; x <= w; x += 6) {
    const t = (x / w) * cycles * Math.PI * 2;
    const y = h / 2 - Math.sin(t) * 12;
    points.push(`${x === 0 ? 'M' : 'L'} ${x} ${y.toFixed(1)}`);
  }
  const line = points.join(' ');
  const area = `${line} L ${w} ${h} L 0 ${h} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-10 block">
      <defs>
        <linearGradient id={`resp-${gradId}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" y1={h / 2} x2={w} y2={h / 2} stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" />
      <path d={area} fill={`url(#resp-${gradId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

export const OpticalStandbySchematic: React.FC = () => {
  return (
    <svg viewBox="0 0 320 210" className="w-full max-w-[280px] h-auto block" aria-hidden="true">
      <defs>
        <radialGradient id="standbyCoreGlow" cx="50%" cy="46%" r="50%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.18" />
          <stop offset="65%" stopColor="#0891b2" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#080b11" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="standbyWave" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0891b2" stopOpacity="0.3" />
          <stop offset="50%" stopColor="#22d3ee" stopOpacity="1" />
          <stop offset="100%" stopColor="#34d399" stopOpacity="0.4" />
        </linearGradient>
      </defs>

      {/* Background reticle & coordinate grid */}
      <circle cx="160" cy="96" r="82" fill="url(#standbyCoreGlow)" />
      <circle cx="160" cy="96" r="76" fill="none" stroke="#1e293b" strokeWidth="1" strokeDasharray="4 4" />
      <circle cx="160" cy="96" r="58" fill="none" stroke="#164e63" strokeWidth="1" strokeOpacity="0.7" />
      <line x1="56" y1="96" x2="264" y2="96" stroke="#1e293b" strokeWidth="1" />
      <line x1="160" y1="12" x2="160" y2="180" stroke="#1e293b" strokeWidth="1" />

      {/* Stylized anatomical face mesh contour */}
      <path
        d="M 124 70 C 124 46, 196 46, 196 70 L 198 100 C 198 128, 178 148, 160 150 C 142 148, 122 128, 122 100 Z"
        fill="#0b1220"
        fillOpacity="0.7"
        stroke="#22d3ee"
        strokeOpacity="0.55"
        strokeWidth="1.4"
      />
      {/* Forehead CHROM vascular ROI target */}
      <rect
        x="141"
        y="64"
        width="38"
        height="18"
        rx="3"
        fill="#22d3ee"
        fillOpacity="0.16"
        stroke="#38bdf8"
        strokeWidth="1.2"
        strokeDasharray="3 2"
      />
      {/* Landmark triangulation mesh lines */}
      <polyline
        points="135,95 160,86 185,95 174,122 160,134 146,122 135,95"
        fill="none"
        stroke="#34d399"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <circle cx="144" cy="94" r="2" fill="#22d3ee" />
      <circle cx="176" cy="94" r="2" fill="#22d3ee" />
      <circle cx="160" cy="110" r="2" fill="#34d399" />

      {/* Corner calibration brackets */}
      <path d="M 96 42 L 96 30 L 108 30" fill="none" stroke="#22d3ee" strokeWidth="1.8" />
      <path d="M 224 42 L 224 30 L 212 30" fill="none" stroke="#22d3ee" strokeWidth="1.8" />
      <path d="M 96 150 L 96 162 L 108 162" fill="none" stroke="#22d3ee" strokeWidth="1.8" />
      <path d="M 224 150 L 224 162 L 212 162" fill="none" stroke="#22d3ee" strokeWidth="1.8" />

      {/* Live optical BVP calibration trace at bottom */}
      <path
        d="M 42 192 L 98 192 L 112 192 L 122 178 L 130 202 L 140 168 L 150 198 L 160 192 L 188 192 L 198 180 L 206 200 L 216 170 L 226 196 L 236 192 L 278 192"
        fill="none"
        stroke="url(#standbyWave)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

interface SmoothBvpOscilloscopeProps {
  samples: number[];
  accent?: string;
  secondary?: string;
  height?: number;
}

export const SmoothBvpOscilloscope: React.FC<SmoothBvpOscilloscopeProps> = ({
  samples,
  accent = '#22d3ee',
  secondary = '#34d399',
  height = 144
}) => {
  const gradId = useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number>(480);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const sync = () => {
      if (el.clientWidth > 0) setWidth(el.clientWidth);
    };
    sync();
    const obs = new ResizeObserver(sync);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const slice = samples.slice(-60);
  const svgW = Math.max(260, width);
  const svgH = height;
  const padY = 16;
  const padX = 6;
  const min = Math.min(...slice);
  const max = Math.max(...slice);
  const span = Math.max(0.004, max - min);

  const pts = slice.map((v, idx) => {
    const x = slice.length > 1 ? padX + (idx / (slice.length - 1)) * (svgW - padX * 2) : svgW / 2;
    const y = svgH - padY - ((v - min) / span) * (svgH - padY * 2);
    return { x, y };
  });

  let path = '';
  if (pts.length > 1) {
    path = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
  }
  const area = path ? `${path} L ${svgW} ${svgH} L 0 ${svgH} Z` : '';
  const last = pts[pts.length - 1];

  return (
    <div ref={containerRef} className="w-full overflow-hidden rounded-xl glass-subpanel">
      <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-36 block">
        <defs>
          <linearGradient id={`osc-stroke-${gradId}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.6" />
            <stop offset="60%" stopColor={accent} stopOpacity="1" />
            <stop offset="100%" stopColor={secondary} stopOpacity="1" />
          </linearGradient>
          <linearGradient id={`osc-fill-${gradId}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.28" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" y1={svgH * 0.25} x2={svgW} y2={svgH * 0.25} stroke="#1e293b" strokeWidth="0.7" strokeDasharray="3 3" />
        <line x1="0" y1={svgH * 0.5} x2={svgW} y2={svgH * 0.5} stroke="#1e293b" strokeWidth="0.9" />
        <line x1="0" y1={svgH * 0.75} x2={svgW} y2={svgH * 0.75} stroke="#1e293b" strokeWidth="0.7" strokeDasharray="3 3" />
        {area && <path d={area} fill={`url(#osc-fill-${gradId})`} />}
        {path && (
          <path
            d={path}
            fill="none"
            stroke={`url(#osc-stroke-${gradId})`}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {last && (
          <>
            <circle cx={last.x} cy={last.y} r="5.5" fill={secondary} fillOpacity="0.25" />
            <circle cx={last.x} cy={last.y} r="2.6" fill="#ecfeff" />
          </>
        )}
      </svg>
    </div>
  );
};

export type WorkspaceGraphicKind =
  | 'game'
  | 'wellbeing'
  | 'focus'
  | 'inspector'
  | 'analytics'
  | 'privacy';

export const WorkspacePreviewGraphic: React.FC<{ kind: WorkspaceGraphicKind }> = ({ kind }) => {
  return (
    <div className="w-full h-24 rounded-xl glass-subpanel overflow-hidden flex items-center justify-center">
      {kind === 'game' && (
        <svg viewBox="0 0 240 80" className="w-full h-full block" aria-hidden="true">
          <circle cx="62" cy="40" r="24" fill="#22d3ee" fillOpacity="0.08" stroke="#22d3ee" strokeOpacity="0.45" strokeWidth="1.2" strokeDasharray="4 3" />
          <circle cx="62" cy="40" r="14" fill="#22d3ee" fillOpacity="0.14" stroke="#38bdf8" strokeWidth="1.5" />
          <polygon points="62,31 69,40 62,49 55,40" fill="#67e8f9" />
          <path d="M 102 48 C 122 48, 128 22, 146 22 C 164 22, 170 54, 190 40 C 204 30, 214 36, 226 36" fill="none" stroke="#22d3ee" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="146" cy="22" r="3" fill="#34d399" />
          <circle cx="190" cy="40" r="3" fill="#22d3ee" />
        </svg>
      )}
      {kind === 'wellbeing' && (
        <svg viewBox="0 0 240 80" className="w-full h-full block" aria-hidden="true">
          <circle cx="64" cy="40" r="26" fill="none" stroke="#1e293b" strokeWidth="3" />
          <circle cx="64" cy="40" r="26" fill="none" stroke="#34d399" strokeWidth="3" strokeDasharray="115 165" strokeLinecap="round" transform="rotate(-90 64 40)" />
          <circle cx="64" cy="40" r="15" fill="#10b981" fillOpacity="0.16" stroke="#34d399" strokeOpacity="0.7" strokeWidth="1.2" />
          <path d="M 110 50 Q 135 18 160 46 T 218 42" fill="none" stroke="#34d399" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M 110 56 Q 135 28 160 52 T 218 48" fill="none" stroke="#818cf8" strokeOpacity="0.55" strokeWidth="1.2" strokeDasharray="3 3" />
        </svg>
      )}
      {kind === 'focus' && (
        <svg viewBox="0 0 240 80" className="w-full h-full block" aria-hidden="true">
          <circle cx="64" cy="40" r="24" fill="none" stroke="#1e293b" strokeWidth="3.5" />
          <circle cx="64" cy="40" r="24" fill="none" stroke="#818cf8" strokeWidth="3.5" strokeDasharray="120 160" strokeLinecap="round" transform="rotate(-90 64 40)" />
          <line x1="64" y1="40" x2="64" y2="27" stroke="#c7d2fe" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="64" y1="40" x2="73" y2="44" stroke="#818cf8" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="120" y1="40" x2="216" y2="40" stroke="#1e293b" strokeWidth="1" />
          <rect x="122" y="26" width="12" height="28" rx="2" fill="#818cf8" fillOpacity="0.35" />
          <rect x="142" y="18" width="12" height="44" rx="2" fill="#818cf8" fillOpacity="0.55" />
          <rect x="162" y="22" width="12" height="36" rx="2" fill="#22d3ee" fillOpacity="0.55" />
          <rect x="182" y="14" width="12" height="52" rx="2" fill="#34d399" fillOpacity="0.65" />
          <rect x="202" y="28" width="12" height="24" rx="2" fill="#818cf8" fillOpacity="0.4" />
        </svg>
      )}
      {kind === 'inspector' && (
        <svg viewBox="0 0 240 80" className="w-full h-full block" aria-hidden="true">
          <line x1="16" y1="40" x2="224" y2="40" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" />
          <path
            d="M 18 42 L 46 42 L 56 26 L 64 56 L 74 16 L 84 48 L 94 42 L 124 42 L 134 28 L 142 54 L 152 18 L 162 48 L 172 42 L 222 42"
            fill="none"
            stroke="#fbbf24"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="74" cy="16" r="3" fill="#fde68a" />
          <circle cx="152" cy="18" r="3" fill="#fde68a" />
        </svg>
      )}
      {kind === 'analytics' && (
        <svg viewBox="0 0 240 80" className="w-full h-full block" aria-hidden="true">
          <line x1="20" y1="62" x2="220" y2="62" stroke="#1e293b" strokeWidth="1" />
          <line x1="20" y1="36" x2="220" y2="36" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" />
          <path d="M 24 54 L 58 44 L 92 48 L 126 28 L 160 34 L 194 20 L 218 24" fill="none" stroke="#22d3ee" strokeWidth="2" strokeLinecap="round" />
          <path d="M 24 40 L 58 34 L 92 38 L 126 46 L 160 42 L 194 50 L 218 44" fill="none" stroke="#34d399" strokeWidth="1.6" strokeDasharray="4 2" />
          <circle cx="126" cy="28" r="3" fill="#22d3ee" />
          <circle cx="194" cy="20" r="3" fill="#22d3ee" />
        </svg>
      )}
      {kind === 'privacy' && (
        <svg viewBox="0 0 240 80" className="w-full h-full block" aria-hidden="true">
          <path
            d="M 120 12 L 146 22 V 42 C 146 56, 134 65, 120 70 C 106 65, 94 56, 94 42 V 22 Z"
            fill="#10b981"
            fillOpacity="0.12"
            stroke="#34d399"
            strokeWidth="1.6"
          />
          <polyline points="111,41 118,48 131,33" fill="none" stroke="#6ee7b7" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="30" y1="40" x2="82" y2="40" stroke="#1e293b" strokeWidth="1.2" strokeDasharray="3 3" />
          <line x1="158" y1="40" x2="210" y2="40" stroke="#1e293b" strokeWidth="1.2" strokeDasharray="3 3" />
          <circle cx="30" cy="40" r="3" fill="#34d399" fillOpacity="0.6" />
          <circle cx="210" cy="40" r="3" fill="#34d399" fillOpacity="0.6" />
        </svg>
      )}
    </div>
  );
};
