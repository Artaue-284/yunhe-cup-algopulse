import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, CodeXml, FlaskConical, Moon, PanelLeft, Play, Settings2, Sun, X } from 'lucide-react';
import { analyzeRun, askSocraticTutor, fetchProblems } from './services/api';
import type { Analysis, ChatMessage, JsonInput, LlmConfig, Problem, SubmittedCase } from './types';
import { CodeWorkspace } from './components/CodeWorkspace';
import { RunResults } from './components/RunResults';
import { LlmSettingsModal } from './components/LlmSettingsModal';
import { InputSettings, type Draft } from './components/InputSettings';
import { PracticeHistory } from './components/PracticeHistory';
import { EditingInsights } from './components/EditingInsights';
import { summarizeEdits } from './editTracking';
import { runOptions, scriptInput } from './components/runPresentation';
import { HISTORY_KEY, HISTORY_LIMIT, previousFailure, recordAttempt, type Attempt } from './studyHistory';

type Mode = 'demo' | 'practice';
type Theme = 'light' | 'dark';
type Selection = { id: string; mode: Mode };
const CUSTOM = 'custom';
const STUDY_KEY = 'algopulse_study_v1';
const THEME_KEY = 'algopulse_theme';
const MODEL_KEY = 'algopulse_llm_config';
const NO_ATTEMPTS: Attempt[] = [];
const DEFAULT_MODEL: LlmConfig = {
  provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: 'deepseek-chat',
};
const CUSTOM_DRAFT: Draft = {
  code: 'def solve(values):\n    return sum(values)\n',
  input: '{ "values": [2, 3, 5] }',
};

function readStorage<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; }
  catch { return fallback; }
}

function saveStorage(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
}

function readStudy() {
  const raw = readStorage<{ problemId?: string; mode?: Mode; drafts?: Record<string, Draft> }>(STUDY_KEY, {});
  return {
    selection: {
      id: typeof raw.problemId === 'string' ? raw.problemId : '',
      mode: raw.mode === 'practice' ? 'practice' : 'demo',
    } satisfies Selection,
    drafts: Object.fromEntries(Object.entries(raw.drafts ?? {}).filter(
      ([, draft]) => typeof draft?.code === 'string' && typeof draft?.input === 'string',
    )),
  };
}

