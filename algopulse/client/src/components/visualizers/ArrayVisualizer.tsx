import React from 'react';
import type { TraceStep } from '../../types';

interface Props {
  step: TraceStep | null;
  defaultInput?: Record<string, unknown>;
}

const POINTER_NAMES = ['left', 'right', 'mid', 'i', 'j', 'low', 'high', 'pivot'];
const POINTER_COLORS: Record<string, string> = {
  left: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50',
  low: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50',
  i: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50',
  right: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/50',
  high: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/50',
  j: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
  mid: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
  pivot: 'bg-rose-500/20 text-rose-300 border-rose-400/50',
};

export const ArrayVisualizer: React.FC<Props> = ({ step, defaultInput }) => {
  const locals = step?.locals || {};
  // Prefer `arr` (e.g. bubble_sort copy) or `nums`
  const rawArr =
    (Array.isArray(locals.arr) ? locals.arr : null) ||
    (Array.isArray(locals.nums) ? locals.nums : null) ||
    (Array.isArray(defaultInput?.nums) ? (defaultInput?.nums as unknown[]) : []);

  const arr = rawArr.map((v) => (typeof v === 'number' ? v : Number(v) || 0));
  const target = locals.target ?? defaultInput?.target;

  const activePointersByIndex: Record<number, string[]> = {};
  for (const pname of POINTER_NAMES) {
    const val = locals[pname];
    if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val < arr.length) {
      if (!activePointersByIndex[val]) activePointersByIndex[val] = [];
      activePointersByIndex[val].push(pname);
    }
  }

  const maxAbs = Math.max(1, ...arr.map((n) => Math.abs(n)));

  if (arr.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-400">
        当前数组为空 `[]`
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col justify-between px-4 py-3">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>数组长度: {arr.length}</span>
        {target !== undefined && (
          <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-cyan-300">
            目标值 target = {String(target)}
          </span>
        )}
      </div>

      <div className="my-auto flex items-end justify-center gap-3 pt-8 pb-6">
        {arr.map((val, idx) => {
          const ptrs = activePointersByIndex[idx] || [];
          const isHighlighted = ptrs.length > 0;
          const isMidOrTarget = ptrs.includes('mid') || (target !== undefined && val === target);
          const heightPx = Math.max(36, Math.round((Math.abs(val) / maxAbs) * 145));

          return (
            <div key={idx} className="flex flex-col items-center gap-1.5" style={{ minWidth: '42px' }}>
              {/* Bar */}
              <div className="relative flex h-40 items-end justify-center">
                <div
                  className={`flex w-10 items-start justify-center rounded-t-lg border pt-1.5 text-xs font-semibold transition-all duration-300 ${
                    isMidOrTarget
                      ? 'border-emerald-400 bg-gradient-to-t from-emerald-600/40 to-emerald-400/30 text-emerald-200 shadow-[0_0_20px_rgba(52,211,153,0.3)]'
                      : isHighlighted
                      ? 'border-cyan-400 bg-gradient-to-t from-cyan-600/40 to-cyan-400/25 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.25)]'
                      : 'border-slate-700 bg-slate-800/80 text-slate-200'
                  }`}
                  style={{ height: `${heightPx}px` }}
                >
                  {val}
                </div>
              </div>

              {/* Index */}
              <span className="font-mono text-[11px] text-slate-500">[{idx}]</span>

              {/* Pointer Badges */}
              <div className="flex min-h-[24px] flex-wrap justify-center gap-1">
                {ptrs.map((p) => (
                  <span
                    key={p}
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      POINTER_COLORS[p] || 'border-slate-600 bg-slate-800 text-slate-300'
                    }`}
                  >
                    {p}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
