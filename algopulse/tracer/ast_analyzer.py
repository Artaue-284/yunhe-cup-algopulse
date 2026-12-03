# -*- coding: utf-8 -*-
"""AST cognitive bug classifier & minimal counterexample finder for AlgoPulse."""

import ast
import json
import sys
import time
from typing import Any, Dict, List, Optional, Tuple

from problems import PROBLEMS
from py_tracer import (
    SecurityViolation,
    linked_list_to_list,
    prepare_problem_args,
    trace_execution,
    validate_code_safety,
)


def _find_line_matching(lines: List[str], predicate: Any) -> Optional[int]:
    """Return 1-based line number matching predicate."""
    for idx, line in enumerate(lines, start=1):
        if predicate(line):
            return idx
    return None


def _run_single_test(code: str, problem: Dict[str, Any], test_case: Dict[str, Any]) -> Dict[str, Any]:
    """Run one test case using trace_execution (bounded steps & sandboxed)."""
    res = trace_execution(code, problem["id"], test_case["input"])
    expected = test_case["expected"]
    actual = res.get("return_value")
    passed = bool(res.get("ok")) and (actual == expected)
    return {
        "input": test_case["input"],
        "expected": expected,
        "actual": actual,
        "passed": passed,
        "error": res.get("error"),
        "error_line": res.get("error_line"),
        "infinite_loop": res.get("infinite_loop", False),
        "steps_count": res.get("total_steps", 0),
    }


def _input_complexity_key(inp: Dict[str, Any]) -> Tuple[int, str]:
    """Sort failing test cases so the smallest/simplest counterexample comes first."""
    size = 0
    for v in inp.values():
        if isinstance(v, list):
            size += len(v)
        elif isinstance(v, int):
            size += abs(v)
        else:
            size += 1
    return (size, json.dumps(inp, ensure_ascii=False))


