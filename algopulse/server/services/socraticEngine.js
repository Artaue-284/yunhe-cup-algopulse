/**
 * Socratic Tutoring Engine with Anti-Spoiler Guardrail and Local Deterministic Fallback.
 */

const SYSTEM_PROMPT = `你是 AlgoPulse「智脉」的苏格拉底式算法伴学助教。
核心原则（必须严格遵守）：
1. 【绝对禁止直接给出完整代码答案】或完整修复函数，不要输出超过 2 行的代码块。
2. 你必须基于系统提供的「AST认知断点诊断」与「最小反例」，用启发式提问引导学生自己发现逻辑漏洞。
3. 每次回复控制在 80~160 字以内，结构清晰、语气鼓励且专业。
4. 根据请求的提示等级调整引导深度：
   - level 1（启发提问）：只提出 1 个针对反例的思考问题，不点破具体行号和写法。
   - level 2（定位反例）：指出可疑行号附近的逻辑矛盾，引导推演反例。
   - level 3（边界提示）：点明缺失的边界条件或指针保存思路，但仍不直接写出完整函数代码。`;

/**
 * Check and redact spoilers if the LLM accidentally outputs a full solution block.
 */
function applyAntiSpoilerGuardrail(replyText, functionName) {
  if (!replyText) return { text: replyText, guardrailTriggered: false };

  let guardrailTriggered = false;
  let sanitized = replyText;

  // Detect fenced code blocks >= 4 lines or containing `def <functionName>`
  const codeBlockRegex = /```[\s\S]*?```/g;
  sanitized = sanitized.replace(codeBlockRegex, (block) => {
    const innerLines = block
      .replace(/^```[^\n]*\n?/, '')
      .replace(/```$/, '')
      .trim()
      .split('\n');
    const hasFuncDef = functionName && block.includes(`def ${functionName}`);
    if (innerLines.length >= 4 || hasFuncDef) {
      guardrailTriggered = true;
      return '\n> 🛡️ **[防剧透护栏已拦截完整代码片段]**：为了保证你的独立思考体验，我已隐藏具体实现代码。请结合上方的最小反例与提示，尝试自己修改对应行！\n';
    }
    return block;
  });

  // Also guard unfenced `def <func>` multi-line blocks
  if (!guardrailTriggered && functionName && sanitized.includes(`def ${functionName}(`)) {
    guardrailTriggered = true;
    sanitized = sanitized.replace(
      new RegExp(`def ${functionName}\\([\\s\\S]*`, 'm'),
      '\n> 🛡️ **[防剧透护栏已拦截函数定义]**：试着根据思路自己补全函数体吧！'
    );
  }

  return { text: sanitized.trim(), guardrailTriggered };
}

/**
 * Deterministic local Socratic engine when no external LLM API key is configured.
 */
function buildLocalSocraticReply({ problem, diagnosis, counterexample, hintLevel, userMessage }) {
  const levelKey = `level_${Math.min(3, Math.max(1, Number(hintLevel) || 1))}`;
  const hints = diagnosis?.hints || {};
  const baseHint = hints[levelKey] || diagnosis?.diagnosis_summary || '请点击上方单步播放按钮，观察变量在反例下的变化过程。';

  if (diagnosis?.bug_type === 'PASSED') {
    return {
      reply: `🎉 你的代码已通过全部测试用例！${userMessage ? `\n\n关于你的问题「${userMessage}」：` : ''}可以进一步思考当前算法的时间与空间复杂度，或者点击右上角「认知雷达图」查看本次思维轨迹评估。`,
      mode: 'local_socratic',
      guardrailTriggered: false,
    };
  }

  const ceStr = counterexample ? JSON.stringify(counterexample.input) : '当前输入';
  const suspectLine = diagnosis?.suspect_line ? `第 ${diagnosis.suspect_line} 行` : '关键逻辑处';

  let reply = '';
  if (userMessage && userMessage.trim()) {
    reply = `收到你的思考！结合 AST 诊断（**${diagnosis?.diagnosis_title || '逻辑断点'}**，关注 **${suspectLine}**）与最小反例 \`${ceStr}\`：\n\n${baseHint}`;
  } else {
    const levelLabel = levelKey === 'level_1' ? 'L1 启发提问' : levelKey === 'level_2' ? 'L2 定位反例' : 'L3 边界提示';
    reply = `**【${levelLabel}】**\n${baseHint}`;
  }

  return {
    reply,
    mode: 'local_socratic',
    guardrailTriggered: false,
  };
}

/**
 * Generate Socratic tutor response using OpenAI-compatible API or local fallback.
 */
async function generateSocraticReply({
  problem,
  code,
  diagnosis,
  counterexample,
  hintLevel = 1,
  chatHistory = [],
  userMessage = '',
  llmConfig = {},
}) {
  const apiKey = (llmConfig.apiKey || process.env.LLM_API_KEY || '').trim();
  const baseUrl = (llmConfig.baseUrl || process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
  const model = (llmConfig.model || process.env.LLM_MODEL || 'deepseek-chat').trim();

  if (!apiKey) {
    return buildLocalSocraticReply({ problem, diagnosis, counterexample, hintLevel, userMessage });
  }

  const contextMsg = [
    `题目：${problem?.title || ''}（函数名：${problem?.function_name || ''}）`,
    `学生代码：\n\`\`\`python\n${code || ''}\n\`\`\``,
    `AST认知诊断：${diagnosis?.diagnosis_title || ''}（类型：${diagnosis?.bug_type || ''}，可疑行：第 ${diagnosis?.suspect_line || '?'} 行）`,
    `诊断摘要：${diagnosis?.diagnosis_summary || ''}`,
    counterexample
      ? `最小反例：输入=${JSON.stringify(counterexample.input)}，期望=${JSON.stringify(counterexample.expected)}，实际=${JSON.stringify(counterexample.actual)}${counterexample.error ? `，异常=${counterexample.error}` : ''}`
      : '测试全部通过',
    `当前要求提示等级：Level ${hintLevel}`,
    userMessage ? `学生提问：${userMessage}` : '请根据当前提示等级主动给出一条苏格拉底式引导。',
  ].join('\n');

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...chatHistory.slice(-6).map((m) => ({
      role: m.role === 'user' ? 'user' : 'assistant',
      content: m.content,
    })),
    { role: 'user', content: contextMsg },
  ];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.4,
        max_tokens: 350,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      const errBody = await response.text();
      throw new Error(`LLM HTTP ${response.status}: ${errBody.slice(0, 120)}`);
    }

    const data = await response.json();
    const rawReply = data?.choices?.[0]?.message?.content?.trim();
    if (!rawReply) {
      throw new Error('Empty response from LLM');
    }

    const { text, guardrailTriggered } = applyAntiSpoilerGuardrail(rawReply, problem?.function_name);
    return {
      reply: text,
      mode: 'live_llm',
      model,
      guardrailTriggered,
    };
  } catch (err) {
    const fallback = buildLocalSocraticReply({ problem, diagnosis, counterexample, hintLevel, userMessage });
    return {
      ...fallback,
      fallbackReason: err.message,
    };
  }
}

module.exports = {
  generateSocraticReply,
  applyAntiSpoilerGuardrail,
};
