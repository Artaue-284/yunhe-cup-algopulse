import type {
  CognitiveDiagnosis,
  DiagnoseResult,
  LlmConfig,
  Problem,
  TelemetryReport,
  TelemetryState,
  TestCaseResult,
  TraceResult,
} from '../types';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await resp.json();
  if (!resp.ok && !data) {
    throw new Error(`HTTP ${resp.status}`);
  }
  return data as T;
}

export async function fetchProblems(): Promise<Problem[]> {
  const resp = await fetch('/api/problems');
  const data = await resp.json();
  if (!data.ok) {
    throw new Error(data.error || '加载题库失败');
  }
  return data.problems;
}

export async function runTrace(
  code: string,
  problemId: string,
  customInput?: Record<string, unknown> | null
): Promise<TraceResult> {
  return postJson<TraceResult>('/api/trace', { code, problemId, customInput });
}

export async function runDiagnose(code: string, problemId: string): Promise<DiagnoseResult> {
  return postJson<DiagnoseResult>('/api/diagnose', { code, problemId });
}

export async function askSocraticTutor(payload: {
  problem: Problem;
  code: string;
  diagnosis: CognitiveDiagnosis;
  counterexample: TestCaseResult | null;
  hintLevel: number;
  chatHistory: { role: 'user' | 'assistant'; content: string }[];
  userMessage: string;
  llmConfig: LlmConfig;
}): Promise<{
  ok: boolean;
  reply: string;
  mode: 'live_llm' | 'local_socratic';
  guardrailTriggered?: boolean;
}> {
  return postJson('/api/tutor', payload);
}

export async function fetchTelemetryReport(
  telemetry: TelemetryState,
  diagnosisHistory: CognitiveDiagnosis[]
): Promise<{ ok: boolean; report: TelemetryReport }> {
  return postJson('/api/telemetry', { telemetry, diagnosisHistory });
}

export async function testLlmConnection(llmConfig: LlmConfig): Promise<{
  ok: boolean;
  message?: string;
  error?: string;
}> {
  return postJson('/api/test-llm', llmConfig);
}
