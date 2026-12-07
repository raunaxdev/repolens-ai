"use client";

import { useMemo } from "react";

const PALETTE = [
  "#06b6d4",
  "#10b981",
  "#6366f1",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
  "#64748b",
];

export function LanguageDistributionChart({ languages }: { languages: Record<string, number> }) {
  const entries = useMemo(() => {
    const total = Object.values(languages).reduce((sum, bytes) => sum + bytes, 0);
    if (total === 0) return [];
    return Object.entries(languages)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([name, bytes], idx) => ({
        name,
        bytes,
        pct: Number(((bytes / total) * 100).toFixed(1)),
        color: PALETTE[idx % PALETTE.length],
      }));
  }, [languages]);

  if (entries.length === 0) {
    return <div className="rl-empty-mini">No language byte metrics returned by GitHub.</div>;
  }

  return (
    <div className="rl-lang-chart">
      <div className="rl-lang-bar" role="img" aria-label="Language distribution bar">
        {entries.map((entry) => (
          <div
            key={entry.name}
            style={{ width: `${Math.max(entry.pct, 2)}%`, backgroundColor: entry.color }}
            title={`${entry.name}: ${entry.pct}%`}
          />
        ))}
      </div>
      <div className="rl-lang-legend">
        {entries.map((entry) => (
          <div key={entry.name} className="rl-lang-item">
            <span className="rl-dot" style={{ backgroundColor: entry.color }} />
            <span>{entry.name}</span>
            <strong>{entry.pct}%</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HorizontalBreakdownChart({
  items,
  emptyLabel = "No data available",
  valueSuffix = "",
}: {
  items: Array<{ label: string; value: number; detail?: string; color?: string }>;
  emptyLabel?: string;
  valueSuffix?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));

  if (items.length === 0) {
    return <div className="rl-empty-mini">{emptyLabel}</div>;
  }

  return (
    <div className="rl-hbar-list">
      {items.map((item, idx) => {
        const widthPct = Math.max(4, Math.round((item.value / max) * 100));
        return (
          <div key={`${item.label}-${idx}`} className="rl-hbar-row">
            <div className="rl-hbar-head">
              <span className="rl-hbar-label" title={item.label}>
                {item.label}
              </span>
              <span className="rl-hbar-val">
                {item.value}
                {valueSuffix}
                {item.detail ? ` · ${item.detail}` : ""}
              </span>
            </div>
            <div className="rl-hbar-track">
              <div
                className="rl-hbar-fill"
                style={{
                  width: `${widthPct}%`,
                  backgroundColor: item.color ?? PALETTE[idx % PALETTE.length],
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function CommitActivityChart({ dates }: { dates: string[] }) {
  const buckets = useMemo(() => {
    const counts = new Map<string, number>();
    for (const raw of dates) {
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) continue;
      const dayKey = d.toISOString().slice(0, 10);
      counts.set(dayKey, (counts.get(dayKey) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-18);
  }, [dates]);

  if (buckets.length === 0) {
    return <div className="rl-empty-mini">No commit dates available in sample.</div>;
  }

  const max = Math.max(1, ...buckets.map(([, c]) => c));
  const width = 460;
  const height = 128;
  const barW = Math.max(10, Math.floor((width - 24) / buckets.length) - 4);

  return (
    <div className="rl-svg-chart-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="rl-svg-chart" role="img" aria-label="Commit activity chart">
        {buckets.map(([day, count], idx) => {
          const barH = Math.max(6, Math.round((count / max) * (height - 34)));
          const x = 12 + idx * (barW + 4);
          const y = height - 22 - barH;
          return (
            <g key={day}>
              <rect x={x} y={y} width={barW} height={barH} rx={2} fill="var(--accent)" opacity={0.85}>
                <title>{`${day}: ${count} commit${count === 1 ? "" : "s"}`}</title>
              </rect>
              {idx % Math.max(1, Math.floor(buckets.length / 4)) === 0 && (
                <text x={x} y={height - 6} fontSize={8} fill="var(--text-quiet)" fontFamily="var(--mono)">
                  {day.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ContributionHeatmap({ dates }: { dates: string[] }) {
  const cells = useMemo(() => {
    const counts = new Map<string, number>();
    for (const raw of dates) {
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) continue;
      const key = d.toISOString().slice(0, 10);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const today = new Date();
    const days: Array<{ key: string; count: number }> = [];
    for (let i = 83; i >= 0; i--) {
      const d = new Date(today);
      d.setUTCDate(today.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      days.push({ key, count: counts.get(key) ?? 0 });
    }
    return days;
  }, [dates]);

  const max = Math.max(1, ...cells.map((c) => c.count));

  return (
    <div className="rl-heatmap-wrap">
      <div className="rl-heatmap-grid" role="img" aria-label="12-week sampled commit heatmap">
        {cells.map((cell) => {
          const level = cell.count === 0 ? 0 : Math.min(4, Math.ceil((cell.count / max) * 4));
          return (
            <div
              key={cell.key}
              className={`rl-heat-cell heat-${level}`}
              title={`${cell.key}: ${cell.count} sampled commit${cell.count === 1 ? "" : "s"}`}
            />
          );
        })}
      </div>
      <div className="rl-heatmap-legend">
        <span>Last 12 weeks (sampled commits)</span>
        <div className="rl-heat-scale">
          <span>Less</span>
          <i className="rl-heat-cell heat-0" />
          <i className="rl-heat-cell heat-1" />
          <i className="rl-heat-cell heat-2" />
          <i className="rl-heat-cell heat-3" />
          <i className="rl-heat-cell heat-4" />
          <span>More</span>
        </div>
      </div>
    </div>
  );
}
