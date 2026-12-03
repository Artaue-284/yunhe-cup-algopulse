import React from 'react';
import {
  Activity,
  Bug,
  CheckCircle2,
  Radar,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import type { Problem, TelemetryReport } from '../types';

interface Props {
  problems: Problem[];
  selectedProblem: Problem | null;
  onSelectProblem: (problemId: string) => void;
  onLoadBuggyPreset: () => void;
  onLoadReference: () => void;
  onResetStarter: () => void;
  telemetryReport: TelemetryReport | null;
  llmConfigured: boolean;
  onOpenRadar: () => void;
  onOpenSettings: () => void;
}

export const HeaderBar: React.FC<Props> = ({
  problems,
  selectedProblem,
  onSelectProblem,
  onLoadBuggyPreset,
  onLoadReference,
  onResetStarter,
  telemetryReport,
  llmConfigured,
  onOpenRadar,
  onOpenSettings,
}) => {
  const score = telemetryReport?.originalityScore ?? 100;
  const status = telemetryReport?.status ?? 'healthy';

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0D1322]/90 px-4 py-2.5 backdrop-blur-md">
      {/* Brand */}
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-500 shadow-[0_0_20px_rgba(34,211,238,0.35)]">
          <Activity className="h-5 w-5 text-slate-950" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-base font-bold tracking-tight text-white">AlgoPulse 智脉</span>
            <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-medium text-cyan-300">
              动态轨迹 × 认知诊断
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            看得见代码怎么跑 · 不直接给答案的 AI 编程伴学工作台
          </p>
        </div>
      </div>

      {/* Problem Selector & Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={selectedProblem?.id || ''}
          onChange={(e) => onSelectProblem(e.target.value)}
          className="rounded-lg border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-100 outline-none focus:border-cyan-400"
        >
          {problems.map((p) => (
            <option key={p.id} value={p.id}>
              [{p.category}] {p.title} ({p.difficulty})
            </option>
          ))}
        </select>

        <button
          onClick={onLoadBuggyPreset}
          title="加载包含典型思维误区的学生错题代码"
          className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
        >
          <Bug className="h-3.5 w-3.5" />
          加载典型错题
        </button>

        <button
          onClick={onLoadReference}
          title="加载标准参考实现以演示正确动画轨迹"
          className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          标准演示
        </button>

        <button
          onClick={onResetStarter}
          className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 transition hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重置
        </button>
      </div>

      {/* Telemetry & Modals */}
      <div className="flex items-center gap-2">
        <button
          onClick={onOpenRadar}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            status === 'warning'
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
              : status === 'caution'
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {status === 'warning' ? (
            <ShieldAlert className="h-3.5 w-3.5" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5" />
          )}
          <span>原创度 {score}%</span>
        </button>

        <button
          onClick={onOpenRadar}
          className="flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/25"
        >
          <Radar className="h-3.5 w-3.5" />
          认知雷达图
        </button>

        <button
          onClick={onOpenSettings}
          className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
        >
          <Settings className="h-3.5 w-3.5 text-cyan-400" />
          <span>{llmConfigured ? 'LLM 已接入' : '配置模型 API'}</span>
        </button>
      </div>
    </header>
  );
};
