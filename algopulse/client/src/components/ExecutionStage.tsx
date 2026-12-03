import React from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import type { Problem, TraceResult, TraceStep } from '../types';
import { ArrayVisualizer } from './visualizers/ArrayVisualizer';
import { LinkedListVisualizer } from './visualizers/LinkedListVisualizer';
import { RecursionTreeVisualizer } from './visualizers/RecursionTreeVisualizer';
import { BinaryTreeVisualizer } from './visualizers/BinaryTreeVisualizer';
import { VariableWatch } from './VariableWatch';

interface Props {
  problem: Problem | null;
  traceResult: TraceResult | null;
  currentStepIndex: number;
  onChangeStep: (idx: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  playbackSpeed: number;
  onChangeSpeed: (speed: number) => void;
}

export const ExecutionStage: React.FC<Props> = ({
  problem,
  traceResult,
  currentStepIndex,
  onChangeStep,
  isPlaying,
  onTogglePlay,
  playbackSpeed,
  onChangeSpeed,
}) => {
  const steps = traceResult?.steps || [];
  const step: TraceStep | null = steps[currentStepIndex] || null;
  const total = steps.length;
  const visType = traceResult?.visualizer || problem?.visualizer || 'array';

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0F172A]/85 shadow-xl">
      {/* Top Bar: Step narration & Playback Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-900/70 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-cyan-400" />
          <span className="text-xs font-semibold text-white">执行轨迹动画舞台</span>
          {traceResult?.latency_ms !== undefined && (
            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              {traceResult.latency_ms} ms
            </span>
          )}
        </div>

        {/* Cinema Controls */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => onChangeStep(0)}
            disabled={total === 0}
            className="rounded p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
            title="回到第 1 步"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onChangeStep(Math.max(0, currentStepIndex - 1))}
            disabled={total === 0 || currentStepIndex <= 0}
            className="rounded p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
            title="上一步"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={onTogglePlay}
            disabled={total === 0}
            className="flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/30 disabled:opacity-30"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? '暂停' : '播放'}</span>
          </button>
          <button
            onClick={() => onChangeStep(Math.min(total - 1, currentStepIndex + 1))}
            disabled={total === 0 || currentStepIndex >= total - 1}
            className="rounded p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
            title="下一步"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            onClick={() => onChangeStep(Math.max(0, total - 1))}
            disabled={total === 0}
            className="rounded p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
            title="跳到最后一步"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>

          <select
            value={playbackSpeed}
            onChange={(e) => onChangeSpeed(Number(e.target.value))}
            className="ml-1 rounded border border-white/10 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-300 outline-none"
          >
            <option value={900}>0.5x</option>
            <option value={500}>1.0x</option>
            <option value={220}>2.0x</option>
          </select>
        </div>
      </div>

      {/* Scrubber & Narration */}
      <div className="border-b border-white/10 bg-slate-950/50 px-4 py-2">
        <div className="mb-1.5 flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={Math.max(0, total - 1)}
            value={currentStepIndex}
            disabled={total === 0}
            onChange={(e) => onChangeStep(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer accent-cyan-400"
          />
          <span className="font-mono text-[11px] text-slate-400">
            {total > 0 ? `${currentStepIndex + 1} / ${total}` : '0 / 0'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-cyan-200">
            {step ? step.explanation : '点击左下角「运行并诊断」，观看代码每一步的真实状态变化'}
          </span>
          {traceResult?.error && (
            <span className="flex shrink-0 items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-[11px] text-rose-300">
              <AlertTriangle className="h-3 w-3" />
              {traceResult.error}
            </span>
          )}
        </div>
      </div>

      {/* Main Visualizer Canvas */}
      <div className="relative flex-1 overflow-auto bg-[radial-gradient(circle_at_top,rgba(34,211,238,0.06),transparent_65%)]">
        {visType === 'array' && (
          <ArrayVisualizer step={step} defaultInput={traceResult?.input || problem?.default_input} />
        )}
        {visType === 'linked_list' && <LinkedListVisualizer step={step} />}
        {visType === 'recursion_tree' && <RecursionTreeVisualizer step={step} />}
        {visType === 'binary_tree' && <BinaryTreeVisualizer step={step} />}
      </div>

      {/* Variable & Call Stack Inspector */}
      <VariableWatch step={step} />
    </section>
  );
};
