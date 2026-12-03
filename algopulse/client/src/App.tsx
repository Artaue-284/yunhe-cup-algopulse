import React, { useCallback, useEffect, useState } from 'react';
import {
  askSocraticTutor,
  fetchProblems,
  fetchTelemetryReport,
  runDiagnose,
  runTrace,
} from './services/api';
import type {
  ChatMessage,
  CognitiveDiagnosis,
  DiagnoseResult,
  LlmConfig,
  Problem,
  TelemetryReport,
  TelemetryState,
  TraceResult,
} from './types';
import { HeaderBar } from './components/HeaderBar';
import { CodeWorkspace } from './components/CodeWorkspace';
import { ExecutionStage } from './components/ExecutionStage';
import { SocraticCoach } from './components/SocraticCoach';
import { CognitiveRadarModal } from './components/CognitiveRadarModal';
import { LlmSettingsModal } from './components/LlmSettingsModal';

const DEFAULT_LLM_CONFIG: LlmConfig = {
  provider: 'deepseek',
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
};

export function App() {
  const [problems, setProblems] = useState<Problem[]>([]);
  const [selectedProblem, setSelectedProblem] = useState<Problem | null>(null);
  const [code, setCode] = useState<string>('');
  const [customInputText, setCustomInputText] = useState<string>('');

  const [traceResult, setTraceResult] = useState<TraceResult | null>(null);
  const [diagnoseResult, setDiagnoseResult] = useState<DiagnoseResult | null>(null);
  const [diagnosisHistory, setDiagnosisHistory] = useState<CognitiveDiagnosis[]>([]);

  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(500);
  const [isRunning, setIsRunning] = useState<boolean>(false);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isTutorLoading, setIsTutorLoading] = useState<boolean>(false);

  const [telemetry, setTelemetry] = useState<TelemetryState>({
    totalKeystrokes: 0,
    totalTypedChars: 0,
    pasteCount: 0,
    pastedChars: 0,
    runCount: 0,
    debugIterations: 0,
    activeSeconds: 0,
  });
  const [telemetryReport, setTelemetryReport] = useState<TelemetryReport | null>(null);

  const [radarOpen, setRadarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [llmConfig, setLlmConfig] = useState<LlmConfig>(() => {
    try {
      const saved = localStorage.getItem('algopulse_llm_config');
      return saved ? JSON.parse(saved) : DEFAULT_LLM_CONFIG;
    } catch {
      return DEFAULT_LLM_CONFIG;
    }
  });

  // Load problems on mount
  useEffect(() => {
    fetchProblems()
      .then((list) => {
        setProblems(list);
        if (list.length > 0) {
          const first = list[0];
          setSelectedProblem(first);
          setCode(first.buggy_preset_code);
          setCustomInputText(JSON.stringify(first.default_input));
        }
      })
      .catch((err) => {
        console.error('Failed to fetch problems:', err);
      });
  }, []);

  // Refresh telemetry report whenever telemetry or history changes
  useEffect(() => {
    fetchTelemetryReport(telemetry, diagnosisHistory)
      .then((res) => {
        if (res.ok) setTelemetryReport(res.report);
      })
      .catch(() => {});
  }, [telemetry, diagnosisHistory]);

  // Playback timer
  useEffect(() => {
    if (!isPlaying || !traceResult || traceResult.steps.length === 0) return;
    const timer = setInterval(() => {
      setCurrentStepIndex((prev) => {
        if (prev >= traceResult.steps.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, playbackSpeed);
    return () => clearInterval(timer);
  }, [isPlaying, traceResult, playbackSpeed]);

  const handleSelectProblem = (problemId: string) => {
    const found = problems.find((p) => p.id === problemId);
    if (!found) return;
    setSelectedProblem(found);
    setCode(found.buggy_preset_code);
    setCustomInputText(JSON.stringify(found.default_input));
    setTraceResult(null);
    setDiagnoseResult(null);
    setChatMessages([]);
    setCurrentStepIndex(0);
    setIsPlaying(false);
  };

  const executeTraceAndDiagnose = useCallback(
    async (overrideInput?: Record<string, unknown>) => {
      if (!selectedProblem) return;
      setIsRunning(true);
      setIsPlaying(false);

      let parsedInput: Record<string, unknown> | null = overrideInput ?? null;
      if (!parsedInput && customInputText.trim()) {
        try {
          parsedInput = JSON.parse(customInputText);
        } catch {
          parsedInput = selectedProblem.default_input;
        }
      }

      setTelemetry((prev) => ({
        ...prev,
        runCount: prev.runCount + 1,
        debugIterations: prev.debugIterations + 1,
      }));

      try {
        const [tr, dg] = await Promise.all([
          runTrace(code, selectedProblem.id, parsedInput),
          runDiagnose(code, selectedProblem.id),
        ]);
        setTraceResult(tr);
        setDiagnoseResult(dg);
        setCurrentStepIndex(0);
        if (dg.diagnosis) {
          setDiagnosisHistory((prev) => [...prev, dg.diagnosis]);
          // Automatically push L1 Socratic greeting
          const tutorRes = await askSocraticTutor({
            problem: selectedProblem,
            code,
            diagnosis: dg.diagnosis,
            counterexample: dg.minimal_counterexample,
            hintLevel: 1,
            chatHistory: [],
            userMessage: '',
            llmConfig,
          });
          setChatMessages([
            {
              id: `msg-${Date.now()}`,
              role: 'assistant',
              content: tutorRes.reply,
              mode: tutorRes.mode,
              guardrailTriggered: tutorRes.guardrailTriggered,
            },
          ]);
        }
      } finally {
        setIsRunning(false);
      }
    },
    [selectedProblem, code, customInputText, llmConfig]
  );

  const handleRequestHint = async (level: number) => {
    if (!selectedProblem || !diagnoseResult) return;
    setIsTutorLoading(true);
    try {
      const res = await askSocraticTutor({
        problem: selectedProblem,
        code,
        diagnosis: diagnoseResult.diagnosis,
        counterexample: diagnoseResult.minimal_counterexample,
        hintLevel: level,
        chatHistory: chatMessages.map((m) => ({ role: m.role, content: m.content })),
        userMessage: '',
        llmConfig,
      });
      setChatMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          mode: res.mode,
          guardrailTriggered: res.guardrailTriggered,
        },
      ]);
    } finally {
      setIsTutorLoading(false);
    }
  };

  const handleSendMessage = async (msg: string) => {
    if (!selectedProblem || !diagnoseResult) return;
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: msg,
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setIsTutorLoading(true);
    try {
      const res = await askSocraticTutor({
        problem: selectedProblem,
        code,
        diagnosis: diagnoseResult.diagnosis,
        counterexample: diagnoseResult.minimal_counterexample,
        hintLevel: 2,
        chatHistory: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        userMessage: msg,
        llmConfig,
      });
      setChatMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          mode: res.mode,
          guardrailTriggered: res.guardrailTriggered,
        },
      ]);
    } finally {
      setIsTutorLoading(false);
    }
  };

  const handleSaveLlmConfig = (cfg: LlmConfig) => {
    setLlmConfig(cfg);
    localStorage.setItem('algopulse_llm_config', JSON.stringify(cfg));
  };

  const activeLine = traceResult?.steps[currentStepIndex]?.line ?? null;
  const suspectLine = diagnoseResult?.diagnosis?.suspect_line ?? null;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#090D16] text-slate-100">
      <HeaderBar
        problems={problems}
        selectedProblem={selectedProblem}
        onSelectProblem={handleSelectProblem}
        onLoadBuggyPreset={() => {
          if (selectedProblem) setCode(selectedProblem.buggy_preset_code);
        }}
        onLoadReference={() => {
          if (selectedProblem) setCode(selectedProblem.reference_code);
        }}
        onResetStarter={() => {
          if (selectedProblem) setCode(selectedProblem.starter_code);
        }}
        telemetryReport={telemetryReport}
        llmConfigured={Boolean(llmConfig.apiKey.trim())}
        onOpenRadar={() => setRadarOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* 3-Pane Studio Workspace */}
      <main className="grid flex-1 grid-cols-1 gap-3 overflow-hidden p-3 lg:grid-cols-12">
        <div className="h-full min-h-[340px] overflow-hidden lg:col-span-4">
          <CodeWorkspace
            problem={selectedProblem}
            code={code}
            onChangeCode={setCode}
            activeLine={activeLine}
            suspectLine={suspectLine}
            onRunTraceAndDiagnose={() => executeTraceAndDiagnose()}
            isRunning={isRunning}
            onKeystroke={(delta) =>
              setTelemetry((p) => ({
                ...p,
                totalKeystrokes: p.totalKeystrokes + 1,
                totalTypedChars: p.totalTypedChars + delta,
              }))
            }
            onPasteDetected={(len) =>
              setTelemetry((p) => ({
                ...p,
                pasteCount: p.pasteCount + 1,
                pastedChars: p.pastedChars + len,
              }))
            }
            customInputText={customInputText}
            onChangeCustomInput={setCustomInputText}
          />
        </div>

        <div className="h-full min-h-[380px] overflow-hidden lg:col-span-5">
          <ExecutionStage
            problem={selectedProblem}
            traceResult={traceResult}
            currentStepIndex={currentStepIndex}
            onChangeStep={(idx) => {
              setIsPlaying(false);
              setCurrentStepIndex(idx);
            }}
            isPlaying={isPlaying}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            playbackSpeed={playbackSpeed}
            onChangeSpeed={setPlaybackSpeed}
          />
        </div>

        <div className="h-full min-h-[340px] overflow-hidden lg:col-span-3">
          <SocraticCoach
            diagnoseResult={diagnoseResult}
            chatMessages={chatMessages}
            onRequestHint={handleRequestHint}
            onSendMessage={handleSendMessage}
            onUseCounterexample={(inp) => {
              setCustomInputText(JSON.stringify(inp));
              executeTraceAndDiagnose(inp);
            }}
            isTutorLoading={isTutorLoading}
          />
        </div>
      </main>

      <CognitiveRadarModal
        open={radarOpen}
        onClose={() => setRadarOpen(false)}
        report={telemetryReport}
      />

      <LlmSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={llmConfig}
        onSave={handleSaveLlmConfig}
      />
    </div>
  );
}

export default App;
