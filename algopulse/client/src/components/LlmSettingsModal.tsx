import React, { useState } from 'react';
import { CheckCircle2, Cpu, X } from 'lucide-react';
import type { LlmConfig } from '../types';
import { testLlmConnection } from '../services/api';

interface Props {
  open: boolean;
  onClose: () => void;
  config: LlmConfig;
  onSave: (cfg: LlmConfig) => void;
}

const PRESETS: Record<string, { baseUrl: string; model: string }> = {
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  dashscope: { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
};

export const LlmSettingsModal: React.FC<Props> = ({ open, onClose, config, onSave }) => {
  const [draft, setDraft] = useState<LlmConfig>(config);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [testOk, setTestOk] = useState<boolean>(false);

  if (!open) return null;

  const handlePreset = (provider: string) => {
    const p = PRESETS[provider];
    if (p) {
      setDraft({ ...draft, provider, baseUrl: p.baseUrl, model: p.model });
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestMsg(null);
    try {
      const res = await testLlmConnection(draft);
      setTestOk(res.ok);
      setTestMsg(res.ok ? res.message || '连接成功' : res.error || '连接失败');
    } catch (err) {
      setTestOk(false);
      setTestMsg((err as Error).message);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0F172A] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-cyan-400" />
            <h3 className="text-base font-bold text-white">配置大模型 API（OpenAI 兼容）</h3>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 text-xs text-slate-400">
          留空时系统自动使用「本地认知规则引擎」完成苏格拉底引导；填入 API Key 后将启用实时大模型推理并叠加防剧透护栏。
        </p>

        <div className="mb-3 flex gap-2">
          {[
            { id: 'deepseek', label: 'DeepSeek' },
            { id: 'dashscope', label: '通义千问' },
            { id: 'openai', label: 'OpenAI' },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => handlePreset(item.id)}
              className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                draft.provider === item.id
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                  : 'border-white/10 bg-slate-900 text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block text-slate-300">Base URL</label>
            <input
              type="text"
              value={draft.baseUrl}
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 font-mono text-slate-100 outline-none focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-300">Model Name</label>
            <input
              type="text"
              value={draft.model}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 font-mono text-slate-100 outline-none focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-300">API Key</label>
            <input
              type="password"
              value={draft.apiKey}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              placeholder="sk-..."
              className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 font-mono text-slate-100 outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        {testMsg && (
          <div
            className={`mt-3 flex items-center gap-1.5 rounded-lg p-2 text-xs ${
              testOk ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{testMsg}</span>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={handleTest}
            disabled={testing}
            className="rounded-lg border border-white/15 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            {testing ? '测试中...' : '测试连接'}
          </button>
          <button
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            保存配置
          </button>
        </div>
      </div>
    </div>
  );
};
