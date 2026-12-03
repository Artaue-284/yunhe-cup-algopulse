export type VisualizerType = 'array' | 'linked_list' | 'recursion_tree' | 'binary_tree';

export interface Problem {
  id: string;
  title: string;
  difficulty: string;
  visualizer: VisualizerType;
  category: string;
  knowledge_tags: string[];
  description: string;
  function_name: string;
  default_input: Record<string, unknown>;
  starter_code: string;
  buggy_preset_code: string;
  reference_code: string;
}

export interface LinkedListNodeData {
  id: string;
  val: number | string;
  next_id: string | null;
}

export interface LinkedListGraph {
  nodes: LinkedListNodeData[];
  pointers: Record<string, string | null>;
}

export interface BinaryTreeNodeData {
  id: string;
  val: number | string;
  is_active: boolean;
  left: BinaryTreeNodeData | null;
  right: BinaryTreeNodeData | null;
}

export interface RecursionNodeData {
  id: string;
  parent_id: string | null;
  func: string;
  args: string;
  ret: unknown;
  line: number;
  status: 'running' | 'done';
}

export interface TraceStep {
  step: number;
  line: number;
  event: 'line' | 'call' | 'return' | 'exception';
  func: string;
  locals: Record<string, unknown>;
  call_stack: string[];
  linked_list: LinkedListGraph | null;
  binary_tree: BinaryTreeNodeData | null;
  recursion_tree: RecursionNodeData[] | null;
  stdout: string;
  explanation: string;
}

export interface TraceResult {
  ok: boolean;
  problem_id?: string;
  visualizer?: VisualizerType;
  input?: Record<string, unknown>;
  return_value?: unknown;
  steps: TraceStep[];
  total_steps?: number;
  infinite_loop?: boolean;
  error?: string | null;
  error_type?: string;
  error_line?: number | null;
  stdout?: string;
  latency_ms?: number;
}

export interface TestCaseResult {
  input: Record<string, unknown>;
  expected: unknown;
  actual: unknown;
  passed: boolean;
  error?: string | null;
  error_line?: number | null;
  infinite_loop?: boolean;
  steps_count?: number;
}

export interface CognitiveDiagnosis {
  bug_type: string;
  diagnosis_title: string;
  diagnosis_summary: string;
  suspect_line: number | null;
  confidence: number;
  hints: {
    level_1: string;
    level_2: string;
    level_3: string;
  };
}

export interface DiagnoseResult {
  ok: boolean;
  problem_id?: string;
  passed_count: number;
  total_count: number;
  all_passed?: boolean;
  test_results: TestCaseResult[];
  minimal_counterexample: TestCaseResult | null;
  diagnosis: CognitiveDiagnosis;
  latency_ms?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: 'live_llm' | 'local_socratic';
  guardrailTriggered?: boolean;
}

export interface LlmConfig {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface TelemetryState {
  totalKeystrokes: number;
  totalTypedChars: number;
  pasteCount: number;
  pastedChars: number;
  runCount: number;
  debugIterations: number;
  activeSeconds: number;
}

export interface TelemetryReport {
  originalityScore: number;
  status: 'healthy' | 'caution' | 'warning';
  badgeText: string;
  pasteRatio: number;
  stats: TelemetryState;
  flags: string[];
  radar: { axis: string; score: number }[];
}