export function App() {
  const [firstStudy] = useState(readStudy);
  const [selection, setSelection] = useState(firstStudy.selection);
  const [drafts, setDrafts] = useState(firstStudy.drafts);
  const [demoDrafts, setDemoDrafts] = useState<Record<string, Draft>>({});
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = readStorage<string>(THEME_KEY, '');
    if (saved === 'light' || saved === 'dark') return saved;
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [sidebarOpen, setSidebarOpen] = useState(() => matchMedia('(min-width: 1050px)').matches);
  const [problemBankOpen, setProblemBankOpen] = useState(true);
  const [inputsOpen, setInputsOpen] = useState(false);
  const [functionInput, setFunctionInput] = useState<string>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [model, setModel] = useState(() => ({ ...DEFAULT_MODEL, ...readStorage<Partial<LlmConfig>>(MODEL_KEY, {}) }));
  const [problems, setProblems] = useState<Problem[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [history, setHistory] = useState(() => readStorage<Record<string, Attempt[]>>(HISTORY_KEY, {}));
  const [historyStored, setHistoryStored] = useState(true);
  const [activeAttempt, setActiveAttempt] = useState<number | null>(null);

  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const [hintError, setHintError] = useState('');
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [view, setView] = useState<'report' | 'trace'>('report');
  const [showFailure, setShowFailure] = useState(false);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [transferRequest, setTransferRequest] = useState(0);
  const sidebarToggle = useRef<HTMLButtonElement | null>(null);
  const sidebarSlot = useRef<HTMLDivElement | null>(null);
  const request = useRef<AbortController | null>(null);
  const messageId = useRef(0);

  const custom = selection.id === CUSTOM;
  const problem = custom ? undefined : problems.find((p) => p.id === selection.id) ?? problems[0];
  const id = custom ? CUSTOM : problem?.id;
  const persistent = custom || selection.mode === 'practice';
  const attempts = persistent && id ? history[id] ?? NO_ATTEMPTS : NO_ATTEMPTS;
  const latestAttempt = attempts[attempts.length - 1];
  const title = custom ? '自定义函数' : problem?.title;
  const draft: Draft | undefined = custom ? drafts[CUSTOM] ?? CUSTOM_DRAFT : problem
    ? (persistent ? drafts[problem.id] : demoDrafts[problem.id]) ?? {
      code: persistent ? problem.starter_code : problem.buggy_preset_code,
      input: JSON.stringify(problem.default_input),
    }
    : undefined;
  const trace = (showFailure ? analysis?.failure_trace : analysis?.trace) ?? null;
  const sample = custom ? problems.find((item) => item.id === analysis?.report.problem_id) : undefined;
  const suggestedSample = custom ? problems.find((item) => item.id === analysis?.report.diagnosis?.sample_problem_id) : undefined;
  const canCheckTransfer = persistent && Boolean(analysis?.report.transfer && (sample || problem || draft?.referenceCode));
  const editSummary = useMemo(() => summarizeEdits(draft?.code ?? '', draft?.editing), [draft?.code, draft?.editing]);

  useEffect(() => {
    const controller = new AbortController();
    fetchProblems(controller.signal)
      .then(setProblems)
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    setStorageAvailable(saveStorage(STUDY_KEY, { problemId: selection.id, mode: selection.mode, drafts }));
  }, [selection, drafts]);
  useEffect(() => { setHistoryStored(saveStorage(HISTORY_KEY, history)); }, [history]);
  useEffect(() => {
    saveStorage(THEME_KEY, theme);
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  function resetRun() {
    request.current?.abort();
    setAnalysis(null);
    setActiveAttempt(null);
    setError('');
    setHintError('');
    setRunning(false);
    setAsking(false);
    setChat([]);
    setShowFailure(false);
    setPlaying(false);
    setTransferRequest(0);
    setStep(0);
    setView('report');
  }

  function saveDraft(next: Draft) {
    if (!id) return;
    const update = persistent ? setDrafts : setDemoDrafts;
    update((prev) => ({ ...prev, [id]: next }));
  }

  function changeDraft(next: Draft) {
    resetRun();
    saveDraft(next);
  }

  function updateAttempt(number: number | null, update: (attempt: Attempt) => Attempt) {
    if (!id || !persistent || number === null) return;
    setHistory((previous) => ({
      ...previous, [id]: (previous[id] ?? []).map((attempt) => attempt.number === number ? update(attempt) : attempt),
    }));
  }

  function markTraceViewed(failure: boolean) {
    if (!latestAttempt?.watched || (failure && !latestAttempt.inspectedFailure)) {
      updateAttempt(activeAttempt, (attempt) => ({ ...attempt, watched: true, inspectedFailure: failure || attempt.inspectedFailure }));
    }
  }

  function navigate(next: Selection) {
    if (next.id !== selection.id || next.mode !== selection.mode) resetRun();
    setSelection(next);
    if (!matchMedia('(min-width: 1050px)').matches) closeSidebar();
  }

  function closeSidebar() {
    if (sidebarSlot.current?.contains(document.activeElement)) sidebarToggle.current?.focus();
    setSidebarOpen(false);
  }

  useEffect(() => {
    if (!sidebarOpen) return;
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')
        && !matchMedia('(min-width: 1050px)').matches) {
        if (sidebarSlot.current?.contains(document.activeElement)) sidebarToggle.current?.focus();
        setSidebarOpen(false);
      }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [sidebarOpen]);

  async function run(submitted = draft, showNextTransfer = false) {
    if (!submitted || !id || running) return;
    let input: JsonInput;
    let tests: SubmittedCase[];
    try {
      input = JSON.parse(submitted.input);
      tests = JSON.parse(submitted.tests?.trim() || '[]');
    } catch {
      setError('输入或用例的 JSON 格式有误，请在「输入与用例」中检查。');
      return;
    }
    resetRun();
    setRunning(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const sampleEntry = problems.find((item) => item.id === submitted.sampleProblemId)?.function_name;
      const result = await analyzeRun({
        code: submitted.code, problemId: id, input, tests, entryPoint: submitted.entryPoint ?? '',
        referenceCode: custom ? submitted.referenceCode : undefined,
        reviewInput: !persistent ? undefined : problem ? previousFailure(attempts) : sampleEntry
          ? previousFailure(attempts.filter((attempt) => attempt.entryPoint === sampleEntry)) : undefined,
        sampleProblemId: custom ? submitted.sampleProblemId : undefined,
        previousTransferInputs: attempts.flatMap((attempt) => attempt.transfer && attempt.entryPoint === latestAttempt?.entryPoint
          ? [attempt.transfer.input] : []),
      }, controller.signal);
      if (controller.signal.aborted) return;
      setAnalysis(result);
      if (showNextTransfer && result.report.transfer) setTransferRequest(1);
      if (persistent) {
        const number = (latestAttempt?.number ?? 0) + 1;
        const next = recordAttempt(number, submitted.code, result.report, summarizeEdits(submitted.code, submitted.editing),
          result.entry_point ?? problem?.function_name);
        setHistory((previous) => ({ ...previous, [id]: [...(previous[id] ?? []), next].slice(-HISTORY_LIMIT) }));
        setActiveAttempt(number);
      }
      if (persistent && (result.report.total_count > 0 || submitted.sampleProblemId)) {
        saveDraft({ ...submitted,
          sampleProblemId: custom && result.report.problem_id === submitted.sampleProblemId ? submitted.sampleProblemId : undefined,
          result: result.report.total_count ? { passed: result.report.passed_count, total: result.report.total_count } : undefined,
        });
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof TypeError ? '暂时无法连接运行服务，请稍后重试。' : (cause as Error).message);
      }
    } finally {
      if (!controller.signal.aborted) setRunning(false);
    }
  }

  function provideInput(line: string) {
    const options = runOptions(analysis?.trace.input);
    if (!draft || !options || options.mode !== 'script') return;
    const previous = typeof options.stdin === 'string' ? options.stdin.replace(/\r\n?/g, '\n') : '';
    const stdin = previous + (previous && !previous.endsWith('\n') ? '\n' : '') + line + '\n';
    if (Array.from(stdin).length > 16_000) {
      setError('输入超过 16,000 个字符，请在「输入与用例」中缩短后重试。');
      return;
    }
    const updated = { ...draft, input: JSON.stringify({ $run: { ...options, stdin } }, null, 2) };
    saveDraft(updated);
    void run(updated);
  }

  async function ask(userMessage = '') {
    if (!analysis?.report.diagnosis || !draft || asking) return;
    const controller = new AbortController();
    request.current = controller;
    setAsking(true);
    setHintError('');
    const conversation: ChatMessage[] = userMessage
      ? [...chat, { id: String(++messageId.current), role: 'user', content: userMessage }]
      : chat;
    setChat(conversation);
    const current = trace?.steps[step];
    const diagnosis = analysis.report.diagnosis;
    try {
      const message = await askSocraticTutor({
        problem: { title: sample?.title ?? title, function_name: analysis.entry_point ?? problem?.function_name },
        code: draft.code,
        diagnosis,
        counterexample: analysis.report.minimal_counterexample,
        hintLevel: Math.min(3, 1 + chat.filter((item) => item.role === 'assistant').length),
        userMessage,
        chatHistory: chat.map(({ role, content }) => ({ role, content })),
        observation: current && {
          line: current.line,
          source: draft.code.split('\n')[current.line - 1]?.trim() ?? '',
          variables: current.locals,
        },
        llmConfig: model,
      }, controller.signal);
      if (!controller.signal.aborted) {
        setChat([...conversation, {
          id: String(++messageId.current), role: 'assistant', content: message.reply, mode: message.mode,
        }]);
        updateAttempt(activeAttempt, (attempt) => ({
          ...attempt, hints: [...new Set([...(attempt.hints ?? []), message.reply.slice(0, 600)])].slice(-3),
        }));
      }
    } catch {
      if (!controller.signal.aborted) setHintError('提示暂时不可用，请重试。');
    } finally {
      if (!controller.signal.aborted) setAsking(false);
    }
  }

  return (
    <div className="app-shell" data-theme={theme} data-sidebar={sidebarOpen ? 'open' : 'closed'}>
      <header className="topbar">
        <div className="brand">
          <button ref={sidebarToggle} className="icon-button sidebar-toggle" type="button" aria-label={sidebarOpen ? '收起侧栏' : '展开侧栏'}
            aria-expanded={sidebarOpen} aria-controls="workspace-sidebar" onClick={() => setSidebarOpen((value) => !value)}>
            <PanelLeft size={19} />
          </button>
          <div className="brand-mark"><CodeXml size={21} strokeWidth={2.2} /></div>
          <span>AlgoPulse <small>智脉</small></span>
        </div>
        <button className="theme-switch" type="button" role="switch" aria-label="深色主题"
          aria-checked={theme === 'dark'} onClick={() => setTheme((value) => value === 'light' ? 'dark' : 'light')}>
          <span className={theme === 'light' ? 'selected' : ''}><Sun size={16} /></span>
          <span className={theme === 'dark' ? 'selected' : ''}><Moon size={15} /></span>
        </button>
      </header>

      <div className="workbench">
        <button className="sidebar-scrim" onClick={closeSidebar} aria-label="关闭侧栏" tabIndex={-1} />
        <div className="sidebar-slot" aria-hidden={!sidebarOpen} ref={(node) => {
          sidebarSlot.current = node;
          if (node) node.inert = !sidebarOpen;
        }}>
            <aside className="glass sidebar" id="workspace-sidebar">
              <div className="sidebar-head">
                <h2>工作区</h2>
                <button className="icon-button sidebar-close" onClick={closeSidebar} aria-label="收起侧栏"><X size={18} /></button>
              </div>
              <button className="nav-item custom-link" aria-current={custom ? 'page' : undefined}
                onClick={() => navigate({ id: CUSTOM, mode: 'practice' })}>
                <CodeXml size={17} /> 自定义函数
              </button>
              <details className="sidebar-group sidebar-fold problem-bank" open={problemBankOpen}
                onToggle={(event) => setProblemBankOpen(event.currentTarget.open)}>
                <summary className="nav-item">算法题库 <ChevronDown className="sidebar-chevron" size={14} aria-hidden="true" /></summary>
                <div className="problem-bank-content">
                  {problems.map((item) => (
                    <button className="nav-item" key={item.id} aria-current={!custom && id === item.id ? 'page' : undefined}
                      onClick={() => navigate({ id: item.id, mode: selection.mode })}>
                      <span>{item.title}</span>
                    </button>
                  ))}
                  {!problems.length && (
                    loadError ? <button className="text-action" onClick={() => { setLoadError(false); setRetry(retry + 1); }}>重新加载题库</button>
                      : <p className="muted">正在加载题库…</p>
                  )}
                </div>
              </details>
              {problem && draft && (
                <div className="sidebar-group">
                  <h3>题目模式</h3>
                  <div className="switch-group">
                    <button aria-pressed={!persistent} onClick={() => navigate({ id: problem.id, mode: 'demo' })}>演示</button>
                    <button aria-pressed={persistent} onClick={() => navigate({ id: problem.id, mode: 'practice' })}>练习</button>
                  </div>
                  {!persistent && (
                    <details className="examples">
                      <summary>演示代码</summary>
                      <button className="nav-item" onClick={() => changeDraft({ ...draft, code: problem.buggy_preset_code })}>载入典型错题</button>
                      <button className="nav-item" onClick={() => changeDraft({ ...draft, code: problem.reference_code })}>载入参考解法</button>
                    </details>
                  )}
                </div>
              )}
              {draft && <EditingInsights key={id} theme={theme} attempts={attempts}
                edits={editSummary} code={draft.code} tracking={draft.editing}
                onHypothesis={(number, hypothesis) => updateAttempt(number, (attempt) => ({
                  ...attempt, hypothesis, hypothesisFrame: attempt.pinnedFrame?.step, hypothesisRecordedAfter: latestAttempt?.number,
                }))}
                onTryNewInput={canCheckTransfer && !latestAttempt?.transfer ? () => {
                  setPlaying(false);
                  setView('report');
                  setTransferRequest((value) => value + 1);
                  if (!matchMedia('(min-width: 1050px)').matches) closeSidebar();
                } : undefined}
                onStartPractice={problem && !persistent ? () => navigate({ id: problem.id, mode: 'practice' }) : undefined} />}
              <div className="sidebar-tools">
                <button className="nav-item" onClick={() => setInputsOpen(true)} disabled={!draft}><FlaskConical size={17} /> 输入与用例</button>
                <button className="nav-item" onClick={() => setSettingsOpen(true)}><Settings2 size={17} /> 伴学设置</button>
              </div>
            </aside>
        </div>

        <main className="workspace-content">
          {draft ? (
            <>
              <div className="workspace-title">
                <div>
                  <div className="workspace-context">{custom ? '自由调试' : persistent ? '独立练习' : '错题演示'}</div>
                  <h1>{title}</h1>
                  <p>{problem?.description ?? '输入参数后运行你的 Python 函数，查看返回值和每一步的变量。'}</p>
                </div>
                <button className="primary-button" type="button" onClick={() => run()} disabled={running}>
                  <Play size={16} fill="currentColor" /> {running ? '运行中…' : '运行代码'}
                </button>
              </div>
              <div className="workspace-grid">
                <div className="glass code-panel">
                  <div className="panel-header">
                    <h2><CodeXml size={16} /> Python</h2>
                    {!sidebarOpen && <button className="text-action" onClick={() => setInputsOpen(true)}>输入与用例</button>}
                  </div>
                  <CodeWorkspace key={id + selection.mode} code={draft.code}
                    trackEdits={persistent} savedEdits={draft.editing}
                    onChangeCode={(code, editing) => { if (draft.code !== code) changeDraft({ ...draft, code, editing }); }}
                    activeLine={view === 'trace' ? trace?.steps[step]?.line ?? null : null}
                    suspectLine={analysis?.report.diagnosis?.suspect_line ?? null} theme={theme} />
                  <div className="panel-footer">
                    <span>{persistent ? storageAvailable ? '草稿保存在此浏览器' : '浏览器存储不可用' : '可编辑的示例'}</span>
                    {persistent && draft.result && <span>上次测试 {draft.result.passed} / {draft.result.total}</span>}
                  </div>
                </div>
                <RunResults
                  analysis={analysis} trace={trace} view={view} onView={(next) => {
                    if (next === 'trace') markTraceViewed(showFailure);
                    setPlaying(false);
                    setView(next);
                  }}
                  showingFailure={showFailure}
                  onSelectTrace={(failure, index = 0, autoplay = false) => {
                    markTraceViewed(failure);
                    setShowFailure(failure);
                    setStep(index);
                    setPlaying(autoplay);
                    setView('trace');
                  }}
                  step={step} onStep={setStep} playing={playing} onPlaying={setPlaying}
                  resultError={error} running={running}
                  chat={chat} asking={asking} hintError={hintError} onAsk={ask}
                  onOpenInput={() => setInputsOpen(true)}
                  onConfigureFunction={(name) => { setFunctionInput(name); setInputsOpen(true); }}
                  sample={sample} suggestedSample={suggestedSample}
                  onRunSample={(selected) => { void run({ ...draft, sampleProblemId: selected }); }}
                  onProvideInput={provideInput}
                  pinnedStep={latestAttempt?.pinnedFrame?.step}
                  onPinFailure={persistent && showFailure && latestAttempt?.failure?.id && trace?.steps[step]
                    ? () => {
                        const frame = trace.steps[step];
                        const finding = analysis?.report.diagnosis;
                        const verified = finding?.root_cause?.kind === 'reference_check' &&
                          (finding.root_cause.line === frame.line || finding.root_cause.related_lines?.includes(frame.line));
                        const corroborated = finding?.evidence?.step === frame.step || Boolean(verified) ||
                          Boolean(finding?.execution_influences?.some((item) => item.step === frame.step));
                        updateAttempt(activeAttempt, (attempt) => ({
                          ...attempt, pinnedFrame: { line: frame.line, step: frame.step, corroborated },
                        }));
                      } : undefined}
                  onTransferChecked={(note) => updateAttempt(activeAttempt, (attempt) => ({ ...attempt, transfer: attempt.transfer ?? note }))}
                  transferRequest={transferRequest}
                  onNextTransfer={() => { void run(draft, true); }}
                  onCheckTransfer={canCheckTransfer ? async (exercise, signal) => {
                    const result = await analyzeRun({
                      code: draft.code, problemId: sample?.id ?? id ?? CUSTOM, input: exercise.input, tests: [],
                      entryPoint: draft.entryPoint ?? '', referenceCode: custom && !sample ? draft.referenceCode : undefined,
                    }, signal);
                    const test = result.report.test_results.find((item) =>
                      JSON.stringify(item.input) === JSON.stringify(exercise.input));
                    if (!test) throw new Error('变式参考输出不可用');
                    return { expected: test.expected, actual: test.actual, programPassed: test.passed };
                  } : undefined}
                />
              </div>
              {persistent && <PracticeHistory key={id} attempts={attempts} stored={historyStored} />}
            </>
          ) : (
            <div className="glass empty-workspace">
              <h1>{loadError ? '题库暂时不可用' : '正在加载题库…'}</h1>
              {loadError && <button className="quiet-button" onClick={() => navigate({ id: CUSTOM, mode: 'practice' })}>打开自定义函数</button>}
            </div>
          )}
        </main>
      </div>

      {inputsOpen && draft && (
        <InputSettings key={id} custom={custom} draft={draft} functionInput={functionInput}
          scriptHint={scriptInput(analysis?.trace.input) || (!draft.entryPoint && /__name__\s*==\s*["']__main__["']|["']__main__["']\s*==\s*__name__/.test(draft.code))}
          onClose={() => { setInputsOpen(false); setFunctionInput(undefined); }}
          onSave={(next) => { changeDraft(next); setInputsOpen(false); setFunctionInput(undefined); }} />
      )}
      <LlmSettingsModal
        open={settingsOpen} onClose={() => setSettingsOpen(false)} config={model}
        onSave={(next) => { setModel(next); saveStorage(MODEL_KEY, next); }}
      />
    </div>
  );
}

export default App;
