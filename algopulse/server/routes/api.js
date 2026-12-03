const express = require('express');
const { runPythonScript } = require('../services/pythonRunner');
const { generateSocraticReply } = require('../services/socraticEngine');
const { analyzeTelemetry } = require('../services/telemetryAnalyzer');

const router = express.Router();

router.get('/health', (req, res) => {
  res.json({ ok: true, service: 'algopulse-server', timestamp: Date.now() });
});

router.get('/problems', async (req, res) => {
  try {
    const data = await runPythonScript('problems.py', {});
    // problems.py doesn't print on __main__, so let's invoke python inline via helper or add list mode
    res.json({ ok: true, problems: data });
  } catch {
    // Fallback: call python -c to dump list_problems_summary
    const { spawn } = require('child_process');
    const path = require('path');
    const tracerDir = path.resolve(__dirname, '../../tracer');
    const child = spawn(
      'python3',
      ['-c', 'import json; from problems import list_problems_summary; print(json.dumps(list_problems_summary(), ensure_ascii=False))'],
      { cwd: tracerDir }
    );
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (err += d.toString()));
    child.on('close', (code) => {
      if (code === 0 && out.trim()) {
        res.json({ ok: true, problems: JSON.parse(out.trim()) });
      } else {
        res.status(500).json({ ok: false, error: err || 'Failed to load problems' });
      }
    });
  }
});

router.post('/trace', async (req, res) => {
  try {
    const { code, problemId, customInput } = req.body || {};
    const result = await runPythonScript('py_tracer.py', {
      code: code || '',
      problem_id: problemId || 'binary_search',
      custom_input: customInput ?? null,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message, steps: [] });
  }
});

router.post('/diagnose', async (req, res) => {
  try {
    const { code, problemId } = req.body || {};
    const result = await runPythonScript('ast_analyzer.py', {
      code: code || '',
      problem_id: problemId || 'binary_search',
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.post('/tutor', async (req, res) => {
  try {
    const result = await generateSocraticReply(req.body || {});
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.post('/telemetry', (req, res) => {
  const { telemetry, diagnosisHistory } = req.body || {};
  const report = analyzeTelemetry(telemetry, diagnosisHistory);
  res.json({ ok: true, report });
});

router.post('/test-llm', async (req, res) => {
  const { apiKey, baseUrl, model } = req.body || {};
  if (!apiKey || !apiKey.trim()) {
    return res.status(400).json({ ok: false, error: '请先填写 API Key' });
  }
  const cleanUrl = (baseUrl || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
  const cleanModel = (model || 'deepseek-chat').trim();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const resp = await fetch(`${cleanUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: cleanModel,
        messages: [{ role: 'user', content: 'Hi, reply with OK only.' }],
        max_tokens: 10,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!resp.ok) {
      const text = await resp.text();
      return res.status(400).json({ ok: false, error: `HTTP ${resp.status}: ${text.slice(0, 150)}` });
    }
    const data = await resp.json();
    const content = data?.choices?.[0]?.message?.content || 'OK';
    res.json({ ok: true, message: `连接成功 (${cleanModel}): ${content}` });
  } catch (err) {
    res.status(500).json({ ok: false, error: `连接失败: ${err.message}` });
  }
});

module.exports = router;
