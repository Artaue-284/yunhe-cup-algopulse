# AlgoPulse 智脉 — 可视化执行轨迹与认知断点诊断 AI 编程伴学平台

> 第十八届/三十八届浙江工业大学“运河杯”大学生课外学术科技作品竞赛参赛作品（科技发明制作 B 类 · 信息技术组）

## 核心特性
1. **零侵入 Python 动态执行轨迹引擎 (`tracer/py_tracer.py`)**：基于 AST 安全校验与 `sys.settrace` 的沙箱单步追踪器，支持数组柱状图、单链表指针图、递归调用树、二叉树四类动态可视化。
2. **AST 认知断点诊断与最小反例发现 (`tracer/ast_analyzer.py`)**：自动定位学生代码的高频认知误区（边界遗漏 `OFF_BY_ONE`、数组越界、链表断链 `POINTER_LOSS`、递归基线缺失、双指针方向错误等），并自动提取最小失败反例。
3. **防剧透苏格拉底伴学引擎 (`server/services/socraticEngine.js`)**：支持接入 OpenAI 兼容大模型（DeepSeek / 通义千问 / OpenAI）与本地认知规则降级模式，内置**防剧透护栏（Anti-Spoiler Guardrail）**自动拦截完整答案代码块，提供 L1→L3 渐进式启发。
4. **防代写过程性遥测与认知雷达图 (`server/services/telemetryAnalyzer.js`)**：实时统计键盘敲击、外部粘贴占比、调试迭代次数，生成原创度评分与五维能力雷达图。

## 快速启动

```bash
# 1. 启动后端与前端（在 algopulse 目录下）
npm run dev
```
打开浏览器访问 `http://localhost:5173` 即可使用。

## 运行自动化量化评测基准

```bash
npm run benchmark
```
