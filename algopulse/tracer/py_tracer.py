# -*- coding: utf-8 -*-
"""Sandboxed Python 3.9 execution tracer using sys.settrace for AlgoPulse."""

import ast
import copy
import io
import json
import sys
import time
from contextlib import redirect_stdout
from typing import Any, Dict, List, Optional, Set, Tuple

from problems import PROBLEMS


MAX_STEPS = 250

BLOCKED_MODULES: Set[str] = {
    "os", "sys", "subprocess", "socket", "shutil", "pathlib",
    "ctypes", "importlib", "urllib", "http", "ftplib", "multiprocessing",
    "threading", "signal", "resource", "pty", "fcntl", "pickle",
}

BLOCKED_CALLS: Set[str] = {
    "open", "eval", "exec", "__import__", "compile", "input",
    "breakpoint", "exit", "quit", "globals", "locals", "vars",
}


class SecurityViolation(Exception):
    """Raised when user code attempts a disallowed operation."""


class StepLimitExceeded(Exception):
    """Raised when traced execution exceeds MAX_STEPS."""


class ListNode:
    """Standard singly-linked list node."""

    def __init__(self, val: Any = 0, next_node: Optional["ListNode"] = None) -> None:
        self.val = val
        self.next = next_node


class TreeNode:
    """Standard binary tree node."""

    def __init__(
        self,
        val: Any = 0,
        left: Optional["TreeNode"] = None,
        right: Optional["TreeNode"] = None,
    ) -> None:
        self.val = val
        self.left = left
        self.right = right


def build_linked_list(values: List[Any]) -> Optional[ListNode]:
    """Build a linked list from a Python list."""
    if not values:
        return None
    head = ListNode(values[0])
    curr = head
    for val in values[1:]:
        curr.next = ListNode(val)
        curr = curr.next
    return head


def linked_list_to_list(head: Optional[ListNode], max_nodes: int = 40) -> List[Any]:
    """Convert a linked list back to a Python list safely (cycle-guarded)."""
    result: List[Any] = []
    seen: Set[int] = set()
    curr = head
    while curr is not None and len(result) < max_nodes:
        obj_id = id(curr)
        if obj_id in seen:
            result.append("...CYCLE")
            break
        seen.add(obj_id)
        result.append(curr.val)
        curr = curr.next
    return result


def build_binary_tree(values: List[Optional[Any]]) -> Optional[TreeNode]:
    """Build a binary tree from level-order list representation."""
    if not values or values[0] is None:
        return None
    root = TreeNode(values[0])
    queue: List[TreeNode] = [root]
    idx = 1
    while queue and idx < len(values):
        node = queue.pop(0)
        if idx < len(values) and values[idx] is not None:
            node.left = TreeNode(values[idx])
            queue.append(node.left)
        idx += 1
        if idx < len(values) and values[idx] is not None:
            node.right = TreeNode(values[idx])
            queue.append(node.right)
        idx += 1
    return root


def validate_code_safety(code: str) -> None:
    """Parse AST and reject dangerous imports, calls, or dunder escapes."""
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        raise exc

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root_mod = alias.name.split(".")[0]
                if root_mod in BLOCKED_MODULES:
                    raise SecurityViolation(f"禁止导入受限模块: {root_mod}")
        elif isinstance(node, ast.ImportFrom):
            if node.module:
                root_mod = node.module.split(".")[0]
                if root_mod in BLOCKED_MODULES:
                    raise SecurityViolation(f"禁止从受限模块导入: {root_mod}")
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in BLOCKED_CALLS:
                raise SecurityViolation(f"禁止调用危险内置函数: {node.func.id}")
        elif isinstance(node, ast.Attribute):
            if node.attr.startswith("__") and node.attr.endswith("__"):
                raise SecurityViolation(f"禁止访问内部魔术属性: {node.attr}")


def serialize_linked_nodes(nodes_pool: List[ListNode]) -> List[Dict[str, Any]]:
    """Serialize all known ListNode instances into a graph structure."""
    id_map: Dict[int, str] = {}
    ordered: List[ListNode] = []
    seen: Set[int] = set()

    def register(node: Optional[ListNode]) -> None:
        curr = node
        steps = 0
        while curr is not None and isinstance(curr, ListNode) and steps < 30:
            oid = id(curr)
            if oid not in seen:
                seen.add(oid)
                id_map[oid] = f"n{len(ordered)}"
                ordered.append(curr)
            else:
                break
            curr = curr.next
            steps += 1

    for n in nodes_pool:
        register(n)

    serialized: List[Dict[str, Any]] = []
    for node in ordered:
        nxt_id: Optional[str] = None
        if node.next is not None and id(node.next) in id_map:
            nxt_id = id_map[id(node.next)]
        serialized.append({
            "id": id_map[id(node)],
            "val": node.val,
            "next_id": nxt_id,
        })
    return serialized


