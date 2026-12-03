import React, { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { python } from '@codemirror/lang-python';
import { oneDark } from '@codemirror/theme-one-dark';
import { Decoration, EditorView } from '@codemirror/view';
import { StateField, StateEffect } from '@codemirror/state';
import { Play, Sparkles, Terminal } from 'lucide-react';
import type { Problem } from '../types';

interface Props {
  problem: Problem | null;
  code: string;
  onChangeCode: (value: string) => void;
  activeLine: number | null;
  suspectLine: number | null;
  onRunTraceAndDiagnose: () => void;
  isRunning: boolean;
  onKeystroke: (deltaChars: number) => void;
  onPasteDetected: (pastedLength: number) => void;
  customInputText: string;
  onChangeCustomInput: (val: string) => void;
}

const setHighlightLinesEffect = StateEffect.define<{
  activeLine: number | null;
  suspectLine: number | null;
}>();

const highlightField = StateField.define({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setHighlightLinesEffect)) {
        const builder: { from: number; deco: Decoration }[] = [];
        const doc = tr.state.doc;
        const { activeLine, suspectLine } = eff.value;

        if (suspectLine && suspectLine >= 1 && suspectLine <= doc.lines) {
          const line = doc.line(suspectLine);
          builder.push({
            from: line.from,
            deco: Decoration.line({ class: 'cm-suspect-bug-line' }),
          });
        }
        if (activeLine && activeLine >= 1 && activeLine <= doc.lines) {
          const line = doc.line(activeLine);
          builder.push({
            from: line.from,
            deco: Decoration.line({ class: 'cm-active-exec-line' }),
          });
        }
        builder.sort((a, b) => a.from - b.from);
        return Decoration.set(builder.map((b) => b.deco.range(b.from)));
      }
    }
    return decorations.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const CodeWorkspace: React.FC<Props> = ({
  problem,
  code,
  onChangeCode,
  activeLine,
  suspectLine,
  onRunTraceAndDiagnose,
  isRunning,
  onKeystroke,
  onPasteDetected,
  customInputText,
  onChangeCustomInput,
}) => {
  const [editorView, setEditorView] = React.useState<EditorView | null>(null);

  React.useEffect(() => {
    if (!editorView) return;
    editorView.dispatch({
      effects: setHighlightLinesEffect.of({ activeLine, suspectLine }),
    });
  }, [editorView, activeLine, suspectLine]);

  const extensions = useMemo(
    () => [
      python(),
      highlightField,
      EditorView.domEventHandlers({
        paste: (event) => {
          const text = event.clipboardData?.getData('text/plain') || '';
          if (text.length > 0) {
            onPasteDetected(text.length);
          }
        },
        keydown: (event) => {
          if (!event.ctrlKey && !event.metaKey && event.key.length === 1) {
            onKeystroke(1);
          }
        },
      }),
    ],
    [onKeystroke, onPasteDetected]
  );

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0F172A]/85 shadow-xl">
      {/* Problem brief */}
      <div className="border-b border-white/10 bg-slate-900/70 p-3.5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">
            {problem?.title || '选择一道题目'}
          </h2>
          <div className="flex flex-wrap gap-1">
            {problem?.knowledge_tags.map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-white/10 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
        <p className="text-xs leading-relaxed text-slate-300">{problem?.description}</p>
      </div>

      {/* Editor */}
      <div className="relative flex-1 overflow-auto bg-[#282c34]">
        <CodeMirror
          value={code}
          height="100%"
          theme={oneDark}
          extensions={extensions}
          onChange={onChangeCode}
          onCreateEditor={(view) => setEditorView(view)}
          basicSetup={{
            lineNumbers: true,
            highlightActiveLine: false,
            foldGutter: false,
          }}
          className="h-full text-[13px]"
        />
      </div>

      {/* Custom Input & Run Action */}
      <div className="border-t border-white/10 bg-slate-950/80 p-3">
        <div className="mb-2 flex items-center gap-2 text-xs text-slate-400">
          <Terminal className="h-3.5 w-3.5 text-cyan-400" />
          <span>自定义演示输入 (JSON)</span>
          {suspectLine && (
            <span className="ml-auto rounded bg-rose-500/15 px-2 py-0.5 text-[11px] text-rose-300">
              可疑断点: 第 {suspectLine} 行
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={customInputText}
            onChange={(e) => onChangeCustomInput(e.target.value)}
            placeholder='{"nums": [1, 3, 5], "target": 5}'
            className="flex-1 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-200 outline-none focus:border-cyan-400"
          />
          <button
            onClick={onRunTraceAndDiagnose}
            disabled={isRunning}
            className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-indigo-500 px-4 py-1.5 text-xs font-semibold text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.3)] transition hover:brightness-110 disabled:opacity-50"
          >
            {isRunning ? (
              <Sparkles className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            <span>{isRunning ? '追踪诊断中...' : '运行并诊断'}</span>
          </button>
        </div>
      </div>
    </section>
  );
};
