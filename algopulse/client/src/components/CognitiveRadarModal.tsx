import React from 'react';
import { Radar, ShieldCheck, X } from 'lucide-react';
import type { TelemetryReport } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  report: TelemetryReport | null;
}

export const CognitiveRadarModal: React.FC<Props> = ({ open, onClose, report }) => {
  if (!open || !report) return null;

  const axes = report.radar;
  const cx = 140;
  const cy = 140;
  const radius = 92;
  const angleStep = (Math.PI * 2) / axes.length;

  const pointAt = (idx: number, ratio: number) => {
    const angle = -Math.PI / 2 + idx * angleStep;
    return {
      x: cx + Math.cos(angle) * radius * ratio,
      y: cy + Math.sin(angle) * radius * ratio,
    };
  };

  const polygonPoints = axes
    .map((a, idx) => {
      const pt = pointAt(idx, a.score / 100);
      return `${pt.x},${pt.y}`;
    })
    .join(' ');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#0F172A] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Radar className="h-5 w-5 text-indigo-400" />
            <h3 className="text-base font-bold text-white">学习认知雷达图与防代写过程评估</h3>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* SVG 5-axis Radar */}
          <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-slate-950/60 p-4">
            <svg width={280} height={280}>
              {[0.25, 0.5, 0.75, 1].map((r) => (
                <polygon
                  key={r}
                  points={axes
                    .map((_, i) => {
                      const p = pointAt(i, r);
                      return `${p.x},${p.y}`;
                    })
                    .join(' ')}
                  fill="none"
                  stroke="rgba(148,163,184,0.2)"
                  strokeWidth={1}
                />
              ))}

              {axes.map((a, idx) => {
                const outer = pointAt(idx, 1);
                const labelPt = pointAt(idx, 1.22);
                return (
                  <g key={a.axis}>
                    <line
                      x1={cx}
                      y1={cy}
                      x2={outer.x}
                      y2={outer.y}
                      stroke="rgba(148,163,184,0.2)"
                    />
                    <text
                      x={labelPt.x}
                      y={labelPt.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#CBD5E1"
                      fontSize={11}
                    >
                      {a.axis} ({a.score})
                    </text>
                  </g>
                );
              })}

              <polygon
                points={polygonPoints}
                fill="rgba(34,211,238,0.25)"
                stroke="#22D3EE"
                strokeWidth={2}
              />
            </svg>
          </div>

          {/* Anti-copy Telemetry Stats */}
          <div className="flex flex-col justify-between space-y-4">
            <div className="rounded-xl border border-white/10 bg-slate-900/80 p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  独立编码原创度评分
                </span>
                <span className="text-xl font-bold text-cyan-300">{report.originalityScore} / 100</span>
              </div>
              <div className="mb-2 text-xs font-semibold text-indigo-300">{report.badgeText}</div>
              {report.flags.map((f, i) => (
                <p key={i} className="text-xs leading-relaxed text-slate-400">
                  {f}
                </p>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-2.5">
                <div className="text-slate-400">键盘敲击次数</div>
                <div className="mt-1 font-mono text-base font-bold text-white">
                  {report.stats.totalKeystrokes}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-2.5">
                <div className="text-slate-400">外部粘贴次数 / 字符</div>
                <div className="mt-1 font-mono text-base font-bold text-white">
                  {report.stats.pasteCount} 次 / {report.stats.pastedChars} 字
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-2.5">
                <div className="text-slate-400">调试运行次数</div>
                <div className="mt-1 font-mono text-base font-bold text-white">
                  {report.stats.runCount}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/60 p-2.5">
                <div className="text-slate-400">粘贴内容占比</div>
                <div className="mt-1 font-mono text-base font-bold text-white">
                  {report.pasteRatio}%
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