def serialize_binary_tree(root: Optional[TreeNode], active_node: Optional[TreeNode] = None) -> Optional[Dict[str, Any]]:
    """Serialize a TreeNode hierarchy into nested JSON."""
    seen: Set[int] = set()

    def walk(node: Optional[TreeNode], depth: int) -> Optional[Dict[str, Any]]:
        if node is None or depth > 12:
            return None
        oid = id(node)
        if oid in seen:
            return None
        seen.add(oid)
        return {
            "id": f"t{oid}",
            "val": node.val,
            "is_active": active_node is not None and oid == id(active_node),
            "left": walk(node.left, depth + 1),
            "right": walk(node.right, depth + 1),
        }

    return walk(root, 0)


def safe_serialize_value(val: Any, depth: int = 0) -> Any:
    """Safely convert Python runtime values into JSON-serializable structures."""
    if depth > 4:
        return repr(val)[:60]
    if val is None or isinstance(val, (bool, int, float)):
        return val
    if isinstance(val, str):
        return val[:120]
    if isinstance(val, (list, tuple)):
        return [safe_serialize_value(x, depth + 1) for x in list(val)[:40]]
    if isinstance(val, dict):
        out: Dict[str, Any] = {}
        for k, v in list(val.items())[:25]:
            out[str(k)] = safe_serialize_value(v, depth + 1)
        return out
    if isinstance(val, ListNode):
        return {"__type__": "ListNode", "val": val.val, "id": id(val)}
    if isinstance(val, TreeNode):
        return {"__type__": "TreeNode", "val": val.val, "id": id(val)}
    return repr(val)[:80]


def format_arg_summary(args_dict: Dict[str, Any]) -> str:
    """Format function call arguments concisely."""
    parts: List[str] = []
    for k, v in args_dict.items():
        if isinstance(v, ListNode):
            parts.append(f"{k}=Node({v.val})")
        elif isinstance(v, TreeNode):
            parts.append(f"{k}=Tree({v.val})")
        elif isinstance(v, list):
            parts.append(f"{k}={v[:6]}")
        else:
            parts.append(f"{k}={v}")
    return ", ".join(parts)


def build_step_explanation(
    event: str,
    line_no: int,
    source_line: str,
    locals_dict: Dict[str, Any],
    ret_val: Any = None,
) -> str:
    """Generate a concise Chinese narration for the current execution frame."""
    stripped = source_line.strip()
    if event == "call":
        return f"第 {line_no} 行：进入函数调用 `{stripped}`"
    if event == "return":
        return f"第 {line_no} 行：函数返回 `{safe_serialize_value(ret_val)}`"
    if event == "exception":
        return f"第 {line_no} 行：触发运行时异常 `{stripped}`"

    if stripped.startswith("while "):
        return f"第 {line_no} 行：检查循环条件 `{stripped}`"
    if stripped.startswith("for "):
        return f"第 {line_no} 行：进入迭代步 `{stripped}`"
    if stripped.startswith("if ") or stripped.startswith("elif "):
        return f"第 {line_no} 行：判断分支 `{stripped}`"
    if stripped.startswith("return "):
        return f"第 {line_no} 行：准备返回 `{stripped}`"
    if "=" in stripped and not stripped.startswith("#"):
        return f"第 {line_no} 行：执行状态更新 `{stripped}`"
    return f"第 {line_no} 行：执行 `{stripped}`"


