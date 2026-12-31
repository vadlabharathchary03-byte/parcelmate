import React, { useState } from 'react';

export function InteractiveBarChart({
  title,
  data,
  accentColor = '#FF6B00',
}: {
  title: string;
  data: Array<{ name: string; value: number; secondary?: number }>;
  accentColor?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(1, ...data.map((d) => Math.max(d.value, d.secondary || 0)));

  return (
    <div className="pm-card p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-sm">{title}</h3>
        {hoveredIdx !== null && data[hoveredIdx] && (
          <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-[#FF6B00]/15 text-[#FF9F43]">
            {data[hoveredIdx].name}: {data[hoveredIdx].value}
            {data[hoveredIdx].secondary !== undefined ? ` / ${data[hoveredIdx].secondary}` : ''}
          </span>
        )}
      </div>

      {data.length === 0 ? (
        <p className="text-xs pm-text-muted py-8 text-center">No analytics data yet</p>
      ) : (
        <div className="space-y-3">
          {data.map((item, idx) => {
            const pct = Math.round((item.value / maxVal) * 100);
            return (
              <div
                key={item.name}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="space-y-1 cursor-pointer group"
              >
                <div className="flex justify-between text-xs">
                  <span className="font-medium truncate max-w-[65%] group-hover:text-[#FF9F43] transition-colors">
                    {item.name}
                  </span>
                  <span className="font-bold tabular-nums">{item.value}</span>
                </div>
                <div className="h-2.5 rounded-full bg-[var(--pm-bg-elevated)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.max(4, pct)}%`,
                      backgroundColor: idx % 2 === 0 ? accentColor : '#FF9F43',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function InteractiveTrendChart({
  title,
  data,
}: {
  title: string;
  data: Array<{ label: string; received: number; completed: number }>;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const maxVal = Math.max(2, ...data.map((d) => Math.max(d.received, d.completed)));

  return (
    <div className="pm-card p-5 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h3 className="font-bold text-sm">{title}</h3>
        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF6B00]" /> Received
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Completed
          </span>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-2 items-end h-40 pt-4">
        {data.map((d, idx) => {
          const recH = Math.max(6, Math.round((d.received / maxVal) * 100));
          const comH = Math.max(6, Math.round((d.completed / maxVal) * 100));
          return (
            <div
              key={d.label}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className="flex flex-col items-center justify-end h-full gap-1.5 relative"
            >
              {hovered === idx && (
                <div className="absolute -top-2 bg-black text-white text-[10px] px-2 py-0.5 rounded-md whitespace-nowrap z-10 border border-white/10">
                  In: {d.received} · Done: {d.completed}
                </div>
              )}
              <div className="flex items-end gap-1 w-full justify-center h-28">
                <div
                  className="w-3 rounded-t-md bg-[#FF6B00] transition-all duration-300"
                  style={{ height: `${recH}%` }}
                />
                <div
                  className="w-3 rounded-t-md bg-emerald-500 transition-all duration-300"
                  style={{ height: `${comH}%` }}
                />
              </div>
              <span className="text-[11px] pm-text-muted font-medium">{d.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function InteractiveDonutChart({
  title,
  segments,
}: {
  title: string;
  segments: Array<{ name: string; value: number; color: string }>;
}) {
  const total = Math.max(
    1,
    segments.reduce((acc, s) => acc + s.value, 0)
  );
  let cumulative = 0;

  return (
    <div className="pm-card p-5 space-y-4">
      <h3 className="font-bold text-sm">{title}</h3>
      <div className="flex items-center gap-6 flex-wrap">
        <svg viewBox="0 0 36 36" className="w-32 h-32 -rotate-90 shrink-0">
          {segments.map((seg) => {
            const pct = (seg.value / total) * 100;
            const dashArray = `${pct} ${100 - pct}`;
            const dashOffset = -cumulative;
            cumulative += pct;
            return (
              <circle
                key={seg.name}
                cx="18"
                cy="18"
                r="14"
                fill="none"
                stroke={seg.color}
                strokeWidth="4.5"
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
              />
            );
          })}
          <circle cx="18" cy="18" r="10" fill="var(--pm-bg-card)" />
        </svg>

        <div className="space-y-2 flex-1 min-w-[140px]">
          {segments.map((seg) => (
            <div key={seg.name} className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
                <span className="pm-text-muted">{seg.name}</span>
              </span>
              <span className="font-bold tabular-nums">
                {seg.value} ({Math.round((seg.value / total) * 100)}%)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