def _classify_cognitive_bug(
    code: str,
    problem: Dict[str, Any],
    test_results: List[Dict[str, Any]],
    minimal_counterexample: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """Combine AST structural inspection with runtime failure signals."""
    lines = code.splitlines()
    tree = ast.parse(code)
    pid = problem["id"]

    # Check if all tests passed
    if all(t["passed"] for t in test_results):
        return {
            "bug_type": "PASSED",
            "diagnosis_title": "全部用例通过",
            "diagnosis_summary": "代码已通过所有边界与常规测试，逻辑正确且无越界或死循环风险。",
            "suspect_line": None,
            "confidence": 1.0,
            "hints": {
                "level_1": "太棒了！你的实现已通过所有测试。可以试着切换不同输入观察动画轨迹。",
                "level_2": "思考一下：当前解法的时间复杂度和空间复杂度分别是什么？还能否继续优化？",
                "level_3": "全部测试通过，建议点击右上角「认知雷达图」查看本次编码过程分析。",
            },
        }

    # Check runtime error / infinite loop first
    if minimal_counterexample and minimal_counterexample.get("infinite_loop"):
        loop_line = _find_line_matching(lines, lambda s: "while " in s or problem["function_name"] in s and "def " not in s)
        return {
            "bug_type": "INFINITE_LOOP",
            "diagnosis_title": "疑似死循环或无限递归",
            "diagnosis_summary": (
                f"在最小反例 {minimal_counterexample['input']} 下，程序执行超过 250 步仍未结束，"
                "通常是循环终止条件未推进或递归缺少终止边界。"
            ),
            "suspect_line": minimal_counterexample.get("error_line") or loop_line or 1,
            "confidence": 0.96,
            "hints": {
                "level_1": f"在输入 {minimal_counterexample['input']} 时，程序停不下来了。猜猜哪一个变量没有按预期变化？",
                "level_2": f"请重点观察第 {minimal_counterexample.get('error_line') or loop_line} 行附近的循环/递归条件，单步播放看看指针或参数是否一直停在原地。",
                "level_3": "检查是否漏掉了边界终止条件（如 n <= 1 或指针未移动），确保每次迭代都向终止态严格收敛。",
            },
        }

    if minimal_counterexample and minimal_counterexample.get("error"):
        err_msg = str(minimal_counterexample["error"])
        err_line = minimal_counterexample.get("error_line")
        if "IndexError" in err_msg:
            return {
                "bug_type": "INDEX_OUT_OF_BOUNDS",
                "diagnosis_title": "数组下标越界（Off-by-One）",
                "diagnosis_summary": (
                    f"当输入为 {minimal_counterexample['input']} 时，第 {err_line} 行访问了超出数组长度的索引。"
                ),
                "suspect_line": err_line or _find_line_matching(lines, lambda s: "[" in s and "]" in s),
                "confidence": 0.98,
                "hints": {
                    "level_1": f"用最小反例 {minimal_counterexample['input']} 走一遍：当循环变量取到最大值时，索引访问还在数组范围内吗？",
                    "level_2": f"注意第 {err_line} 行中的索引表达式（例如 j + 1），它的循环上界是否需要少走 1 步？",
                    "level_3": "将内层循环或访问上界收紧 1 位（例如 range(0, n - i - 1)），即可避免访问到 arr[n]。",
                },
            }
        if "RecursionError" in err_msg or "TypeError" in err_msg or "AttributeError" in err_msg:
            return {
                "bug_type": "MISSING_BASE_CASE",
                "diagnosis_title": "边界判空或递归基线缺失",
                "diagnosis_summary": (
                    f"反例 {minimal_counterexample['input']} 触发了 {err_msg}，说明未正确处理极小输入或空节点。"
                ),
                "suspect_line": err_line or 2,
                "confidence": 0.92,
                "hints": {
                    "level_1": f"当输入是极小值或空结构 {minimal_counterexample['input']} 时，代码在进入主逻辑前有做边界判断吗？",
                    "level_2": f"第 {err_line} 行抛出了 `{err_msg}`。检查前面是否漏掉了 `n == 0` 或 `is None` 的返回条件。",
                    "level_3": "在函数最开头补充对最小边界（如 n <= 1 或 node is None）的直接 return 处理。",
                },
            }

    # Problem-specific AST cognitive pattern detectors
    if pid == "binary_search":
        for node in ast.walk(tree):
            if isinstance(node, ast.While) and isinstance(node.test, ast.Compare):
                if any(isinstance(op, ast.Lt) for op in node.test.ops):
                    return {
                        "bug_type": "OFF_BY_ONE",
                        "diagnosis_title": "二分查找边界遗漏（区间收窄错误）",
                        "diagnosis_summary": (
                            f"第 {node.lineno} 行使用了严格小于 `left < right`，"
                            f"导致当区间只剩 1 个元素（如反例 {minimal_counterexample['input']}）时提前退出循环。"
                        ),
                        "suspect_line": node.lineno,
                        "confidence": 0.95,
                        "hints": {
                            "level_1": f"在最小反例 {minimal_counterexample['input']} 中，当 left 和 right 指向同一个元素时，循环还继续吗？",
                            "level_2": f"看第 {node.lineno} 行的循环条件：既然初始化是闭区间 [0, len(nums)-1]，left == right 时区间还合法吗？",
                            "level_3": "闭区间写法中，循环条件应允许左右指针重合（while left <= right）。",
                        },
                    }

    if pid == "reverse_linked_list":
        assign_lines: List[Tuple[int, str]] = []
        for node in ast.walk(tree):
            if isinstance(node, ast.Assign):
                src = ast.get_source_segment(code, node) or ""
                assign_lines.append((node.lineno, src))
        overwrite_line = None
        save_line = None
        for ln, src in assign_lines:
            if ".next" in src and src.split("=")[0].strip().endswith(".next"):
                overwrite_line = ln
            if "curr.next" in src and "=" in src and not src.split("=")[0].strip().endswith(".next"):
                save_line = ln
        if overwrite_line is not None and (save_line is None or save_line > overwrite_line):
            return {
                "bug_type": "POINTER_LOSS",
                "diagnosis_title": "链表断链：覆盖指针前未暂存后继节点",
                "diagnosis_summary": (
                    f"第 {overwrite_line} 行直接修改了 `curr.next`，但此前未保存原后继节点，"
                    "导致链表后续节点丢失，无法继续向后遍历。"
                ),
                "suspect_line": overwrite_line,
                "confidence": 0.97,
                "hints": {
                    "level_1": f"在反例 {minimal_counterexample['input']} 的第 1 轮循环后，用上方动画观察 curr.next 指向了哪里？",
                    "level_2": f"第 {overwrite_line} 行把 curr.next 改成了 prev，那原本在后面的节点 `2` 还能通过 curr.next 找到吗？",
                    "level_3": "在修改 curr.next 之前，先用一个临时变量（如 nxt = curr.next）把原后继节点存起来，最后再让 curr = nxt。",
                },
            }

    if pid == "two_sum_sorted":
        for node in ast.walk(tree):
            if isinstance(node, ast.If):
                seg = ast.get_source_segment(code, node) or ""
                if "<" in seg and "right -=" in seg:
                    return {
                        "bug_type": "WRONG_POINTER_DIRECTION",
                        "diagnosis_title": "双指针收缩方向与单调性相反",
                        "diagnosis_summary": (
                            f"第 {node.lineno} 行附近在总和小于 target 时向左移动了 right，"
                            "因为数组升序，减小 right 只会让两数之和变得更小。"
                        ),
                        "suspect_line": node.lineno,
                        "confidence": 0.93,
                        "hints": {
                            "level_1": f"输入 {minimal_counterexample['input']} 是升序排列的。当前两数之和太小时，我们应该让和变大还是变小？",
                            "level_2": f"观察第 {node.lineno} 行附近的分支：在升序数组中，移动 left 和移动 right 分别会让总和如何变化？",
                            "level_3": "当 total < target 时应向右移动 left（left += 1）以增大总和；当 total > target 时才向左移动 right。",
                        },
                    }

    if pid == "climb_stairs":
        return {
            "bug_type": "MISSING_BASE_CASE",
            "diagnosis_title": "递归基线条件覆盖不全",
            "diagnosis_summary": (
                f"输入反例 {minimal_counterexample['input']} 未命中终止条件，"
                "导致函数继续向下递归到负数并引发异常或错误结果。"
            ),
            "suspect_line": _find_line_matching(lines, lambda s: "if " in s) or 2,
            "confidence": 0.90,
            "hints": {
                "level_1": f"在递归树视图中看看输入 {minimal_counterexample['input']} 时，n 变成了什么值？",
                "level_2": "当 n=2 调用 climb_stairs(2-2) 时，会传入 n=0。你的 if 条件拦住 n=0 了吗？",
                "level_3": "将终止条件设为 `if n <= 1: return 1`，即可同时覆盖 n=0 与 n=1。",
            },
        }

    if pid == "max_depth_tree":
        return {
            "bug_type": "WRONG_RETURN_LOGIC",
            "diagnosis_title": "分治合并遗漏当前节点深度 (+1)",
            "diagnosis_summary": (
                f"在反例 {minimal_counterexample['input']} 中，子树深度合并时未计入当前根节点自身这一层。"
            ),
            "suspect_line": _find_line_matching(lines, lambda s: "return " in s and "max(" in s) or len(lines),
            "confidence": 0.91,
            "hints": {
                "level_1": f"用单节点反例 {minimal_counterexample['input']} 走一遍：左右子树深度都是 0，那整棵树的深度应该是多少？",
                "level_2": "请看最后一行的 return 语句：取完左右子树最大深度后，当前这一层本身算不算 1 层深度？",
                "level_3": "在合并返回值时加上当前层高度：`return max(left_d, right_d) + 1`。",
            },
        }

    # Generic fallback
    ret_line = _find_line_matching(lines, lambda s: "return " in s) or 1
    return {
        "bug_type": "WRONG_RETURN_LOGIC",
        "diagnosis_title": "逻辑输出与预期不符",
        "diagnosis_summary": (
            f"在最小反例 {minimal_counterexample['input']} 下，期望输出 "
            f"{minimal_counterexample['expected']}，实际输出 {minimal_counterexample['actual']}。"
        ),
        "suspect_line": ret_line,
        "confidence": 0.80,
        "hints": {
            "level_1": f"先用最小反例 {minimal_counterexample['input']} 单步播放一遍，看看哪一步的状态和你脑中想的不一样？",
            "level_2": f"对比期望输出 {minimal_counterexample['expected']} 和实际输出 {minimal_counterexample['actual']}，检查第 {ret_line} 行附近的计算或返回逻辑。",
            "level_3": "对照题目要求，检查循环条件、分支判断与返回值更新是否完整覆盖所有情况。",
        },
    }


def diagnose_submission(code: str, problem_id: str) -> Dict[str, Any]:
    """Run all tests, extract minimal counterexample, and diagnose cognitive bug."""
    t0 = time.perf_counter()
    if problem_id not in PROBLEMS:
        return {"ok": False, "error": f"未知题目 ID: {problem_id}"}

    problem = PROBLEMS[problem_id]

    try:
        validate_code_safety(code)
    except SyntaxError as exc:
        return {
            "ok": False,
            "passed_count": 0,
            "total_count": len(problem["test_cases"]),
            "test_results": [],
            "minimal_counterexample": None,
            "diagnosis": {
                "bug_type": "SYNTAX_ERROR",
                "diagnosis_title": "Python 语法错误",
                "diagnosis_summary": f"第 {exc.lineno} 行存在语法问题：{exc.msg}",
                "suspect_line": exc.lineno or 1,
                "confidence": 1.0,
                "hints": {
                    "level_1": f"请检查第 {exc.lineno} 行是否有拼写、缩进或冒号遗漏。",
                    "level_2": f"编译器提示：{exc.msg}。",
                    "level_3": "修复语法错误后即可启动动态轨迹追踪。",
                },
            },
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
        }
    except SecurityViolation as exc:
        return {
            "ok": False,
            "passed_count": 0,
            "total_count": len(problem["test_cases"]),
            "test_results": [],
            "minimal_counterexample": None,
            "diagnosis": {
                "bug_type": "SECURITY_VIOLATION",
                "diagnosis_title": "安全沙箱拦截",
                "diagnosis_summary": str(exc),
                "suspect_line": 1,
                "confidence": 1.0,
                "hints": {
                    "level_1": "沙箱仅允许使用基础算法与数据结构操作。",
                    "level_2": str(exc),
                    "level_3": "请移除受限模块或系统函数调用。",
                },
            },
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
        }

    test_results: List[Dict[str, Any]] = []
    for tc in problem["test_cases"]:
        test_results.append(_run_single_test(code, problem, tc))

    failing = [tr for tr in test_results if not tr["passed"]]
    failing.sort(key=lambda item: _input_complexity_key(item["input"]))
    minimal_counterexample = failing[0] if failing else None

    diagnosis = _classify_cognitive_bug(code, problem, test_results, minimal_counterexample)
    passed_count = sum(1 for tr in test_results if tr["passed"])

    return {
        "ok": True,
        "problem_id": problem_id,
        "passed_count": passed_count,
        "total_count": len(test_results),
        "all_passed": passed_count == len(test_results),
        "test_results": test_results,
        "minimal_counterexample": minimal_counterexample,
        "diagnosis": diagnosis,
        "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
    }


if __name__ == "__main__":
    payload = json.loads(sys.stdin.read() or "{}")
    res = diagnose_submission(
        code=payload.get("code", ""),
        problem_id=payload.get("problem_id", "binary_search"),
    )
    print(json.dumps(res, ensure_ascii=False))