def prepare_problem_args(problem: Dict[str, Any], raw_input: Dict[str, Any]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Build Python call kwargs and keep references to root ListNode/TreeNode."""
    kwargs: Dict[str, Any] = {}
    meta: Dict[str, Any] = {"list_nodes": [], "tree_root": None}
    vis = problem["visualizer"]

    for k, v in raw_input.items():
        if vis == "linked_list" and k == "head":
            head = build_linked_list(v if isinstance(v, list) else [])
            kwargs[k] = head
            # Collect all initial ListNodes so severed nodes stay visible
            curr = head
            while curr is not None:
                meta["list_nodes"].append(curr)
                curr = curr.next
        elif vis == "binary_tree" and k == "root":
            root = build_binary_tree(v if isinstance(v, list) else [])
            kwargs[k] = root
            meta["tree_root"] = root
        else:
            kwargs[k] = copy.deepcopy(v)
    return kwargs, meta


def trace_execution(code: str, problem_id: str, custom_input: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Execute user code under sys.settrace and return step-by-step trace."""
    t0 = time.perf_counter()
    if problem_id not in PROBLEMS:
        return {"ok": False, "error": f"未知题目 ID: {problem_id}", "steps": []}

    problem = PROBLEMS[problem_id]
    raw_input = custom_input if custom_input is not None else problem["default_input"]

    try:
        validate_code_safety(code)
    except SyntaxError as exc:
        return {
            "ok": False,
            "error_type": "SYNTAX_ERROR",
            "error": f"语法错误 (第 {exc.lineno} 行): {exc.msg}",
            "error_line": exc.lineno,
            "steps": [],
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
        }
    except SecurityViolation as exc:
        return {
            "ok": False,
            "error_type": "SECURITY_VIOLATION",
            "error": str(exc),
            "steps": [],
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
        }

    source_lines = code.splitlines()
    safe_builtins = {
        "len": len, "range": range, "min": min, "max": max, "abs": abs,
        "sum": sum, "sorted": sorted, "enumerate": enumerate, "zip": zip,
        "list": list, "dict": dict, "set": set, "tuple": tuple, "int": int,
        "float": float, "str": str, "bool": bool, "print": print,
        "isinstance": isinstance, "None": None, "True": True, "False": False,
        "ListNode": ListNode, "TreeNode": TreeNode,
    }
    env: Dict[str, Any] = {"__builtins__": safe_builtins}

    try:
        compiled = compile(code, "<user_code>", "exec")
        exec(compiled, env)
    except Exception as exc:
        return {
            "ok": False,
            "error_type": "RUNTIME_ERROR",
            "error": f"{type(exc).__name__}: {exc}",
            "steps": [],
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
        }

    func_name = problem["function_name"]
    if func_name not in env or not callable(env[func_name]):
        return {
            "ok": False,
            "error_type": "MISSING_FUNCTION",
            "error": f"未找到入口函数 `{func_name}`，请保留函数签名。",
            "steps": [],
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
        }

    kwargs, meta = prepare_problem_args(problem, raw_input)
    steps: List[Dict[str, Any]] = []
    recursion_nodes: List[Dict[str, Any]] = []
    frame_node_map: Dict[int, str] = {}
    call_stack_names: List[str] = []
    stdout_buf = io.StringIO()
    infinite_loop = False
    runtime_error: Optional[str] = None
    error_line: Optional[int] = None
    return_value: Any = None

    def tracer(frame: Any, event: str, arg: Any) -> Any:
        nonlocal infinite_loop, runtime_error, error_line

        if frame.f_code.co_filename != "<user_code>":
            return tracer
        if frame.f_code.co_name == "<module>":
            return tracer

        if len(steps) >= MAX_STEPS:
            infinite_loop = True
            raise StepLimitExceeded("超过最大执行步数限制 (250步)，疑似死循环或递归过深")

        line_no = frame.f_lineno
        src_line = source_lines[line_no - 1] if 1 <= line_no <= len(source_lines) else ""
        func = frame.f_code.co_name

        # Maintain recursion node tree
        fid = id(frame)
        if event == "call":
            parent_fid = id(frame.f_back) if frame.f_back else None
            parent_nid = frame_node_map.get(parent_fid) if parent_fid else None
            nid = f"r{len(recursion_nodes)}"
            frame_node_map[fid] = nid
            arg_summary = format_arg_summary(dict(frame.f_locals))
            recursion_nodes.append({
                "id": nid,
                "parent_id": parent_nid,
                "func": func,
                "args": arg_summary,
                "ret": None,
                "line": line_no,
                "status": "running",
            })
            call_stack_names.append(f"{func}({arg_summary})")
        elif event == "return":
            nid = frame_node_map.get(fid)
            if nid:
                for rn in recursion_nodes:
                    if rn["id"] == nid:
                        rn["ret"] = safe_serialize_value(arg)
                        rn["status"] = "done"
                        break
            if call_stack_names:
                call_stack_names.pop()
        elif event == "exception":
            exc_type, exc_val, _ = arg
            runtime_error = f"{exc_type.__name__}: {exc_val}"
            error_line = line_no

        # Serialize locals cleanly
        serialized_locals: Dict[str, Any] = {}
        active_tree_node: Optional[TreeNode] = None
        dynamic_list_nodes: List[ListNode] = list(meta["list_nodes"])

        for lk, lv in frame.f_locals.items():
            if lk.startswith("__"):
                continue
            if isinstance(lv, ListNode):
                dynamic_list_nodes.append(lv)
            if isinstance(lv, TreeNode) and lk in ("root", "node", "curr"):
                active_tree_node = lv
            serialized_locals[lk] = safe_serialize_value(lv)

        # Build pointer map for linked list
        linked_graph: Optional[Dict[str, Any]] = None
        if problem["visualizer"] == "linked_list":
            nodes_json = serialize_linked_nodes(dynamic_list_nodes)
            node_id_by_obj: Dict[int, str] = {}
            # Re-match by object id using same traversal order
            seen_ids: Set[int] = set()
            ordered_objs: List[ListNode] = []
            for n in dynamic_list_nodes:
                curr = n
                c_steps = 0
                while curr is not None and isinstance(curr, ListNode) and c_steps < 30:
                    oid = id(curr)
                    if oid not in seen_ids:
                        seen_ids.add(oid)
                        node_id_by_obj[oid] = f"n{len(ordered_objs)}"
                        ordered_objs.append(curr)
                    else:
                        break
                    curr = curr.next
                    c_steps += 1
            pointers: Dict[str, Optional[str]] = {}
            for lk, lv in frame.f_locals.items():
                if lk in ("head", "prev", "curr", "nxt", "next_node", "slow", "fast", "p", "q"):
                    if lv is None:
                        pointers[lk] = None
                    elif isinstance(lv, ListNode):
                        pointers[lk] = node_id_by_obj.get(id(lv))
            linked_graph = {"nodes": nodes_json, "pointers": pointers}

        tree_snapshot: Optional[Dict[str, Any]] = None
        if problem["visualizer"] == "binary_tree" and meta["tree_root"] is not None:
            tree_snapshot = serialize_binary_tree(meta["tree_root"], active_tree_node)

        steps.append({
            "step": len(steps),
            "line": line_no,
            "event": event,
            "func": func,
            "locals": serialized_locals,
            "call_stack": list(call_stack_names),
            "linked_list": linked_graph,
            "binary_tree": tree_snapshot,
            "recursion_tree": copy.deepcopy(recursion_nodes) if problem["visualizer"] == "recursion_tree" else None,
            "stdout": stdout_buf.getvalue(),
            "explanation": build_step_explanation(event, line_no, src_line, frame.f_locals, arg if event == "return" else None),
        })
        return tracer

    try:
        with redirect_stdout(stdout_buf):
            sys.settrace(tracer)
            raw_ret = env[func_name](**kwargs)
            sys.settrace(None)
        if problem["visualizer"] == "linked_list":
            return_value = linked_list_to_list(raw_ret)
        else:
            return_value = safe_serialize_value(raw_ret)
    except StepLimitExceeded as exc:
        sys.settrace(None)
        infinite_loop = True
        runtime_error = str(exc)
        error_line = steps[-1]["line"] if steps else None
    except Exception as exc:
        sys.settrace(None)
        if not runtime_error:
            runtime_error = f"{type(exc).__name__}: {exc}"
        if not error_line and steps:
            error_line = steps[-1]["line"]
    finally:
        sys.settrace(None)

    return {
        "ok": runtime_error is None,
        "problem_id": problem_id,
        "visualizer": problem["visualizer"],
        "input": raw_input,
        "return_value": return_value,
        "steps": steps,
        "total_steps": len(steps),
        "infinite_loop": infinite_loop,
        "error": runtime_error,
        "error_line": error_line,
        "stdout": stdout_buf.getvalue(),
        "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
    }


if __name__ == "__main__":
    payload = json.loads(sys.stdin.read() or "{}")
    res = trace_execution(
        code=payload.get("code", ""),
        problem_id=payload.get("problem_id", "binary_search"),
        custom_input=payload.get("custom_input"),
    )
    print(json.dumps(res, ensure_ascii=False))
