import React from 'react';
import { Layers, Variable } from 'lucide-react';
import type { TraceStep } from '../types';

interface Props {
  step: TraceStep | null;
}

function formatLocalValue(val: unknown): string {
  if (val === null || val === undefined) return 'None';
  if (typeof val === 'object' && val !== null && '__type__' in val) {
    const typed = val as { __type__: string; val: unknown };
    return `${typed.__type__}(${String(typed.val)})`;
  }
  return JSON.stringify(val);
}

export const VariableWatch: React.FC<Props> = ({ step }) => {
  const locals = step?.locals || {};
  const callStack = step?.call_stack || [];
  const entries = Object.entries(locals);

  return (
    <div className="grid grid-cols-2 gap-3 border-t border-white/10 bg-slate-950/60 p-3 text-xs">
      <div className="min-w-0">
        <div className="mb-1.5 flex items-center gap-1.5 font-medium text-slate-300">
          <Variable className="h-3.5 w-3.5 text-cyan-400" />
          局部变量监视
        </div>
        <div className="max-h-24 space-y-1 overflow-y-auto pr-1">
          {entries.length === 0 ? (
            <div className="text-slate-500">暂无局部变量</div>
          ) : (
            entries.map(([k, v]) => (
              <div
                key={k}
                className="flex items-center justify-between gap-2 rounded bg-slate-900/90 px-2 py-1 font-mono"
              >
                <span className="text-cyan-300">{k}</span>
                <span className="truncate text-slate-200">{formatLocalValue(v)}</span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="min-w-0">
        <div className="mb-1.5 flex items-center gap-1.5 font-medium text-slate-300">
          <Layers className="h-3.5 w-3.5 text-indigo-400" />
          调用栈 ({callStack.length})
        </div>
        <div className="max-h-24 space-y-1 overflow-y-auto pr-1">
          {callStack.length === 0 ? (
            <div className="text-slate-500">主栈帧未激活</div>
          ) : (
            [...callStack].reverse().map((frameStr, i) => (
              <div
                key={i}
                className="truncate rounded bg-slate-900/90 px-2 py-1 font-mono text-indigo-200"
              >
                #{callStack.length - i} {frameStr}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
