import React, { useState } from 'react';
import {
  Bot,
  CheckCircle2,
  FlaskConical,
  Send,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { ChatMessage, DiagnoseResult } from '../types';

interface Props {
  diagnoseResult: DiagnoseResult | null;
  chatMessages: ChatMessage[];
  onRequestHint: (level: number) => void;
  onSendMessage: (msg: string) => void;
  onUseCounterexample: (input: Record<string, unknown>) => void;
  isTutorLoading: boolean;
}

export const SocraticCoach: React.FC<Props> = ({
  diagnoseResult,
  chatMessages,
  onRequestHint,
  onSendMessage,
  onUseCounterexample,
  isTutorLoading,
}) => {
  const [inputText, setInputText] = useState('');
  const [activeHintLevel, setActiveHintLevel] = useState<number>(1);

  const diag = diagnoseResult?.diagnosis;
  const ce = diagnoseResult?.minimal_counterexample;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || isTutorLoading) return;
    onSendMessage(inputText.trim());
    setInputText('');
  };

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0F172A]/85 shadow-xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 bg-slate-900/70 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-indigo-400" />
          <span className="text-xs font-semibold text-white">认知诊断与苏格拉底助教</span>
        </div>
        <span className="flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
          <ShieldCheck className="h-3 w-3" />
          防剧透护栏开启
        </span>
      </div>

      {/* Test Suite & Minimal Counterexample Summary */}
      <div className="space-y-2.5 border-b border-white/10 bg-slate-950/50 p-3.5">
        {!diagnoseResult ? (
          <div className="rounded-xl border border-dashed border-white/10 p-3 text-center text-xs text-slate-400">
            运行代码后，这里将自动展示：
            <br />
            1. 全部边界用例测试结果 2. 最小失败反例 3. AST 认知断点定位
          </div>
        ) : (
          <>
            {/* Pass/Fail Summary */}
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5 font-medium">
                {diagnoseResult.all_passed ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <XCircle className="h-4 w-4 text-rose-400" />
                )}
                <span className={diagnoseResult.all_passed ? 'text-emerald-300' : 'text-rose-300'}>
                  测试通过 {diagnoseResult.passed_count} / {diagnoseResult.total_count}
                </span>
              </div>
              <div className="flex gap-1">
                {diagnoseResult.test_results.map((t, i) => (
                  <span
                    key={i}
                    title={`用例 ${i + 1}: ${t.passed ? '通过' : '失败'}`}
                    className={`h-2.5 w-2.5 rounded-full ${
                      t.passed ? 'bg-emerald-400' : 'bg-rose-500'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* AST Diagnosis Badge */}
            {diag && (
              <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-2.5">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-semibold text-indigo-200">
                    {diag.diagnosis_title}
                  </span>
                  {diag.suspect_line && (
                    <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                      Line {diag.suspect_line}
                    </span>
                  )}
                </div>
                <p className="text-[11px] leading-relaxed text-slate-300">
                  {diag.diagnosis_summary}
                </p>
              </div>
            )}

            {/* Minimal Counterexample Card */}
            {ce && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px]">
                <div className="mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1 font-semibold text-amber-300">
                    <FlaskConical className="h-3.5 w-3.5" />
                    最小失败反例
                  </span>
                  <button
                    onClick={() => onUseCounterexample(ce.input)}
                    className="rounded border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-400/25"
                  >
                    用此反例播放动画
                  </button>
                </div>
                <div className="space-y-0.5 font-mono text-slate-200">
                  <div className="truncate">输入: {JSON.stringify(ce.input)}</div>
                  <div>
                    期望: <span className="text-emerald-300">{JSON.stringify(ce.expected)}</span> |
                    实际: <span className="text-rose-300">{ce.error ? ce.error : JSON.stringify(ce.actual)}</span>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* 3-level Hint Bar */}
      <div className="flex items-center gap-1.5 border-b border-white/10 bg-slate-900/50 px-3 py-2">
        <span className="text-[11px] text-slate-400">渐进引导:</span>
        {[
          { level: 1, label: 'L1 启发提问' },
          { level: 2, label: 'L2 定位反例' },
          { level: 3, label: 'L3 边界提示' },
        ].map((item) => (
          <button
            key={item.level}
            onClick={() => {
              setActiveHintLevel(item.level);
              onRequestHint(item.level);
            }}
            disabled={!diagnoseResult || isTutorLoading}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition disabled:opacity-40 ${
              activeHintLevel === item.level
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 text-xs">
        {chatMessages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
            <Sparkles className="mb-2 h-6 w-6 text-indigo-400/60" />
            <p>我不会直接把代码答案塞给你。</p>
            <p className="mt-1">点击上方 L1~L3 引导，或直接向我描述你的困惑！</p>
          </div>
        ) : (
          chatMessages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[92%] rounded-xl px-3 py-2 leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-indigo-600/30 text-indigo-100 border border-indigo-500/30'
                    : 'bg-slate-800/90 text-slate-200 border border-white/10'
                }`}
              >
                {msg.content}
              </div>
              {msg.role === 'assistant' && (
                <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-500">
                  <span>{msg.mode === 'live_llm' ? 'Live LLM 苏格拉底引擎' : '本地认知规则引擎'}</span>
                  {msg.guardrailTriggered && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                      防剧透护栏已拦截代码泄露
                    </span>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Chat Input */}
      <form onSubmit={handleSubmit} className="border-t border-white/10 bg-slate-950/70 p-2.5">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="说说你的思路，例如：为什么会跳过最后一个元素？"
            className="flex-1 rounded-lg border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-400"
          />
          <button
            type="submit"
            disabled={!inputText.trim() || isTutorLoading}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500 text-white transition hover:bg-indigo-400 disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </section>
  );
};
