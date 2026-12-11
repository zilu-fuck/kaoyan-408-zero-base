"""Validate the 17 Markdown sources and independently solve all 224 questions.

Run with Python 3.7+: python scripts/verify_408_pack.py
The numerical models use the standard library. Formula checks use Node.js and
KaTeX (the local installation or KATEX_MODULE). The platform C11 compiler checks each block
separately and runs both published exam algorithms against independent oracles.
"""

import json
import locale
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from collections import Counter, namedtuple
from fractions import Fraction
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
LECTURE_DIR = "07-408-讲义与资料"
PRACTICE_DIR = "08-408-分级习题与逐行详解"
EXAM_DIR = "09-408-成套试卷与保姆级解析"
DIAGNOSTIC = "01-408入学摸底诊断卷（高一零基础自测卷+诊断+详解）.md"
MOCKS = (
    ("02-408全真风格模拟卷（一）（150分完整卷）.md", "02-408全真风格模拟卷（一）-逐题保姆级解析与采分点.md"),
    ("03-408全真风格模拟卷（二）（150分完整卷）.md", "03-408全真风格模拟卷（二）-逐题保姆级解析与采分点.md"),
)
FOUNDATION, DS, CO, OS, NET = "前置基础", "数据结构", "计算机组成原理", "操作系统", "计算机网络"
DIAG_SUBJECTS = [FOUNDATION] * 8 + [DS] * 4 + [CO] * 3 + [OS] * 3 + [NET] * 2
MOCK_SUBJECTS = [DS] * 11 + [CO] * 11 + [OS] * 10 + [NET] * 8 + [DS, DS, CO, CO, OS, OS, NET]
MOCK_MARKS = [2] * 40 + [13, 10, 13, 10, 8, 7, 9]
MOCK_HEADS = ["一、单项选择题（第1～40题，每题2分，共80分）", "二、综合应用题（第41～47题，共70分）"]
LECTURES = (
    ("00-408前置急救包（C语言指针结构体与二进制补码）.md", "PRE", "前置", 9),
    ("01-数据结构-傻瓜式核心讲义（线性表树图查找排序）.md", "DS", "数据结构", 16),
    ("02-计算机组成原理-傻瓜式核心讲义（数据表示Cache指令流水线）.md", "CO", "计组", 14),
    ("03-操作系统-傻瓜式核心讲义（进程PV同步内存分页文件IO）.md", "OS", "操作系统", 15),
    ("04-计算机网络-傻瓜式核心讲义（五层体系子网划分TCP路由）.md", "NET", "计网", 11),
    ("05-408跨学科串联图谱（计组OS计网打通版）.md", "X", "跨科综合", 4),
    ("06-408终极必背公式与高频算法模板手册.md", "REF", None, 9),
)
PRACTICE = (
    ("01-第0关-C语言与二进制热身题（20题+逐行详解）.md", "前置", 20, 15),
    ("02-第1关-数据结构保姆级母题（25题+逐行详解）.md", "数据结构", 25, 20),
    ("03-第2关-计算机组成原理保姆级母题（25题+逐行详解）.md", "计组", 25, 20),
    ("04-第3关-操作系统保姆级母题（20题+逐行详解）.md", "操作系统", 20, 15),
    ("05-第4关-计算机网络保姆级母题（20题+逐行详解）.md", "计网", 20, 15),
)
LECTURE_TAGS = ("【一句话人话版】", "【考试怎么考 & 分值权重】",
                "【核心公式/操作步骤（保姆流水线）】", "【傻瓜例题 + 避坑红线】")
SOLUTION_TAGS = ("【考点与难度】", "【人话翻译题目】", "【思路触发器】",
                 "【一步不跳的完整演算】", "【傻瓜避坑提醒】")
SCORE_TAG, ANSWER_TAG = "【采分点】", "【答案】"
FORBIDDEN = re.compile(
    r"显然|易得|同理可得|不难看出|读者自证|过程略|计算略|留作练习|"
    r"\b(?:TODO|TBD|FIXME|PLACEHOLDER)\b|待补充|待完善|未完待续|占位符|"
    r"[\ufffd\ufeff]|锟斤拷|烫烫烫|屯屯屯|ï»¿|浣犲ソ|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]",
    re.IGNORECASE,
)
CodeBlock = namedtuple("CodeBlock", "path line language source")
Formula = namedtuple("Formula", "path line display source")
Document = namedtuple("Document", "path lines visible code math")


class PackError(ValueError):
    """An author-facing location and a failed invariant."""


def check_model(condition, message):
    if not condition:
        raise PackError(message)


def fail(path, line, message):
    raise PackError("{}:{}: {}".format(path, line, message))


def check_tex_style(path, line, formula):
    if re.search(r"\\(?:geq?|leq?)(?![A-Za-z])|[≥≤]", formula):
        fail(path, line, r"教材不等号请用 \leqslant 或 \geqslant")
    if Path(path).parent.name == EXAM_DIR and re.search(r"\\(?:t?frac)(?![A-Za-z])", formula):
        fail(path, line, r"新试卷的分式须使用 \dfrac")
    # KaTeX accepts a lone ordinary parenthesis as a glyph. Check written fences too.
    # Open/closed interval endpoints may mix brackets and parentheses.
    delimiter_tokens = re.findall(
        r"\\(?:left|right)(?![A-Za-z])\s*(?:\\[A-Za-z]+|\\.|.)|"
        r"\\(?:lfloor|rfloor|lceil|rceil|langle|rangle)\b|\\[{}]|\\[A-Za-z]+|\\.|[()\[\]]", formula)
    depth = 0
    for token in delimiter_tokens:
        if re.match(r"\\left(?![A-Za-z])", token) or token in ("(", "[", r"\{", r"\lfloor", r"\lceil", r"\langle"):
            depth += 1
        elif re.match(r"\\right(?![A-Za-z])", token) or token in (")", "]", r"\}", r"\rfloor", r"\rceil", r"\rangle"):
            depth -= 1
        if depth < 0:
            fail(path, line, "公式中先出现了右定界符")
    if depth:
        fail(path, line, "公式中的左右定界符未配对")
    for fraction in re.finditer(r"\\(?:dfrac|frac)(?![A-Za-z])", formula):
        index = fraction.end()
        for _ in range(2):
            while index < len(formula) and formula[index].isspace():
                index += 1
            if index == len(formula) or formula[index] != "{":
                fail(path, line, "分子和分母各须用一对花括号括起")
            depth = 1
            index += 1
            while depth and index < len(formula):
                char = formula[index]
                if char == "\\":
                    index += 2
                    continue
                depth += int(char == "{") - int(char == "}")
                index += 1
            if depth:
                fail(path, line, "分式花括号未闭合")


def scan_math(path, lines):
    """Skip inline code and escaped currency, then pair each dollar with its own kind."""
    formulas = []
    open_width = 0
    start = 0
    parts = []
    for n, line in enumerate(lines, 1):
        visible = re.sub(r"(`+)(?!`).*?(?<!`)\1(?!`)", lambda m: " " * len(m[0]), line)
        cursor = 0
        for found in re.finditer(r"\$+", visible):
            pos, end = found.span()
            before = visible[:pos]
            if (len(before) - len(before.rstrip("\\"))) % 2:
                continue
            width = end - pos
            if width not in (1, 2):
                fail(path, n, "公式定界符只接受 $ 和 $$")
            if not open_width:
                if width == 1 and (end == len(line) or line[end].isspace()):
                    fail(path, n, "孤立美元符号或行内公式开头有空格")
                open_width, start, parts = width, n, []
            else:
                if width != open_width:
                    fail(path, n, "与第 {} 行的公式定界符不匹配".format(start))
                if width == 1 and (pos == 0 or line[pos - 1].isspace()):
                    fail(path, n, "行内公式结束符前有空格")
                parts.append(line[cursor:pos])
                expression = "".join(parts).strip()
                if not expression:
                    fail(path, start, "空公式")
                check_tex_style(path, start, expression)
                formulas.append(Formula(str(path), start, width == 2, expression))
                open_width = 0
            cursor = end
        if open_width == 1:
            fail(path, start, "行内公式缺少行末前的 $")
        if open_width == 2:
            parts.append(line[cursor:] + "\n")
    if open_width:
        fail(path, start, "块公式缺少结尾 $$")
    return formulas


def scan_document(path, text=None):
    """Read normally or accept in-memory Markdown for regression tests."""
    path = Path(path)
    if text is None:
        raw = path.read_bytes()
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError as error:
            fail(path, raw[:error.start].count(b"\n") + 1, "UTF-8 解码失败")
    lines = text.splitlines()
    visible = []
    blocks = []
    language = None
    start = 0
    for n, line in enumerate(lines, 1):
        forbidden = FORBIDDEN.search(line)
        if forbidden:
            fail(path, n, "禁词、占位内容或乱码 {!r}".format(forbidden.group()))
        stripped = line.lstrip()
        if stripped.startswith(("```", "~~~")):
            marker = line.strip()
            if len(line) - len(stripped) > 3:
                fail(path, n, "代码围栏最多缩进三格")
            if language:
                if marker != "```":
                    fail(path, n, "第 {} 行的 {} 围栏尚未正确关闭".format(start, language))
                body = "\n".join(lines[start:n - 1])
                if not body.strip():
                    fail(path, start, "空代码块")
                blocks.append(CodeBlock(str(path), start, language, body))
                language = None
            else:
                if marker not in ("```c", "```text"):
                    fail(path, n, "需要 ```c 或 ```text 开始代码块")
                language, start = marker[3:], n
            visible.append("")
        else:
            visible.append("" if language else line)
    if language:
        fail(path, start, "{} 代码块未闭合".format(language))
    titles = [i for i, line in enumerate(visible) if line.startswith("# ")]
    if titles != [0] or not visible[0][2:].strip():
        fail(path, 1, "首行须为唯一的一级文档标题")
    return Document(path, lines, visible, blocks, scan_math(path, visible))


def headings(doc, begin, end, level):
    prefix = "#" * level + " "
    return [(i, doc.visible[i][len(prefix):].strip())
            for i in range(begin, end) if doc.visible[i].startswith(prefix)]


def sections(heads, stop):
    for i, (start, title) in enumerate(heads):
        yield start, title, heads[i + 1][0] if i + 1 < len(heads) else stop


def tag_parts(doc, begin, end, tags, standalone, context):
    positions = []
    for tag in tags:
        occurrences = [(i, doc.visible[i].count(tag)) for i in range(begin, end)
                       if tag in doc.visible[i]]
        if sum(count for _, count in occurrences) != 1:
            fail(doc.path, begin, "{} 的 {} 必须且只能出现一次".format(context, tag))
        i = occurrences[0][0]
        if not doc.visible[i].startswith(tag) or (standalone and doc.visible[i] != tag):
            fail(doc.path, i + 1, "{} 标签位置或拼写错误".format(tag))
        positions.append(i)
    if positions != sorted(positions):
        fail(doc.path, begin, "{} 的标签次序错误".format(context))
    bodies = {}
    for j, (tag, i) in enumerate(zip(tags, positions)):
        limit = positions[j + 1] if j + 1 < len(tags) else end
        content = [doc.lines[i][len(tag):], *doc.lines[i + 1:limit]]
        bodies[tag] = "\n".join(content).strip()
        if not bodies[tag]:
            fail(doc.path, i + 1, "{} 的 {} 没有正文".format(context, tag))
    return bodies


def heading_anchor(title):
    # Native Markdown heading fragments for the letters, digits and punctuation in this pack.
    return "".join(c.lower() if c.isalnum() or c in "-_" else "-" if c == " " else ""
                   for c in title.strip())


def check_lecture(doc, prefix, subject, required_count):
    heads = headings(doc, 0, len(doc.lines), 2)
    if len(heads) != required_count:
        fail(doc.path, 1, "应有 {} 节，实有 {} 节".format(required_count, len(heads)))
    identifiers = []
    seen_subjects = set()
    for n, (start, title, end) in enumerate(sections(heads, len(doc.lines)), 1):
        expected = "{}{:02d}".format(prefix, n)
        if not re.fullmatch(re.escape(expected) + r"\s+\S.*", title):
            fail(doc.path, start + 1, "章节标题须以 {} 和主题开头".format(expected))
        parts = tag_parts(doc, start + 1, end, LECTURE_TAGS, True, expected)
        match = re.match(r"【408·([^】]+)】\s*(\S)", parts[LECTURE_TAGS[1]])
        allowed = {subject} if subject else {"数据结构", "计组", "操作系统", "计网"}
        if not match or match[1] not in allowed:
            fail(doc.path, start + 1, "{} 的考试标签须以正确的 408 归属和说明开头".format(expected))
        seen_subjects.add(match[1])
        identifiers.append((expected, heading_anchor(title)))
    if not subject and seen_subjects != {"数据结构", "计组", "操作系统", "计网"}:
        fail(doc.path, 1, "速查手册须覆盖四科归属")
    return identifiers


def option_identity(option):
    # Canonicalize simple numerical distractors in the same physical dimension.
    # Keep leading zeros on binary words: their given width is part of the answer.
    compact = re.sub(r"\s+", "", unicodedata.normalize("NFKC", option)).strip("$`").replace("**", "").replace("−", "-")
    compact = re.sub(r"\\(?:dfrac|frac)\{(-?\d+)\}\{(\d+)\}", r"\1/\2", compact)
    scalar = re.fullmatch(r"(-?(?:0|[1-9]\d*)(?:\.\d+|/[1-9]\d*)?)([%a-zA-Zµμ\u4e00-\u9fff/]*)", compact)
    if not scalar:
        return compact
    value, unit = Fraction(scalar[1]), scalar[2]
    units = {
        "%": (Fraction(1, 100), ""), "s": (1, "s"), "ms": (Fraction(1, 10**3), "s"),
        "ns": (Fraction(1, 10**9), "s"), "ps": (Fraction(1, 10**12), "s"),
        "μs": (Fraction(1, 10**6), "s"), "微秒": (Fraction(1, 10**6), "s"),
        "B": (8, "bit"), "bit": (1, "bit"), "KiB": (8192, "bit"),
        "MB/s": (8 * 10**6, "bit/s"), "Mb/s": (10**6, "bit/s"), "kb/s": (1000, "bit/s"),
    }
    factor, dimension = units.get(unit, (1, unit))
    return value * factor, dimension


def compact_prompt(text):
    """Ignore Markdown decoration and layout, keeping the mathematical and C operators."""
    text = unicodedata.normalize("NFKC", text)
    return re.sub(r"\s+", "", text.replace("`", "").replace("**", "").replace("−", "-"))


def require_inputs(prompts, cases, subject):
    """Tie each independent exercise model to its givens, without freezing whole paragraphs."""
    if len(prompts) != len(cases):
        raise PackError("{}: problem/fixture counts differ".format(subject))
    for number, (prompt, facts) in enumerate(zip(prompts, cases), 1):
        compact = compact_prompt(prompt)
        for fact in facts:
            needle = compact_prompt(fact)
            pattern = re.escape(needle)
            # Guard numeric ends: '20' cannot match the middle of '1200'.
            if needle and needle[0].isdigit():
                pattern = r"(?<![0-9.])" + pattern
            if needle and needle[-1].isdigit():
                pattern += r"(?![0-9]|\.[0-9])"
            if not re.search(pattern, compact):
                raise PackError("{} Q{}: independent model expects {!r}".format(subject, number, fact))


def prompt_values(prompts, number, pattern, convert=int):
    """Extract a quantity or tuple from the question, before any choices or solutions."""
    match = re.search(pattern, compact_prompt(prompts[number - 1]))
    if not match:
        raise PackError("Q{}: cannot read input fields for {}".format(number, pattern))
    return tuple(convert(value) for value in match.groups())


def question_body(doc, start, stop):
    body = []
    for i in range(start + 1, stop):
        visible = doc.visible[i]
        if visible.startswith(("A. ", "【提示卡】", "提示：")):
            break
        line = re.sub(r"^★+\s*(?:【408·[^】]+】)?\s*", "", doc.lines[i])
        body.append(line)
    return "\n".join(body).strip()


def lecture_refs(doc, begin, content, targets, required=False):
    """Validate every ID as a pair (file, fragment), including additional cross-references."""
    references = set()
    for match in re.finditer(r"\[([A-Z]+\d{2})\]", content):
        key = match[1]
        destination = re.match(r"\(([^)\n]+)\)", content[match.end():])
        if not destination:
            fail(doc.path, begin, "{} 缺少链接目标".format(key))
        relative, sep, anchor = destination[1].partition("#")
        if not sep or targets.get(key) != ((doc.path.parent / relative).resolve(), anchor):
            fail(doc.path, begin, "{} 未链接到该 ID 的讲义文件和完整标题锚点".format(key))
        references.add(key)
    for label, url in re.findall(r"\[([^\]\n]*)\]\(([^)\n]*)\)", content):
        if LECTURE_DIR in url and label not in references:
            fail(doc.path, begin, "回查链接的可见文字须为对应的真实小节 ID：{}".format(label))
    if required and not references:
        fail(doc.path, begin, "解析必须给出能回查的讲义小节链接")
    return references


def read_options(doc, start, stop, single):
    options = {}
    for i in range(start + 1, stop):
        line = doc.visible[i]
        if not re.match(r"^\s*[A-Z][.．](?!\d)", line):
            continue
        match = re.fullmatch(r"([A-D])\. (\S.*)", line)
        if not match or match[1] in options:
            fail(doc.path, i + 1, "选项须独占一行，使用唯一的 A. 至 D. 加空格")
        options[match[1]] = match[2].strip()
    if list(options) != (list("ABCD") if single else []):
        fail(doc.path, start + 1, "单选四个选项须按 A–D 排列，综合题不设选项")
    if len({option_identity(v) for v in options.values()}) != len(options):
        fail(doc.path, start + 1, "有重复或等值选项")
    return options


def rubric_total(doc, line, rubric, maximum, practice):
    """The accepted practice books use natural-language multipliers such as 两个序列各 1 分."""
    if not practice:
        entries = re.findall(r"（([1-9]\d*)分）", rubric)
        if not entries or len(entries) != len(re.findall(r"\d+\s*分", rubric)):
            fail(doc.path, line, "每个采分项须给出一项独立的括号分值")
        total = sum(map(int, entries))
    else:
        summary = r"(?:本题自评|共)\s*(\d+)\s*分"
        if any(int(n) != maximum for n in re.findall(summary, rubric)):
            fail(doc.path, line, "采分点中重申的总分有误")
        detail = re.sub(summary, "", rubric)
        total, previous = 0, 0
        for amount in re.finditer(r"([1-9]\d*)\s*分", detail):
            phrase = re.split("[；，。]", detail[previous:amount.start()])[-1].strip()
            factor = 1
            if phrase.endswith("各"):
                noun = phrase[:-1]
                quantity = re.search(r"([两二三四五六七八九])(?:个|项|步|值|操作数)", noun)
                if quantity:
                    factor = {"两": 2, "二": 2, "三": 3, "四": 4, "五": 5,
                              "六": 6, "七": 7, "八": 8, "九": 9}[quantity[1]]
                else:
                    factor = len(re.split("[、与及和]", noun))
                    if factor < 2:
                        fail(doc.path, line, "无法确定“各”包含几个评分项")
            total += factor * int(amount[1])
            previous = amount.end()
    if total != maximum:
        fail(doc.path, line, "采分项合计 {} 分，题目要求 {} 分".format(total, maximum))


def check_items(question_doc, questions, solution_doc, solutions, choice_count, solver, targets,
                marks, practice=False, quick=None, stems=None, required_refs=None):
    if len(questions) != len(marks) or len(solutions) != len(marks):
        fail(question_doc.path, 1, "应有 {} 组题干与解析，实际 {} 与 {}".format(
            len(marks), len(questions), len(solutions)))
    prompts = [question_body(question_doc, start, end) for start, _, end in questions]
    if any(not p for p in prompts):
        fail(question_doc.path, 1, "题干为空")
    try:
        calculated = solver(prompts)
    except (ValueError, IndexError, ArithmeticError, AssertionError, KeyError, StopIteration) as error:
        fail(question_doc.path, 1, "题干与独立模型不符：{}".format(error))
    if len(calculated) != len(marks):
        fail(question_doc.path, 1, "独立模型未覆盖全部题目")
    for number, (question, solution, expected) in enumerate(zip(questions, solutions, calculated), 1):
        start, title, stop = question
        sol, sol_title, end = solution
        name = "第{}题".format(number)
        if not re.fullmatch(re.escape(name) + r"\s+\S.*", title) or sol_title != name + "解析":
            fail(question_doc.path, start + 1, "{} 的题序、题名或对应解析错误".format(name))
        single = number <= choice_count
        options = read_options(question_doc, start, stop, single)
        tags = SOLUTION_TAGS
        if not practice or not single:
            tags += (SCORE_TAG,)
        parts = tag_parts(solution_doc, sol + 1, end, tags + (ANSWER_TAG,), False, name)
        refs = lecture_refs(solution_doc, sol + 1, parts[SOLUTION_TAGS[0]], targets, required=True)
        if required_refs and not required_refs.get(number, set()) <= refs:
            fail(solution_doc.path, sol + 1, name + " 缺少题目指定的跨科回查链接")
        if not practice and not re.search(r"(?:起步|基础|中档|较难)", parts[SOLUTION_TAGS[0]]):
            fail(solution_doc.path, sol + 1, name + " 缺少难度说明")
        if SCORE_TAG in parts:
            rubric_total(solution_doc, sol + 1, parts[SCORE_TAG], marks[number - 1], practice)
        if single:
            matched = [letter for letter, value in options.items() if value == expected]
            if len(matched) != 1:
                fail(question_doc.path, start + 1, "{} 独立重算 {!r}，匹配 {} 项".format(name, expected, len(matched)))
            expected = matched[0]
            if quick is not None and quick[number] != expected:
                fail(solution_doc.path, sol + 1, "{} 的速查表应为 {}".format(name, expected))
            if not practice:
                pitfalls = parts[SOLUTION_TAGS[-1]]
                labels = list(re.finditer(r"(?<![A-Z])([A-D])\s*项", pitfalls))
                explained = set()
                for j, label in enumerate(labels):
                    stop_at = labels[j + 1].start() if j + 1 < len(labels) else len(pitfalls)
                    reason = re.sub(r"[\W_]+", "", pitfalls[label.end():stop_at])
                    if len(reason) >= 2 and reason not in ("错误", "正确", "不对"):
                        explained.add(label[1])
                if set(options) - {expected} - explained:
                    fail(solution_doc.path, sol + 1, "{} 须解释每一个实际错项".format(name))
        last = next((row for row in reversed(solution_doc.lines[sol + 1:end]) if row.strip()), "")
        if last not in (expected, ANSWER_TAG + " " + expected) or parts[ANSWER_TAG] != expected:
            fail(solution_doc.path, sol + 1, "{} 独立重算 {!r}，公布答案 {!r}".format(name, expected, parts[ANSWER_TAG]))
        if stems is not None:
            stems.append((question_doc.path, start + 1, prompts[number - 1]))
    return len(questions)


def check_practice(doc, count, choice_count, solver, targets, stems=None):
    heads = headings(doc, 0, len(doc.lines), 2)
    if [t for _, t in heads] not in (["题目", "逐行详解"], ["题目", "提示卡", "逐行详解"]):
        fail(doc.path, 1, "题目、可选提示卡、逐行详解的标题或顺序错误")
    questions = list(sections(headings(doc, heads[0][0] + 1, heads[1][0], 3), heads[1][0]))
    solutions = list(sections(headings(doc, heads[-1][0] + 1, len(doc.lines), 3), len(doc.lines)))
    maximum = 5 if doc.path.name == PRACTICE[0][0] else 10
    return check_items(doc, questions, doc, solutions, choice_count, solver, targets, [maximum] * count,
                       practice=True, stems=stems)


def exam_header(doc, first_section, minutes, maximum):
    opening = "".join(doc.visible[:first_section])
    if not re.search(r"(?<!\d){}\s*分钟".format(minutes), opening) or not re.search(
            r"(?<!\d){}\s*分".format(maximum), opening):
        fail(doc.path, 1, "卷首须写明 {} 分钟和 {} 分".format(minutes, maximum))
    heads = headings(doc, 0, first_section, 3)
    if [title for _, title in heads] != ["卷面约定"]:
        fail(doc.path, 1, "卷首缺少独立的三级卷面约定标题")
    rows = [s for s in doc.visible[heads[0][0] + 1:first_section] if s.startswith("|")]
    if len(rows) < 4 or not re.fullmatch(r"\|(?:\s*:?-+:?\s*\|){2,}", rows[1]):
        fail(doc.path, heads[0][0] + 1, "卷面约定需要有表头、分隔行和至少两行符号说明")


def exam_sections(doc, expected):
    heads = headings(doc, 0, len(doc.lines), 2)
    if [title for _, title in heads] != expected:
        fail(doc.path, 1, "二级标题应依次为 {}".format(" / ".join(expected)))
    return [(start + 1, end) for start, _, end in sections(heads, len(doc.lines))]


def exam_marks(doc, questions, subjects, marks):
    if len(questions) != len(subjects):
        fail(doc.path, 1, "卷面题数错误")
    totals = Counter()
    for n, ((start, title, end), subject, mark) in enumerate(zip(questions, subjects, marks), 1):
        match = re.fullmatch(r"第(\d+)题\s+\S.*（([^，]+)，(\d+)分）", title)
        if not match or (int(match[1]), match[2], int(match[3])) != (n, subject, mark):
            fail(doc.path, start + 1, "第{}题应为{}，{}分".format(n, subject, mark))
        if mark > 5:
            subparts = re.findall(r"（([1-9]\d*)分）", "\n".join(doc.visible[start + 1:end]))
            if subparts and sum(map(int, subparts)) != mark:
                fail(doc.path, start + 1, "卷面各小问给分合计与题头分数不符")
        totals[match[2]] += int(match[3])
    return totals


def quick_keys(doc, start, end):
    rows = [[cell.strip() for cell in row.strip("|").split("|")]
            for row in doc.visible[start:end] if row.startswith("|")]
    if not rows:
        fail(doc.path, start, "缺少速查表")
    columns = len(rows[0])
    if columns < 2 or columns % 2 or rows[0] != ["题号", "答案"] * (columns // 2):
        fail(doc.path, start, "速查表应成对列出题号与答案")
    if len(rows) < 3 or len(rows[1]) != columns or not all(re.fullmatch(r":?-+:?", cell) for cell in rows[1]):
        fail(doc.path, start, "速查表分隔行或数据行缺失")
    keys = {}
    for cells in rows[2:]:
        if len(cells) != columns:
            fail(doc.path, start, "速查表存在缺格")
        for number, letter in zip(cells[::2], cells[1::2]):
            if not re.fullmatch(r"[1-9]\d*", number) or letter not in list("ABCD") or int(number) in keys:
                fail(doc.path, start, "速查表题号重复或答案并非单一选项")
            keys[int(number)] = letter
    if list(keys) != list(range(1, 41)):
        fail(doc.path, start, "速查表须按次序列出第1～40题")
    return keys


def check_diagnostic(doc, targets, stems):
    qrange, drange, srange = exam_sections(doc, ["题目", "得分诊断", "逐题解析"])
    exam_header(doc, qrange[0] - 1, 45, 100)
    questions = list(sections(headings(doc, *qrange, 3), qrange[1]))
    answers = list(sections(headings(doc, *srange, 3), srange[1]))
    marks = [5] * 20
    totals = exam_marks(doc, questions, DIAG_SUBJECTS, marks)
    if totals != {FOUNDATION: 40, DS: 20, CO: 15, OS: 15, NET: 10}:
        fail(doc.path, 1, "摸底卷分科小计与100分结构不符")
    rows = [row for row in doc.visible[drange[0]:drange[1]] if row.startswith("|")]
    bands = []
    for row in rows:
        cells = [cell.strip(" *") for cell in row.strip("|").split("|")]
        match = re.fullmatch(r"(\d+)\s*[–—~～-]\s*(\d+)\s*分?", cells[0])
        if match:
            if len(cells) < 2 or any(not cell for cell in cells):
                fail(doc.path, drange[0], "诊断档位须有相应的学习建议")
            bands.append((int(match[1]), int(match[2])))
    if bands != [(0, 39), (40, 64), (65, 84), (85, 100)]:
        fail(doc.path, drange[0], "得分诊断表的四段分数不完整")
    diagnosis = "".join(doc.visible[drange[0]:drange[1]]).replace(" ", "")
    if not all(t in diagnosis for t in (FOUNDATION, DS, CO, OS, NET, "PRE01", "PRE09")) or not re.search(
            r"(?:低于|不足|少于|<)25分", diagnosis):
        fail(doc.path, drange[0], "须有分科学习建议和前置基础低于25分的补习规则")
    return check_items(doc, questions, doc, answers, 20, diagnostic_answers, targets, marks, stems=stems)


def check_mock(paper, review, solver, targets, stems, version):
    first, second = exam_sections(paper, MOCK_HEADS)
    exam_header(paper, first[0] - 1, 180, 150)
    singles = list(sections(headings(paper, *first, 3), first[1]))
    written = list(sections(headings(paper, *second, 3), second[1]))
    if (len(singles), len(written)) != (40, 7):
        fail(paper.path, 1, "每套卷须有40道单选与7道综合题")
    questions = singles + written
    totals = exam_marks(paper, questions, MOCK_SUBJECTS, MOCK_MARKS)
    if totals != {DS: 45, CO: 45, OS: 35, NET: 25}:
        fail(paper.path, 1, "试题按科目累加与150分结构不符")
    scores = [row for row in paper.visible[:first[0]] if row.startswith("| 分科计分 |")]
    if len(scores) != 1:
        fail(paper.path, 1, "卷首须有一行分科计分")
    declared = re.findall(r"(数据结构|计算机组成原理|操作系统|计算机网络)\s*(\d+)\s*分", scores[0])
    if len(declared) != 4 or {subject: int(score) for subject, score in declared} != totals:
        fail(paper.path, 1, "卷首公布的四科分值与逐题累计不一致")
    for n, line in enumerate(paper.visible, 1):
        if re.search(r"【(?:答案|考点与难度|采分点|提示卡)】|(?:参考答案|正确选项|正确答案|答案)\s*[：:为是]|^### 第\d+题解析", line):
            fail(paper.path, n, "独立题册中出现答案或解析")
    krange, srange = exam_sections(review, ["快速对答案", "逐题解析"])
    quick = quick_keys(review, *krange)
    solutions = list(sections(headings(review, *srange, 3), srange[1]))
    refs = {44: {"X02", "CO07", "OS11"}} if version == 1 else {47: {"X03"}}
    count = check_items(paper, questions, review, solutions, 40, solver, targets, MOCK_MARKS,
                        quick=quick, stems=stems, required_refs=refs)
    start, _, end = solutions[40]
    implementations = [b for b in review.code if start < b.line - 1 < end and b.language == "c"]
    if len(implementations) != 1:
        fail(review.path, start + 1, "算法题需要一段完整的 C11 参考实现")
    algorithm = implementations[0]
    for offset, row in enumerate(algorithm.source.splitlines(), 1):
        if row.strip() and not re.search(r"(?:/{2}|/\*|\*)[^\n]*[\u3400-\u9fff]", row):
            fail(review.path, algorithm.line + offset, "算法参考实现须逐行给出中文注释")
    return count, totals, algorithm


def unique_prompts(records):
    """Compare the stem alone, without its title, choices, answer, markup or changed numerals."""
    seen = {}
    previous = []
    for path, line, prompt in records:
        raw = re.sub(r"(?m)^ {0,3}(?:\x60{3}(?:c|text)?|~{3})\s*$", "", prompt)
        compact = compact_prompt(raw).lower()
        key = "".join(c for c in compact if c.isalnum() or c in "+-*/%<=>!&|^")
        # Fullwidth forms/formatting and merely changing input data must not hide a copied stem.
        template = re.sub(r"0x[0-9a-f]+|\d+(?:\.\d+)?", "#", key)
        if template in seen:
            fail(path, line, "题干与 {}:{} 重复".format(*seen[template]))
        seen[template] = path.name, line
        if len(template) < 30:
            continue
        windows = {template[i:i + 6] for i in range(len(template) - 5)}
        for other, other_path, other_line in previous:
            # Require strong overlap in *both* questions so a shared case introduction is legitimate.
            longer = max(len(other), len(windows))
            if min(len(other), len(windows)) >= 0.83 * longer and len(other & windows) >= 0.83 * longer:
                fail(path, line, "题干与 {}:{} 大段重复".format(other_path, other_line))
        previous.append((windows, path.name, line))
    return len(seen)


def check_katex(formulas, root):
    node = shutil.which("node")
    if not node:
        raise PackError("KaTeX 验证需要 Node.js 与已安装的 katex 模块")
    local = root / "learning-app" / "node_modules" / "katex"
    module = os.environ.get("KATEX_MODULE") or (str(local) if local.is_dir() else "katex")
    js = """
const fs = require('fs');
let katex;
try { katex = require(process.argv[1]); }
catch (e) { console.error('Cannot load KaTeX: ' + e.message); process.exit(1); }
const items = JSON.parse(fs.readFileSync(0, 'utf8'));
for (const [file, line, displayMode, expression] of items) {
  try { katex.renderToString(expression, {displayMode, throwOnError: true, strict: 'error'}); }
  catch (e) { console.error(file + ':' + line + ': ' + expression + '\\n' + e.message); process.exit(1); }
}
"""
    result = subprocess.run([node, "-e", js, module], cwd=str(root),
                            input=json.dumps(formulas, ensure_ascii=False).encode("utf-8"),
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if result.returncode:
        raise PackError("KaTeX: " + result.stderr.decode("utf-8", "replace").strip())


def c_compiler():
    """Use MSVC on Windows and a native C11 compiler elsewhere."""
    env = os.environ.copy()
    if os.name != "nt":
        name = env.get("CC", "cc")
        binary = shutil.which(name)
        if not binary:
            raise PackError("未找到 C11 编译器 {}，请安装 GCC/Clang 或通过 CC 指定编译器".format(name))
        return "native", binary, env
    cl = shutil.which("cl")
    if cl and env.get("INCLUDE") and env.get("LIB"):
        return "MSVC", cl, env
    program_files = Path(env.get("ProgramFiles(x86)", r"C:\Program Files (x86)"))
    vswhere = shutil.which("vswhere") or str(program_files / "Microsoft Visual Studio/Installer/vswhere.exe")
    if Path(vswhere).is_file():
        query = subprocess.run([vswhere, "-latest", "-products", "*", "-requires",
                                "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
                                "-property", "installationPath", "-utf8"], stdout=subprocess.PIPE)
        install = query.stdout.decode("utf-8-sig").strip()
        setup = Path(install) / "VC/Auxiliary/Build/vcvars64.bat"
        if not query.returncode and install and setup.is_file():
            cmd = env.get("COMSPEC", "cmd.exe")
            command = '"{}" /u /d /c call "{}" >nul && set INCLUDE && set LIB && set PATH'.format(cmd, setup)
            shell = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            if shell.returncode:
                raise PackError("无法从 {} 载入 MSVC 的 C11 环境".format(setup))
            for row in shell.stdout.decode("utf-16-le").splitlines():
                key, sep, value = row.partition("=")
                if sep and key.upper() in ("PATH", "INCLUDE", "LIB", "LIBPATH"):
                    env[key.upper()] = value
            binary = shutil.which("cl", path=env.get("PATH"))
            if binary:
                return "MSVC", binary, env
    raise PackError("验收要求 MSVC C11。请在已安装 C++ 桌面工具的 Visual Studio 开发者环境中运行")


def compile_block(block, directory, compiler, harness=None):
    backend, binary, env = compiler
    candidate = Path(directory) / "markdown.c"
    source = '#line {} "markdown"\n{}\n'.format(block.line + 1, block.source)
    if harness:
        source += '#line 1 "exercise_driver"\n' + harness
    candidate.write_bytes(source.encode("utf-8"))
    if backend == "MSVC":
        flags = ["/Fe:exercise.exe"] if harness else ["/Zs"]
        command = [binary, "/nologo", "/std:c11", "/TC", "/utf-8", "/we4013", *flags, candidate.name]
    else:
        flags = ["-o", "exercise.exe"] if harness else ["-fsyntax-only"]
        command = [binary, "-std=c11", "-Werror=implicit-function-declaration", *flags, candidate.name]
    proc = subprocess.run(command,
                          cwd=directory, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if proc.returncode:
        try:
            diagnostic = proc.stdout.decode("utf-8")
        except UnicodeDecodeError:
            diagnostic = proc.stdout.decode(locale.getpreferredencoding(False), "replace")
        fail(block.path, block.line, compiler_label(compiler) + ": " + diagnostic.strip())


def compiler_label(compiler):
    return "MSVC C11" if compiler[0] == "MSVC" else Path(compiler[1]).name + " C11"


def check_c(blocks, compiler=None):
    compiler = compiler or c_compiler()
    with tempfile.TemporaryDirectory(prefix="verify408_") as directory:
        for block in blocks:
            compile_block(block, directory, compiler)
    return compiler_label(compiler)


SPAN_DRIVER = r"""
#include <stdio.h>
int main(void) {
    unsigned int data[16];
    size_t length;
    unsigned long long threshold;
    while (scanf("%zu%llu", &length, &threshold) == 2) {
        if (length > 16) return 1;
        for (size_t i = 0; i < length; ++i)
            if (scanf("%u", &data[i]) != 1) return 1;
        printf("%zu\n", shortest_span(length ? data : NULL, length, threshold));
    }
    return 0;
}
"""

TREE_DRIVER = r"""
#include <stdio.h>
static Node *read_shape(const char **token, Node *pool, size_t *used) {
    if (*(*token)++ == '0') return NULL;
    Node *here = &pool[(*used)++];
    here->value = (int)(*used % 3);
    here->left = read_shape(token, pool, used);
    here->right = read_shape(token, pool, used);
    return here;
}
int main(void) {
    char shape[64];
    while (scanf("%63s", shape) == 1) {
        Node pool[32];
        size_t used = 0;
        const char *token = shape;
        Node *root = read_shape(&token, pool, &used);
        printf("%zu\n", count_equal_branches(root));
    }
    return 0;
}
"""


def span_cases(examples=()):
    from itertools import product
    for length in range(6):
        for items in product((0, 1, 3), repeat=length):
            for target in (1, 2, 4, 8, 16):
                yield items, target
    limit = 2**32 - 1
    yield (limit, 1, 0, limit), limit + 1
    yield (0, limit, limit), 2 * limit
    yield (1,), 2**64 - 1
    yield from examples


def span_oracle(examples=()):
    for items, target in span_cases(examples):
        spans = (j - i for i in range(len(items)) for j in range(i + 1, len(items) + 1)
                 if sum(items[i:j]) >= target)
        yield " ".join(map(str, (len(items), target) + items)), min(spans, default=0)


def tree_oracle():
    # Generate every ordered tree of each size. The construction gives the child sizes
    # directly, so the oracle never needs the postorder size routine in the printed C.
    by_size = [[("0", 0)]]
    for size in range(1, 8):
        shapes = []
        for left_size in range(size):
            right_size = size - 1 - left_size
            for left, left_count in by_size[left_size]:
                for right, right_count in by_size[right_size]:
                    counts_here = left_size > 0 and left_size == right_size
                    shapes.append(("1" + left + right, left_count + right_count + counts_here))
        by_size.append(shapes)
    for shapes in by_size:
        yield from shapes


def q41_prompt(paper):
    for start, title, end in sections(headings(paper, 0, len(paper.lines), 3), len(paper.lines)):
        if title.startswith("第41题 "):
            return compact_prompt(question_body(paper, start, end))
    fail(paper.path, 1, "缺少算法题样例")


def printed_algorithm_cases(papers):
    """Feed the actual examples to the compiled C as well as the generated boundary cases."""
    window_prompt, tree_prompt = (q41_prompt(paper) for paper in papers)
    spans = []
    for data, threshold in re.findall(r"样例[甲乙丙]\(([\d,]*)\),target=(\d+)", window_prompt):
        values = tuple(map(int, data.split(","))) if data else ()
        spans.append((values, int(threshold)))
    if len(spans) != 3:
        fail(papers[0].path, 1, "无法读取第41题的三组公开样例")
    children = {a: (b, c) for a, b, c in re.findall(r"(\d+):\((\d+),(\d+)\)", tree_prompt)}
    child_nodes = {child for pair in children.values() for child in pair}
    roots = children.keys() - child_nodes
    if len(roots) != 1:
        fail(papers[1].path, 1, "第41题二叉树样例需要唯一的根")
    root, = roots

    def nodes_below(node):
        pending = [node]
        seen = set()
        while pending:
            current = pending.pop()
            if current in seen:
                fail(papers[1].path, 1, "树样例含环或被多次引用的结点")
            seen.add(current)
            pending.extend(children.get(current, ()))
        return seen

    if nodes_below(root) != children.keys() | child_nodes:
        fail(papers[1].path, 1, "树样例存在不可达结点")
    count = sum(len(nodes_below(a)) == len(nodes_below(b)) for a, b in children.values())

    def shape(node):
        if node not in children:
            return "100"
        left, right = children[node]
        return "1" + shape(left) + shape(right)

    return spans, (shape(root), count)


def run_exam_algorithms(algorithms, compiler, papers=None):
    from itertools import chain
    spans, trees = [], tree_oracle()
    if papers is not None:
        spans, printed_tree = printed_algorithm_cases(papers)
        trees = chain(trees, [printed_tree])
    checked = []
    for block, harness, cases in zip(algorithms, (SPAN_DRIVER, TREE_DRIVER), (span_oracle(spans), trees)):
        # Deduplicate any printed sample already covered by the exhaustive small cases.
        arguments, expected = zip(*dict(cases).items())
        with tempfile.TemporaryDirectory(prefix="verify408_algorithm_") as directory:
            compile_block(block, directory, compiler, harness)
            try:
                run = subprocess.run([str(Path(directory) / "exercise.exe")], cwd=directory, env=compiler[2],
                                     input=("\n".join(arguments) + "\n").encode("ascii"), stdout=subprocess.PIPE,
                                     stderr=subprocess.PIPE, timeout=20)
            except subprocess.TimeoutExpired:
                fail(block.path, block.line, "运行参考算法超时")
        actual = run.stdout.splitlines()
        if run.returncode or len(actual) != len(expected):
            fail(block.path, block.line, "参考算法退出码 {}，输出 {} 行，预期 {} 行".format(
                run.returncode, len(actual), len(expected)))
        for case, output, wanted in zip(arguments, actual, expected):
            if output != str(wanted).encode("ascii"):
                fail(block.path, block.line, "输入 {}，参考 C 输出 {!r}，独立穷举结果 {}".format(case, output, wanted))
        checked.append(len(expected))
    return checked


def check_inventory(directory, filenames):
    if not directory.is_dir():
        fail(directory, 1, "资料目录不存在")
    actual = {p.name for p in directory.glob("*.md")}
    required = set(filenames)
    if actual != required:
        fail(directory, 1, "缺少 {}；未列入清单 {}".format(sorted(required - actual), sorted(actual - required)))


def mock_one_answers(prompts):
    """Recompute the first paper's results from its stems, without its options or solutions."""
    from bisect import bisect_left
    from ipaddress import IPv4Address, IPv4Network

    answers = []

    def answer(result):
        answers.append(str(result))

    def values(number, pattern, convert=int):
        return prompt_values(prompts, number, pattern, convert)

    def tuples(number, width):
        pattern = r"\(" + ",".join([r"(\d+)"] * width) + r"\)"
        return [tuple(map(int, fields))
                for fields in re.findall(pattern, compact_prompt(prompts[number - 1]))]

    def pair(fields):
        return "(" + ",".join(map(str, fields)) + ")"

    def reach(start, edges):
        seen = {start}
        queue = [start]
        for node in queue:
            for a, b in edges:
                if a == node and b not in seen:
                    seen.add(b)
                    queue.append(b)
        return seen

    # 1. 散列表删掉一项以后
    table_size, = values(1, r'表长为(\d+)的散列表')
    state, = values(1, r'各槽依次为(.+?),其中', str)
    seek, insert = values(1, r'先查找(\d+),再插入(\d+)')
    slots = state.split('、')
    check_model(len(slots) == table_size, 'Mock one Q1: slot count does not match table size')

    def probe_hash_table(key):
        visited = []
        reusable = None
        for step in range(table_size):
            position = (key + step) % table_size
            visited.append(position)
            status = slots[position]
            if status == str(key):
                return visited, position, False
            if status == '删' and reusable is None:
                reusable = position
            if status == '空':
                placement = position if reusable is None else reusable
                return visited, placement, True
        return visited, reusable, reusable is not None

    visited, seek_slot, could_insert = probe_hash_table(seek)
    check_model(seek_slot is not None and not could_insert, 'Mock one Q1: search key must exist')
    _, insertion_slot, can_insert = probe_hash_table(insert)
    search_trace = ','.join(map(str, visited))
    placement = f'槽{insertion_slot}' if can_insert else '不插入'
    answer(f'{search_trace}；{placement}')

    # 2. 稀疏矩阵转置后的首项
    entries = tuples(2, 3)
    answer(pair(min((c, r, v) for r, c, v in entries)))

    # 3. 结点离开双向链表
    chain, removed = values(3, r'顺序是([A-Z,]+)。删除([A-Z])后', str)
    array = chain.split(',')
    k = array.index(removed)
    answer(','.join((array[k + 1], array[k - 1])))

    # 4. 栈中被盖住的元素
    raw, first, wanted = values(4, r'将([\d,]+)按此顺序.*?第一个出栈的是(\d+)。若希望(\d+)尽早', str)
    initial = raw.split(',')
    position = initial.index(first) - initial.index(wanted) + 1
    answer('第' + '一二三四'[position - 1] + '个')

    # 5. Floyd 新开放一个中转点
    table_text, = values(5, r'下一轮前,已知(.+?)。接下来', str)
    via, = values(5, r'只新增([A-Z])为允许使用的中转点', str)
    requested = values(5, r'一轮更新后,D\[([A-Z]),([A-Z])\]和D\[([A-Z]),([A-Z])\]', str)
    fields = re.findall(r'D\[([A-Z]),([A-Z])\]=(\d+)', table_text)
    distances = {(start, end): int(distance) for start, end, distance in fields}
    updated = []
    for start, end in (requested[:2], requested[2:]):
        through_new = distances[start, via] + distances[via, end]
        updated.append(min(distances[start, end], through_new))
    answer('，'.join(map(str, updated)))

    # 6. 左线索跨过祖先
    root, right, left_of_right = values(
        6, r'以([A-Z])为根,\1的右孩子是([A-Z]),\2的左孩子是([A-Z])', str
    )
    inorder = [root, left_of_right, right]
    answer(inorder[inorder.index(left_of_right) - 1])

    # 7. 并查集碰见多余的边
    n, = values(7, r'(\d+)个顶点')
    labels = list(range(n))
    for a, b in tuples(7, 2):
        left, right = labels[a], labels[b]
        labels = [left if label == right else label for label in labels]
    answer(len(set(labels)))


    # 8. 修改生成树的一条边
    listed_edges, = values(8, r'有树边(.+?),图中仅有', str)
    weights = {(a, b): int(weight)
               for a, b, weight in re.findall(r'([A-Z])([A-Z])=(\d+)', listed_edges)}
    old_a, old_b, _, new_a, new_b, new_weight = values(
        8, r'非树边([A-Z])([A-Z])=(\d+)。把\1\2降为([A-Z])([A-Z])=(\d+)', str
    )
    check_model({old_a, old_b} == {new_a, new_b}, 'Mock one Q8: changed a different edge')
    weights[new_a, new_b] = int(new_weight)

    # Kruskal: an edge is useful only if its endpoints still belong to different components.
    component = {vertex: vertex for edge in weights for vertex in edge}
    total_weight = 0
    for (start, end), weight in sorted(weights.items(), key=lambda item: item[1]):
        source_group, destination_group = component[start], component[end]
        if source_group == destination_group:
            continue
        component = {vertex: source_group if group == destination_group else group
                     for vertex, group in component.items()}
        total_weight += weight
    check_model(len(set(component.values())) == 1, 'Mock one Q8: disconnected graph')
    answer(total_weight)

    # 9. 没有路的点也在图里
    p = compact_prompt(prompts[8])
    edges = re.findall(r'([A-Z])→([A-Z])', p)
    a, d = values(9, r'分别从([A-Z])与从([A-Z])', str)
    answer(len((reach(a, edges) & reach(d, edges)) - {a, d}))

    # 10. 折半查找的失败区间
    raw, key=values(10, r'数组为([\d,]+)。查找(\d+)', str)
    array = list(map(int, raw.split(',')))
    k = bisect_left(array, int(key))
    answer(f'{array[k-1]} 与 {array[k]}')

    # 11. 两趟稳定排序怎样排字段
    records = tuples(11, 2)
    records.sort(key=lambda record: record[1])
    records.sort(key=lambda record: record[0])
    answer(pair(records[2]))

    # 12. 减少指令却没有提速
    original_count, revised_count, original_cpi, revised_cpi = values(
        12, r'指令条数分别为(\d+)万、(\d+)万,平均CPI分别为(\d+)、(\d+)'
    )
    answer(Fraction(revised_count * revised_cpi, original_count * original_cpi))

    # 13. 减法溢出也可能得到正数
    width, minuend, subtrahend = values(13, r'使用(\d+)位补码,执行(-?\d+)减(-?\d+)')
    exact_result = minuend - subtrahend
    signed_limit = 1 << (width - 1)
    machine_result = (exact_result + signed_limit) % (2 * signed_limit) - signed_limit
    overflow = not -signed_limit <= exact_result < signed_limit
    answer(f'{machine_result}，{int(overflow)}')

    # 14. 小端写入后再覆盖
    original, word, overwritten, replacement, read_from = values(
        14,
        r'在地址(0x[\da-fA-F]+)写入\d+位无符号值(0x[\da-fA-F]+),'
        r'随后只把地址(0x[\da-fA-F]+)上的字节改为(0x[\da-fA-F]+)。再从地址(0x[\da-fA-F]+)读',
        lambda text: int(text, 16),
    )
    width, = values(14, r'写入(\d+)位')
    check_model(read_from == original, 'Mock one Q14: read window differs from write window')
    data = bytearray(word.to_bytes(width // 8, 'little'))
    data[overwritten - original] = replacement
    answer(f'0x{int.from_bytes(data, "little"):0{width // 4}X}')

    # 15. 写一次改变多少条缓存线
    ops, = values(15, r'执行([写读、]+),期间', str)
    loaded = False
    hits = 0
    for op in ops.split('、'):
        hits += loaded
        loaded = loaded or op == '读'
    answer(hits)

    # 16. 独立编码的字段总宽
    operations, registers = values(16, r'操作共(\d+)种,每个寄存器字段可选(\d+)个编号')
    answer((operations - 1).bit_length() + 2 * (registers - 1).bit_length())

    # 17. 分清暂存与写回
    source, = values(17, r'([A-Z]+)暂存→通用寄存器', str)
    answer(source)

    # 18. 内存模块何时转回来
    banks, address = values(18, r'(\d+)个存储体.*?先访问字地址(\d+)')
    # Interleaving assigns word addresses one bank at a time in a repeating cycle.
    answer(address + banks)

    # 19. 访存占住级间通路
    delay, = values(19, r'MEM因一次缺失额外占用(\d+)拍')
    answer(delay)

    # 20. 突发传输按批摊开销
    words, word_bytes, cycles_per_word, setup = values(
        20, r'发送(\d+)个数据字,每字(\d+)B,数据阶段每字(\d+)拍,每批还有(\d+)拍开销'
    )
    rate = Fraction(words * word_bytes, words * cycles_per_word + setup)
    answer(f'{rate} B')

    # 21. DMA 末批仍有一次中断
    length, batch_size = values(21, r'搬运(\d+)KiB,每批装满(\d+)KiB')
    complete, remainder = divmod(length, batch_size)
    answer(complete + bool(remainder))

    # 22. 让常用数据读得更快
    penalty, old_miss_rate, new_miss_rate = values(
        22, r'未命中额外耗时(\d+)ns。改进使未命中率从(\d+)%降至(\d+)%'
    )
    reduction = Fraction(penalty * (old_miss_rate - new_miss_rate), 100)
    answer(f'{reduction} ns')

    # 23. 一次阻塞是否必换进程
    running, ready, blocked = values(
        23, r'进程[A-Z]和[A-Z],([A-Z])运行、([A-Z])就绪。([A-Z])发出阻塞式读请求,设备尚无数据', str
    )
    check_model(running == blocked, 'Mock one Q23: only the running process can issue the request')
    statuses = {running: '阻塞', ready: '运行'}
    first, second = values(23, r'([A-Z])、([A-Z])的状态依次是什么', str)
    answer('、'.join(statuses[name] for name in (first, second)))

    # 24. 队尾任务首次响应
    quantum, = values(24, r'时间片为(\d+)')
    durations, = values(24, r'CPU时间分别为([\d、]+)', str)
    first_response = sum(min(quantum, int(duration)) for duration in durations.split('、')[:-1])
    answer(first_response)

    # 25. 理发椅腾出以后谁能留下
    seats, = values(25, r'另有(\d+)个等待座位')
    query_time, = values(25, r'处理完时刻(\d+)的到达后')
    visits = re.findall(r'\(([A-Z]),(\d+),(\d+)\)', compact_prompt(prompts[24]))
    arrivals = sorted((int(at), name, int(duration)) for name, at, duration in visits)
    chair = None
    finish_at = 0
    waiting = []
    declined = []
    for arrival, name, duration in arrivals:
        if arrival > query_time:
            break
        while chair is not None and finish_at <= arrival:
            if waiting:
                chair, length = waiting.pop(0)
                finish_at += length
            else:
                chair = None
        if chair is None:
            chair = name
            finish_at = arrival + duration
        elif len(waiting) < seats:
            waiting.append((name, duration))
        else:
            declined.append(name)
    check_model(any(at == query_time for at, _, _ in arrivals),
                'Mock one Q25: must ask immediately after a stated arrival')
    queue = '、'.join(name for name, _ in waiting) or '空'
    left = '、'.join(declined) or '无'
    answer(f'{chair or "空"}；{queue}；{left}')

    # 26. 只动一处破坏循环等待
    lock_order = re.findall(r'([甲乙丙])按(\d+)→(\d+)', compact_prompt(prompts[25]))
    answer('和'.join(name for name, first, second in lock_order if int(first) > int(second)))

    # 27. 只按总量看不见空洞
    empty_sizes, = values(27, r'仅有((?:\d+KiB、)*\d+KiB)三块', str)
    holes = list(map(int, re.findall(r'\d+', empty_sizes)))
    first_request, second_request = values(27, r'先分配(\d+)KiB,再分配(\d+)KiB')
    smallest_fit = min(hole for hole in holes if hole >= first_request)
    holes[holes.index(smallest_fit)] -= first_request
    maximum = max(holes)
    check_model(second_request > maximum, 'Mock one Q27: allocation must fail')
    answer(f'失败，最大空闲区为 {maximum} KiB')

    # 28. 贴着页尾读两个字节
    page_kib, first_byte, size = values(28, r'页大小(\d+)KiB。某虚拟地址十进制为(\d+),从这里读(\d+)B')
    page_bytes = page_kib * 1024
    first_page = first_byte // page_bytes
    last_page = (first_byte + size - 1) // page_bytes
    answer(last_page - first_page + 1)

    # 29. 写回标志什么时候变化
    raw, = values(29, r'执行([写读、]+);期间', str)
    dirty = False
    states = []
    for op in raw.split('、'):
        dirty = dirty or op == '写'
        states.append(str(int(dirty)))
    answer(','.join(states))

    # 30. 换一张页仍不够用
    references, available = values(30, r'访问页([\d,]+),.*?分给进程(\d+)个页框', str)
    required_frames = len(set(references.split(',')))
    answer(max(0, required_frames - int(available)))

    # 31. 共享打开项的读位置
    offset, first_read, second_read = values(
        31, r'初始偏移为(\d+)。先通过\d+成功读(\d+)B,再通过\d+成功读(\d+)B'
    )
    answer(offset + first_read + second_read)

    # 32. 到磁道以后还要等什么
    waits = values(32, r'寻道(\d+)ms、等待旋转(\d+)ms、传输(\d+)ms,.*?开销(\d+)ms')
    answer(f'{sum(waits)} ms')

    # 33. 大帧的每一段都占发送时间
    rate, frame_count, frame_bytes, gap = values(33, r'在(\d+)Mb/s.*?发(\d+)个数据帧,每帧(\d+)B.*?间隔为(\d+)')
    check_model(gap == 0, 'Mock one Q33: this case specifies zero frame gap')
    duration_ms = Fraction(frame_count * frame_bytes * 8, rate * 1000)
    answer(f'{duration_ms} ms')

    # 34. 接收窗口中的缺口
    expected, first, second = values(34, r'期待帧(\d+),.*?先正确收到(\d+),再正确收到(\d+)')
    arrived = {first, second}
    while expected in arrived:
        expected += 1
    answer(expected)

    # 35. 帧究竟被送到几个端口
    ports, = values(35, r'有(\d+)个启用端口')
    answer(ports - 1)

    # 36. 从尾片推出原有载荷
    offset, fragment_bytes, header_bytes = values(36, r'片偏移为(\d+),分片总长度(\d+)B,首部(\d+)B')
    payload = 8 * offset + fragment_bytes - header_bytes
    answer(f'{payload} B')

    # 37. 本地下一跳需要查哪台
    addr, = values(37, r'网关(\d+(?:\.\d+){3})。', str)
    answer(addr)

    # 38. 字节序号绕回起点
    base, bits, start, size = values(38, r'模\$(\d+)\^\{(\d+)\}\$.*?起始序号(\d+).*?载荷(\d+)B')
    answer((start + size) % (base ** bits))

    # 39. DNS 缓存何时重新查询
    installed_text, ttl_text, queries = values(
        39, r'时刻(\d+)缓存了.*?TTL\)为(\d+)秒。.*?客户在时刻([\d、]+)依次查询', str
    )
    installed, ttl = int(installed_text), int(ttl_text)
    client_queries = map(int, queries.split('、'))
    expiration = installed + ttl
    external_queries = []
    for at in client_queries:
        if at >= expiration:
            external_queries.append(at)
            expiration = at + ttl
    answer(','.join(map(str, external_queries)))

    # 40. 同一次操作的三层地址
    destination, = values(40, r'要给远端(\d+(?:\.\d+){3})发TCP报文', str)
    answer(destination)


    # 41. 非负序列的最短达标区间
    samples = re.findall(r'\((\d+(?:,\d+)*)?\),target=(\d+)', compact_prompt(prompts[40]))
    check_model(len(samples) == 3, 'Mock one Q41: samples')
    results = []
    # Enumerate every nonempty span; the published answer uses a sliding window instead.
    for items, threshold in samples:
        array = list(map(int, items.split(','))) if items else []
        target = int(threshold)
        prefix = [0]
        for item in array:
            prefix.append(prefix[-1] + item)
        lengths = (
            end - start for start in range(len(array)) for end in range(start + 1, len(array) + 1)
            if prefix[end] - prefix[start] >= target
        )
        results.append(min(lengths, default=0))
    answer('；'.join(f'{name}={length}' for name, length in zip('甲乙丙', results)))


    # 42. 把期限压到最早完工之前
    edge_fields = re.findall(r'\(([A-Z]),([A-Z]),(\d+)\)', compact_prompt(prompts[41]))
    edges = [(start, end, int(duration)) for start, end, duration in edge_fields]
    entry, exit_event = values(42, r'([A-Z])为唯一开工点,([A-Z])为唯一完工点', str)
    minimum, deadline = values(42, r'缩短到(\d+).*?时刻(\d+)前')

    # Grow paths through the DAG and track when the last prerequisite reaches each event.
    paths = [((entry,), 0)]
    earliest = {}
    for path, elapsed in paths:
        event = path[-1]
        earliest[event] = max(earliest.get(event, 0), elapsed)
        for start, end, duration in edges:
            if start == event:
                check_model(end not in path, 'Mock one Q42: activity graph contains a cycle')
                paths.append((path + (end,), elapsed + duration))
    complete = [(path, elapsed) for path, elapsed in paths if path[-1] == exit_event]
    critical = max(complete, key=lambda item: item[1])[0]

    candidates = []
    for start, end, duration in edges:
        edge = (start, end)
        for reduction in range(1, duration - minimum + 1):
            new_durations = (
                elapsed - reduction if edge in zip(path, path[1:]) else elapsed
                for path, elapsed in complete
            )
            if all(elapsed <= deadline for elapsed in new_durations):
                candidates.append(f'{start}→{end}:{reduction}')
                break
    times = ','.join(f'{node}:{elapsed}' for node, elapsed in earliest.items())
    answer(f'最早时刻={times}；关键路径={"→".join(critical)}；最少压缩={",".join(candidates)}')

    # 43. 从瓶颈级识别硬件改进
    stage_text, delay_text, register_text, start_text, instruction_text = values(
        43,
        r'流水线([A-Z、]+)的组合逻辑延迟依次为([\d、]+)ps。每拍另需计入(\d+)ps'
        r'的级间寄存器开销。从第(\d+)拍开始送入([甲乙丙丁、]+)四条指令',
        str,
    )
    producer, consumer, forwarded_from, wait_until = values(
        43,
        r'只有(.)是加载指令,(.)紧接着消费.*?结果在([A-Z]+)拍末可用。'
        r'启用旁路时\2最早在下一拍进入EX;未启用旁路时,\2必须等\1完成([A-Z]+)',
        str,
    )
    first_change, second_change, reduction_text = values(
        43, r'可选择把([A-Z]+)或([A-Z]+)的组合逻辑各缩短(\d+)ps', str
    )
    stages = stage_text.split('、')
    instructions = instruction_text.split('、')
    delays = dict(zip(stages, map(int, delay_text.split('、'))))
    first_cycle = int(start_text)
    register_delay = int(register_text)
    reduction = int(reduction_text)

    # A held instruction occupies each upstream stage until it can advance.
    def writeback_cycles(result_stage):
        schedule = {}
        previous = None
        for instruction in instructions:
            entered = {}
            cycle = first_cycle
            for position, stage in enumerate(stages):
                if previous is not None:
                    if position + 1 < len(stages):
                        next_stage = stages[position + 1]
                        cycle = max(cycle, schedule[previous][next_stage])
                    else:
                        cycle = max(cycle, schedule[previous][stage] + 1)
                if instruction == consumer and stage == 'EX':
                    cycle = max(cycle, schedule[producer][result_stage] + 1)
                entered[stage] = cycle
                cycle += 1
            schedule[instruction] = entered
            previous = instruction
        return [schedule[instruction]['WB'] for instruction in instructions]

    with_forwarding = writeback_cycles(forwarded_from)
    without_forwarding = writeback_cycles(wait_until)
    original_period = max(delays.values()) + register_delay
    new_periods = {}
    for modified_stage in (first_change, second_change):
        modified_delays = dict(delays)
        modified_delays[modified_stage] -= reduction
        new_periods[modified_stage] = max(modified_delays.values()) + register_delay
    fastest = min(new_periods, key=new_periods.__getitem__)
    cycles_with = with_forwarding[-1] - first_cycle + 1
    cycles_without = without_forwarding[-1] - first_cycle + 1
    with_trace = ','.join(map(str, with_forwarding))
    without_trace = ','.join(map(str, without_forwarding))
    answer(
        f'拍长={original_period} ps；有旁路WB={with_trace}，耗时={cycles_with * original_period} ps；'
        f'无旁路WB={without_trace}，耗时={cycles_without * original_period} ps；'
        f'缩EX拍长={new_periods["EX"]} ps，缩IF拍长={new_periods["IF"]} ps；'
        f'选{fastest}，耗时={cycles_with * new_periods[fastest]} ps'
    )


    # 44. 同一次访存的三套编号
    page_bytes, cache_lines, block_bytes = values(
        44, r'页大小(\d+)B。物理地址直接映射Cache共(\d+)行,每块(\d+)B'
    )
    cached_page, cached_frame, resident_page, resident_frame, absent_page = values(
        44,
        r'TLB只有虚页(0x[\dA-F]+)→物理页框(0x[\dA-F]+);'
        r'页表还记录虚页(0x[\dA-F]+)→物理页框(0x[\dA-F]+)'
        r'\(在内存\)与虚页(0x[\dA-F]+)',
        lambda field: int(field, 16),
    )
    reference_text, = values(44, r'依次读虚地址(.+?)。', str)
    references = [int(field, 16) for field in reference_text.split('、')]
    page_table = {cached_page: cached_frame, resident_page: resident_frame}
    tlb = {cached_page: cached_frame}
    cache = {}
    trace = []
    for index, virtual in enumerate(references, 1):
        page, offset = divmod(virtual, page_bytes)
        tlb_hit = page in tlb
        if page not in page_table:
            check_model(page == absent_page and not tlb_hit, 'Mock one Q44: nonresident page')
            trace.append(f'第{index}次=TLB失→页表项显示目标页不驻留→缺页，未访问数据Cache')
            continue
        frame = page_table[page]
        tlb[page] = frame
        physical = frame * page_bytes + offset
        block, in_block = divmod(physical, block_bytes)
        tag, slot = divmod(block, cache_lines)
        cache_hit = cache.get(slot) == tag
        cache[slot] = tag
        trace.append(
            f'0x{page:02X}/0x{offset:02X}/0x{physical:04X}/{"中" if tlb_hit else "失"}/'
            f'{tag}/{slot}/{in_block}/{"中" if cache_hit else "缺"}'
        )
    answer('；'.join(trace))


    # 45. 一次 I/O 完成后的优先级抢占
    task_fields = re.findall(
        r'\(([A-Z]),(\d+),(\d+),(\d+),(\d+),(\d+)\)', compact_prompt(prompts[44])
    )
    Task = namedtuple('Task', 'arrival priority first_cpu io second_cpu')
    tasks = {name: Task(*map(int, fields)) for name, *fields in task_fields}
    ready_at = {name: task.arrival for name, task in tasks.items()}
    remaining = {name: task.first_cpu for name, task in tasks.items()}
    blocked = {}
    finished = {}
    waiting = dict.fromkeys(tasks, 0)
    timeline = []
    preemptions = []
    tick = 0
    while remaining:
        ready = [name for name in remaining if ready_at[name] <= tick]
        running = min(ready, key=lambda name: tasks[name].priority) if ready else '空闲'
        previous = timeline[-1][2] if timeline else None
        if running != previous:
            if previous in ready:
                preemptions.append(tick)
            timeline.append([tick, tick, running])
        timeline[-1][1] = tick + 1

        for name in ready:
            if name != running:
                waiting[name] += 1
        if running in remaining:
            remaining[running] -= 1
            if remaining[running] == 0:
                task = tasks[running]
                if task.second_cpu and running not in blocked:
                    blocked[running] = (tick + 1, tick + 1 + task.io)
                    ready_at[running] = blocked[running][1]
                    remaining[running] = task.second_cpu
                else:
                    finished[running] = tick + 1
                    del remaining[running]
        tick += 1

    cpu = ','.join(f'{start}-{end}:{name}' for start, end, name in timeline)
    io_start, io_stop = blocked['P']
    turnaround = ','.join(str(finished[name] - tasks[name].arrival) for name in sorted(tasks))
    waits = ','.join(str(waiting[name]) for name in sorted(tasks))
    preempted = ','.join(map(str, preemptions))
    answer(
        f'CPU={cpu}；P的I/O={io_start}-{io_stop}；抢占={preempted}；'
        f'周转={turnaround}；等待={waits}'
    )

    # 46. 稀疏文件里的洞和真正块
    block_bytes, pointer_bytes, direct_count = values(
        46, r'文件块为(\d+)B,磁盘块指针为(\d+)B。inode有(\d+)个直接指针'
    )
    first_write, second_write, hole = values(
        46, r'先在字节偏移(\d+)写入1B,再在字节偏移(\d+)写入1B.*?偏移(\d+)的洞内字节'
    )
    slots = block_bytes // pointer_bytes

    def index_path(logical_block):
        if logical_block < direct_count:
            return '直接', (logical_block,)
        relative = logical_block - direct_count
        if relative < slots:
            return '一级', (relative,)
        return '二级', divmod(relative - slots, slots)

    data_blocks = set()
    index_blocks = set()
    summaries = []
    for offset in (first_write, second_write):
        logical, remainder = divmod(offset, block_bytes)
        depth, indexes = index_path(logical)
        data_blocks.add(logical)
        if depth != '直接':
            index_blocks.update((depth, indexes[:length]) for length in range(len(indexes)))
        index_trace = '→'.join(map(str, indexes))
        summaries.append(f'{logical}/{remainder}/{depth}{index_trace}')

    reads = []
    for offset in (second_write, hole):
        logical = offset // block_bytes
        depth, indexes = index_path(logical)
        visited = sum((depth, indexes[:length]) in index_blocks for length in range(len(indexes)))
        reads.append(visited + int(logical in data_blocks))
    file_length = max(first_write, second_write) + 1
    answer(
        f'首次={summaries[0]}；第二次={summaries[1]}；索引块={len(index_blocks)}；'
        f'数据块={len(data_blocks)}；冷读={reads[0]},{reads[1]}；逻辑长度={file_length} B'
    )


    # 47. 分网、转发与丢包后的发送额度
    prefix, = values(47, r'拥有(\d+(?:\.\d+){3}/\d+)', str)
    host_requirements = values(47, r'分别至少容纳(\d+)、(\d+)台')
    default_interface, interface_a, interface_b = values(
        47, r'默认走(E\d+),甲子网走(E\d+),乙子网走(E\d+)', str
    )
    static_prefix, static_interface = values(
        47, r'静态路由(\d+(?:\.\d+){3}/\d+)走(E\d+)', str
    )
    destination, = values(47, r'目的地址为(\d+(?:\.\d+){3})', IPv4Address)
    allocation = IPv4Network(prefix)
    address = int(allocation.network_address)
    subnets = []
    for hosts in host_requirements:
        host_bits = (hosts + 1).bit_length()
        size = 1 << host_bits
        address = -(-address // size) * size
        subnet = IPv4Network((address, 32 - host_bits))
        check_model(subnet.subnet_of(allocation), 'Mock one Q47: subnets exceed allocated block')
        subnets.append(subnet)
        address += size
    routes = [
        (IPv4Network('0.0.0.0/0'), default_interface),
        (subnets[0], interface_a),
        (subnets[1], interface_b),
        (IPv4Network(static_prefix), static_interface),
    ]
    matches = sorted((network.prefixlen, port) for network, port in routes if destination in network)
    matching_prefixes = ','.join(f'/{length}' for length, _ in matches)
    selected_interface = matches[-1][1]

    first_sequence, segment_bytes, acknowledgement = values(
        47, r'起始序号为(\d+),每段(\d+)B.*?起初期待序号(\d+)'
    )
    check_model(first_sequence == acknowledgement, 'Mock one Q47: initial ACK does not match first segment')
    first_received, second_received, missing = values(
        47, r'收到第([一二三])和第([一二三])段,第([一二三])段尚未到达', str
    )
    received = (first_received, second_received)
    check_model(set(received) | {missing} == set('一二三'), 'Mock one Q47: segment arrivals')
    segment_starts = [first_sequence + offset * segment_bytes for offset in range(3)]
    received_sequences = {segment_starts['一二三'.index(ordinal)] for ordinal in received}
    while acknowledgement in received_sequences:
        acknowledgement += segment_bytes

    threshold, divisor, minimum = values(
        47, r'ssthresh=(\d+)MSS.*?除以(\d+)后的向下取整值,最低为(\d+)MSS'
    )
    check_model(threshold >= minimum, 'Mock one Q47: observed threshold below floor')
    lowest_flight = 0 if threshold == minimum else threshold * divisor
    flights = range(lowest_flight, (threshold + 1) * divisor)
    possible = '或'.join(f'{flight} MSS' for flight in flights)
    answer(
        f'甲={subnets[0]}，广播={subnets[0].broadcast_address}；'
        f'乙={subnets[1]}，广播={subnets[1].broadcast_address}；'
        f'匹配={matching_prefixes}，接口={selected_interface}；'
        f'第三段序号={segment_starts[2]}，ACK={acknowledgement}；超时前FlightSize={possible}'
    )

    return answers


def warm_answers(prompts):
    """Trace the twenty C and bit exercises with independent Python operations."""
    from struct import unpack

    def join(items, sep="，"):
        return sep.join(map(str, items))

    def hexbyte(value):
        return "0x{:02X}".format(value & 255)

    def walk(links, first):
        visited = []
        while first is not None:
            if first in visited:
                raise ValueError("unexpected cycle in warm-up list")
            visited.append(first)
            first = links[first]
        return visited

    facts = [
        ("一字节为8位", "紧挨着存放"),
        ("字节编址", "首地址是十进制"),
        ("*p=&x", "p=&y", "*p=*p+1"),
        ("f(int v)", "g(int *p)", "f(x)", "g(&x)"),
        ("int a[4]", "*p=&a[", "p=p+"),
        ("p->next=head->next;head->next=p;", "尾结点的 next 为空"),
        ("无哨兵", "old=head", "head=old->next;free(old);"),
        ("s起初为0", "a[i]%2==0", "s+=a[i]"),
        ("n==0", "f(n-1)", "含首次和出口"),
        ("二进制整数", "十六进制"),
        ("8位补码", "两位十六进制"),
        ("8位补码", "十进制真值"),
        ("8位无符号", "两位十六进制"),
        ("逻辑右移两位", "写满8位"),
        ("m>1", "m=m/2", "整数除法"),
        ("p、q起初都指第一张", "q=q->next;p->next=q->next;q->next=NULL;"),
        ("g(0)=", "g(n-1)", "返回先后"),
        ("按8位", "原码、补码", "偏置为"),
        ("八位寄存器", "从低到高编号0至7", "翻转一次"),
        ("0至$n-1$", "j从0走到i", "含两端", "只存i、j和计数器"),
    ]
    require_inputs(prompts, facts, "Foundations")
    answers = []
    int_bytes, elements_in_array = prompt_values(prompts, 1, r"int为(\d+)B.*?inta\[(\d+)\]")
    answers.append("{} B".format(elements_in_array * int_bytes))                 # 1. Array storage
    base, width, slot = prompt_values(prompts, 2, r"首地址是十进制(\d+).*?元素占(\d+)B.*?&a\[(\d+)\]")
    answers.append(str(base + slot * width))                     # 2. Address, not value

    x, y, assigned = prompt_values(prompts, 3, r"x=(\d+),y=(\d+);.*?\*p=(\d+);")
    cells = {"x": x, "y": y}
    p = "x"
    cells[p] = assigned
    p = "y"
    cells[p] += 1
    answers.append(join((cells["x"], cells["y"])))               # 3. Rebind a pointer

    def increase_copy(value):
        value += copy_step

    def increase_at(memory, address):
        memory[address] += indirect_step

    copy_step, indirect_step, original = prompt_values(
        prompts, 4, r"v\+=(\d+);.*?\*p\+=(\d+);.*?x=(\d+)")
    memory = [original]
    increase_copy(memory[0])
    increase_at(memory, 0)
    answers.append(str(memory[0]))                               # 4. Pass by value
    values, start, steps = prompt_values(prompts, 5, r"=\{([\d,]+)\}.*?&a\[(\d+)\].*?p=p\+(\d+)", str)
    elements = [int(token) for token in values.split(",")]
    answers.append(str(elements[int(start) + int(steps)]))                         # 5. Scaled pointer

    tail, head, new = prompt_values(prompts, 6, r"指向值为(\d+).*?自己的值为(\d+).*?p的值为(\d+)")
    links = {head: tail, tail: None, new: None}
    links[new] = links[head]
    links[head] = new
    answers.append(join(walk(links, head)))                         # 6. Insert after 4
    old, next_node, last_node = prompt_values(prompts, 7, r"(\d+)→(\d+)→(\d+)→空")
    links = {old: next_node, next_node: last_node, last_node: None}
    head = links[old]
    del links[old]
    answers.append(join(walk(links, head)))                      # 7. Free old head
    values, = prompt_values(prompts, 8, r"a=\{([\d,]+)\}", str)
    answers.append(str(sum(x for x in map(int, values.split(",")) if x % 2 == 0)))  # 8

    def stack_depth(n):
        return 1 if n == 0 else 1 + stack_depth(n - 1)

    n, = prompt_values(prompts, 9, r"调用f\((\d+)\)最深")
    answers.append(str(stack_depth(n)))                          # 9. Base frame counts
    bits, = prompt_values(prompts, 10, r"二进制整数([01]+)", str)
    answers.append(hexbyte(int(bits, 2)))                  # 10
    value, = prompt_values(prompts, 11, r"十进制\$(-?\d+)\$")
    answers.append(hexbyte(value))                                 # 11. Modulo 256
    word, = prompt_values(prompts, 12, r"(0x[\dA-Fa-f]+)", lambda v: int(v, 16))
    answers.append(str(unpack("b", bytes([word]))[0]))           # 12. Signed byte
    word, mask = prompt_values(prompts, 13, r"(0x[\dA-Fa-f]+)&(0x[\dA-Fa-f]+)", lambda v: int(v, 16))
    answers.append(hexbyte(word & mask))                         # 13
    word, = prompt_values(prompts, 14, r"位串([01]+)逻辑", lambda v: int(v, 2))
    answers.append(format(word >> 2, "08b"))       # 14
    n, = prompt_values(prompts, 15, r"m=(\d+)")
    count = 0
    while n > 1:
        n //= 2
        count += 1
    answers.append(str(count))                                   # 15

    p, middle, last = prompt_values(prompts, 16, r"(\d+)→(\d+)→(\d+)→空")
    links = {p: middle, middle: last, last: None}
    q = links[p]
    links[p] = links[q]
    links[q] = None
    answers.append("p：{}；q：{}".format(join(walk(links, p), "→"),
                                        join(walk(links, q), "→")))  # 16

    base, factor, addition, argument = prompt_values(
        prompts, 17, r"g\(0\)=(\d+).*?g\(n\)=(\d+)\*g\(n-1\)\+(\d+).*?求g\((\d+)\)")
    returns = []
    def g(n):
        value = base if n == 0 else factor * g(n - 1) + addition
        returns.append(value)
        return value

    outer = g(argument)
    answers.append("返回序列 {}；g({})={}".format(join(returns), argument, outer))  # 17

    value, width, bias = prompt_values(prompts, 18, r"真值为\$(-?\d+)\$.*?按(\d+)位.*?偏置为(\d+)")
    sign_bit = 1 << (width - 1)
    answers.append("原码 {:08b}；补码 {:08b}；移码 {:08b}".format(
        abs(value) | (sign_bit if value < 0 else 0),
        value % (1 << width), value + bias))                    # 18
    word, on, off, toggle = prompt_values(
        prompts, 19, r"寄存器(0x[\dA-Fa-f]+).*?第(\d+)位置1.*?第(\d+)位清0.*?第(\d+)位翻转", str)
    turns_on = int(word, 16) | (1 << int(on))
    turns_off = turns_on & ~(1 << int(off))
    toggles = turns_off ^ (1 << int(toggle))
    answers.append(join(map(hexbyte, (turns_on, turns_off, toggles)), " → "))  # 19

    def triangle_count(n):
        count = 0
        for i in range(n):
            for j in range(i + 1):
                count += 1
        return count

    # The inner-loop lengths are 1..n. Twice their sum is n*(n+1).
    # Only the two loop indices and the count occupy auxiliary words.
    for n in range(12):
        if 2 * triangle_count(n) != n * (n + 1):
            raise ValueError("triangle traversal disagrees with its operation count")
    argument, = prompt_values(prompts, 20, r"求\$n=(\d+)\$")
    answers.append("{} 次；时间 O(n²)；辅助空间 O(1)".format(triangle_count(argument)))  # 20
    return answers


def mock_two_answers(prompts):
    """Derive the second mock exam's option texts and scored numerical results."""
    from heapq import heapify, heappop, heappush
    from ipaddress import ip_address, ip_network
    from struct import pack

    p = [compact_prompt(prompt) for prompt in prompts]

    def read(number, regex, convert=int):
        return prompt_values(prompts, number, regex, convert)

    def sequence(number, regex, separator=","):
        value, = read(number, regex, str)
        return [int(x) for x in value.strip(separator).split(separator)]

    def comma(values):
        return ",".join(map(str, values))

    def zh(values):
        return "、".join(map(str, values))

    models = []
    nodes = sequence(1, r"数据依次为([\d→]+)→NULL", "→")
    starts = {"首结点": 0, "第二结点": 1}
    first, second = read(1, r"甲的快指针从(首结点|第二结点)出发,乙的快指针从(首结点|第二结点)", str)
    midway = []
    for beginning in (first, second):
        slow, fast = 0, starts[beginning]
        while fast + 1 < len(nodes):
            slow += 1
            fast += 2
        midway.append(nodes[slow])
    models.append(comma(midway))
    queue = sequence(2, r"依次到达的([\d、]+)", "、")
    if "第二次弹出" not in p[1]:
        raise PackError("Q2: second pop rule missing")
    models.append(queue[::-1][1])
    row, column = read(3, r"元素\((\d+),(\d+)\)")
    models.append(sum(range(1, column + 1)) + row)
    low, high = read(4, r"下标范围\[(\d+),(\d+)\]")
    data = sequence(4, r"内的\[([\d,]+)\]")
    check_model(len(data) == high - low + 1, "Q4: closed interval length mismatch")
    left, right = 0, high - low
    pivot = data[0]
    while left < right:
        while left < right and data[right] >= pivot:
            right -= 1
        data[left] = data[right]
        while left < right and data[left] <= pivot:
            left += 1
        data[right] = data[left]
    data[left] = pivot
    position = low + left
    check_model(position == low < high, "Q4: faulty recursion did not repeat the same interval")
    models.append("[{},{}]；[{},{}]".format(position, high, position + 1, high))
    root, = read(5, r"第二棵树根为([A-Z])", str)
    models.append(root)
    parents = dict((int(child), int(parent)) for child, parent in re.findall(r"(\d+)→(\d+)", p[5]))
    node, queried = read(6, r"对(\d+)的查找.*后(\d+)的父结点")
    path = []
    while parents[node] != node:
        check_model(node not in path, "Mock 2 Q6: parent pointers contain a cycle")
        path.append(node)
        node = parents[node]
    for child in path:
        parents[child] = node
    models.append(parents[queried])
    left, right, repeated = read(7, r"L=\[([^]]+)\]和R=\[([^]]+)\].*结果中(\d+)的标签", str)
    segments = [[(int(key), tag) for key, tag in re.findall(r"(\d+)([^\d,]+)", side)]
                for side in (left, right)]
    first, second = segments
    i, j, comparisons = 0, 0, 0
    merged = []
    while i < len(first) and j < len(second):
        comparisons += 1
        if first[i][0] <= second[j][0]:
            merged.append(first[i])
            i += 1
        else:
            merged.append(second[j])
            j += 1
    merged.extend(first[i:] + second[j:])
    models.append("{}；{}".format(comparisons, zh(tag for key, tag in merged if key == int(repeated))))
    inside = set(read(8, r"已收([A-Z])、([A-Z])", str))
    edges = [(int(cost), edge) for edge, cost in re.findall(r"([A-Z]{2}):(\d+)", p[7])]
    models.append(min((cost, edge) for cost, edge in edges if len(set(edge) & inside) == 1)[1])
    keys = sequence(9, r"依次把([\d、]+)插入", "、")
    models.append(min(key for key in keys[1:] if key > keys[0]))
    low, high = read(10, r"范围扫描\[(\d+),(\d+)\]")
    leaves = [list(map(int, v.split(","))) for v in re.findall(r"\[([\d,]+)\]", p[9].split("范围扫描")[0])]
    models.append(sum(any(low <= n <= high for n in leaf) for leaf in leaves))
    equal_policy = {
        "直接插入遇等不移动": ("直接插入", False),
        "直接选择取首个最小后交换": ("直接选择", True),
        "原地大根堆": ("大根堆", True),
        "首元素挖坑快排": ("挖坑快排", True),
    }
    models.append(next(name for rule, (name, can_cross_equal) in equal_policy.items()
                       if rule in p[10] and not can_cross_equal))

    f1, cpi1, f2, cpi2 = read(12, r"甲为(\d+)GHz且CPI为(\d+),乙为(\d+)GHz且CPI为(\d+)")
    models.append(Fraction(cpi1 * f2, f1 * cpi2))
    bits, a, b = read(13, r"(\d+)位字做0x([A-F\d]+)\+0x([A-F\d]+)", str)
    modulus = 1 << int(bits)
    a, b = int(a, 16), int(b, 16)
    signed = lambda value: value - modulus if value >= modulus // 2 else value
    signed_sum = signed(a) + signed(b)
    models.append(comma([int(a + b >= modulus), int(not -modulus // 2 <= signed_sum < modulus // 2)]))
    value, = read(14, r"紧挨着(\d+\.\d+)", float)
    word = int.from_bytes(pack(">f", value), "big")
    exponent_field = (word >> 23) & 255
    check_model(exponent_field < 255, "Mock 2 Q14: a finite input is required")
    models.append("$2^{{{}}}$".format(max(1, exponent_field) - 127 - 23))
    base, raw_bytes, address = read(15, r"从(0x[0-9A-F]+)开始.*依次为([0-9A-F、]+).*从(0x[0-9A-F]+)读取", str)
    offset = int(address, 16) - int(base, 16)
    data = bytes(int(byte, 16) for byte in raw_bytes.split("、"))
    models.append("0x{:04X}".format(int.from_bytes(data[offset:offset + 2], "little")))
    nr, nc = read(16, r"有(\d+)行、(\d+)列")
    models.append((max(nr, nc) - 1).bit_length())
    banks, = read(17, r"(\d+)体低位交叉")
    models.append(comma(addr % banks for addr in sequence(17, r"字地址([\d、]+)分别", "、")))
    bits, block = read(18, r"(\d+)位字节地址.*每块(\d+)B")
    models.append(bits - (block - 1).bit_length())
    strategy, allocation = read(19, r"(写直达|写回)且(非写分配|写分配)", str)
    actions = {
        (False, True): "只把这次写发往下层",
        (True, True): "先装块再同时写两层",
        (True, False): "先装块再写且改脏位",
    }
    models.append(actions[allocation == "写分配", strategy == "写直达" or allocation == "非写分配"])
    scale, base, index, displacement = read(20, r"\+(\d+)×变址值.*基址(\d+)、变址值(\d+)、位移(-?\d+)")
    models.append(base + index * scale + displacement)
    width, mhz, setup, beats = read(21, r"每拍传(\d+)B,频率(\d+)MHz.*用(\d+)拍做准备.*传(\d+)拍数据")
    models.append(Fraction(width * mhz * beats, setup + beats))
    requests, duration = read(22, r"每毫秒偷用(\d+)个总线周期,每个总线周期长(\d+)ns")
    models.append("{:g}%".format(requests * duration / 10000))

    mode, instruction = read(23, r"(用户)程序运行中执行.*(关中断)指令", str)
    allowed_modes = {"关中断": {"内核"}}
    trap_vector = {"权限违规": ("同步异常", "内核处理")}
    if mode not in allowed_modes[instruction]:
        cause, handler = trap_vector["权限违规"]
        models.append("产生{}并转{}".format(cause, handler))
    else:
        models.append("该指令正常完成")

    records = {"堆区": "进程", "全局变量区": "进程", "程序计数器": "线程", "进程打开文件表": "进程"}
    interface, = read(24, r"两个用户(线程)正在", str)
    models.append(next(record for record, owner in records.items() if owner == interface))
    arrival_a, duration_a, arrival_b, duration_b, arrival_c, duration_c = read(
        25, r"A\((\d+),(\d+)\)、B\((\d+),(\d+)\)、C\((\d+),(\d+)\)"
    )
    time = 0
    pending = [(arrival_a, duration_a, "A"), (arrival_b, duration_b, "B"), (arrival_c, duration_c, "C")]
    while pending:
        time = max(time, min(job[0] for job in pending))
        earliest_finish = min((duration, arrival, name) for arrival, duration, name in pending if arrival <= time)
        duration, arrival, name = earliest_finish
        if name == "B":
            models.append(time - arrival)
            break
        time += duration
        pending.remove((arrival, duration, name))

    quantum, a_in, a_time, b_in, b_time = read(
        26, r"时间片为(\d+),A\(到达(\d+),运行(\d+)\)、B\(到达(\d+),运行(\d+)\)"
    )
    check_model(quantum > 0 and "到达的作业先于时间片用完的作业入队" in p[25], "Mock 2 Q26: RR boundary rule")
    arrivals = sorted([(a_in, "A"), (b_in, "B")])
    remaining = {"A": a_time, "B": b_time}
    ready = []
    time = 0
    while arrivals or ready:
        if not ready:
            time = max(time, arrivals[0][0])
            while arrivals and arrivals[0][0] <= time:
                ready.append(arrivals.pop(0)[1])
        active = ready.pop(0)
        elapsed = min(quantum, remaining[active])
        time += elapsed
        remaining[active] -= elapsed
        while arrivals and arrivals[0][0] <= time:
            ready.append(arrivals.pop(0)[1])
        if remaining[active]:
            ready.append(active)
        elif active == "A":
            models.append(time)
            break

    readers, = read(27, r"readcount=(\d+)")
    events, = read(27, r"按顺序发生([^。]+)", str)
    writer_waiting = False
    ownership = "读者" if readers else None
    for event in events.split("、"):
        if event == "W申请":
            if ownership is None:
                ownership = "W"
            else:
                writer_waiting = True
        elif event.endswith("入场"):
            if ownership != "W":
                readers += 1
                ownership = "读者"
        elif event.endswith("退出"):
            readers -= 1
            if not readers:
                ownership = "W" if writer_waiting else None
        if ownership == "W":
            models.append("{}，{}".format(event, readers))
            break
    else:
        raise PackError("Q27: writer did not acquire rw within the event trace")
    order, = read(28, r"按锁编号(从小到大|从大到小)申请", str)
    lock_ranks = sorted(range(3), reverse=order == "从大到小")
    allowed_waits = {(a, b) for i, a in enumerate(lock_ranks) for b in lock_ranks[i + 1:]}
    can_close_loop = any((end, start) in allowed_waits for start, end in allowed_waits)
    conditions = {"互斥": True, "不可剥夺": True, "请求并保持": True, "循环等待": can_close_loop}
    models.append(next(condition for condition, possible in conditions.items() if not possible))
    sizes = sequence(29, r"大小为([\d、]+)", "、")
    request, = read(29, r"大小(\d+)的请求")
    models.append(next(size for size in sizes if size >= request) - request)
    page, entry = read(30, r"页大小(\d+)B.*增至(\d+)B")
    models.append(page // entry)
    window, = read(31, r"最近(\d+)次")
    models.append(len(set(sequence(31, r"序列([\d,]+)")[-window:])))
    position, = read(32, r"磁头在柱面(\d+)")
    requests = sequence(32, r"请求为([\d、]+)", "、")
    route = sorted(x for x in requests if x >= position) + sorted((x for x in requests if x < position), reverse=True)
    models.append(sum(abs(old - new) for old, new in zip([position] + route, route)))

    sizes = read(33, r"应用数据(\d+)B,TCP首部(\d+)B,IPv4首部(\d+)B.*共(\d+)B")
    models.append(sum(sizes))
    packets, bits, r1, r2 = read(34, r"发(\d+)个各(\d+)bit.*分别为(\d+)Mb/s、(\d+)Mb/s")
    first, second = Fraction(bits, 1000 * r1), Fraction(bits, 1000 * r2)
    models.append("{:g} ms".format(float(first + second + (packets - 1) * max(first, second))))
    word, divisor = read(35, r"码字([01]+).*对应的([01]+)", lambda s: int(s, 2))
    check_model(divisor >= 2, "Mock 2 Q35: CRC generator needs a positive degree")
    while word.bit_length() >= divisor.bit_length():
        word ^= divisor << (word.bit_length() - divisor.bit_length())
    models.append(format(word, "0{}b".format(divisor.bit_length() - 1)))
    bits, width, old_start = read(36, r"使用(\d+)位序号.*设为(\d+).*原窗口从(\d+)开始")
    modulus = 1 << bits
    old_window = {(old_start + i) % modulus for i in range(width)}
    new_window = {(old_start + width + i) % modulus for i in range(width)}
    models.append(comma(sorted(old_window & new_window)))
    port, mac = read(37, r"从端口(\d+)收到源MAC([A-Z])", str)
    models.append("{}→{}".format(mac, port))
    offset, total, header = read(38, r"片偏移字段为(\d+)、总长度为(\d+)B,首部(\d+)B")
    models.append(offset * 8 + total - header - 1)
    mappings = {public: private for private, public in re.findall(
        r"([\d.]+:\d+)→([\d.]+:\d+)", p[38]
    )}
    destination, = read(39, r"收到返回包,目的为([\d.]+:\d+)", str)
    models.append(mappings[destination])
    expected, cached, cached_size, second, second_size = read(
        40, r"期待序号(\d+).*缓存序号(\d+)、长(\d+)B.*再收到序号(\d+)、长(\d+)B"
    )
    for start, length in sorted(((cached, cached_size), (second, second_size))):
        if start <= expected < start + length:
            expected = start + length
    models.append(expected)

    children = {int(node): (int(left), int(right)) for node, left, right in re.findall(
        r"(\d+):\((\d+),(\d+)\)", p[40]
    )}
    child_ids = {child for pair in children.values() for child in pair}
    root, = children.keys() - child_ids
    balanced = []
    frontier = [root]
    order = []
    visited = set()
    while frontier:
        node = frontier.pop()
        check_model(node not in visited, "Mock 2 Q41: repeated node in sample tree")
        visited.add(node)
        order.append(node)
        frontier.extend(children.get(node, ()))
    sizes = {}
    for node in reversed(order):
        left, right = (sizes[child] for child in children[node]) if node in children else (0, 0)
        sizes[node] = left + right + 1
        if left and left == right:
            balanced.append(node)
    models.append("{}；{}".format(len(balanced), zh(sorted(balanced))))

    weights = [(label, int(weight)) for label, weight in re.findall(r"([A-E])=(\d+)", p[41])]
    heap = [(weight, label) for label, weight in weights]
    heapify(heap)
    merges = []
    depth = dict.fromkeys((label for label, _ in weights), 0)
    while len(heap) > 1:
        weight_a, leaves_a = heappop(heap)
        weight_b, leaves_b = heappop(heap)
        leaves = leaves_a + leaves_b
        for leaf in leaves:
            depth[leaf] += 1
        merges.append(weight_a + weight_b)
        heappush(heap, (merges[-1], leaves))
    lengths = [depth[label] for label, _ in weights]
    cost = sum(weight * depth[label] for label, weight in weights)
    models.append("{}；{}；{}".format(zh(merges), zh(lengths), cost))

    base, e1, e2 = read(43, r"\$x=(\d+)\+2\^\{(-\d+)\}\+2\^\{(-\d+)\}\$")
    value = base + Fraction(2) ** e1 + Fraction(2) ** e2
    exponent = value.numerator.bit_length() - value.denominator.bit_length()
    if value < Fraction(2) ** exponent:
        exponent -= 1
    scale = Fraction(2) ** (exponent - 23)
    units = value / scale
    lower = units.numerator // units.denominator
    upper = lower + 1
    chosen = round(units)  # Fraction resolves exact halfway cases to the even significand.
    word = ((exponent + 127) << 23) + chosen - (1 << 23)
    biased = (word >> 23) & 255

    def candidate(n):
        difference = n * scale - base
        if not difference:
            return "${}$".format(base)
        numerator = difference.numerator
        power_of_two = (numerator & -numerator).bit_length() - 1
        coefficient = numerator >> power_of_two
        power = power_of_two - (difference.denominator.bit_length() - 1)
        factor = "" if coefficient == 1 else str(coefficient) + r"\times "
        return "${}+{}2^{{{}}}$".format(base, factor, power)

    models.append("{}、{}；{}；{:08b}；0x{:08X}".format(
        candidate(lower), candidate(upper), candidate(chosen), biased, word))

    rows, cols, base, width = read(
        44, r"a\[(\d+)\]\[(\d+)\].*起始地址为0x([0-9A-F]+),每个元素(\d+)B", str
    )
    base, width = int(base, 16), int(width)
    page_kib, = read(44, r"页大小(\d+)KiB")
    page_bytes = page_kib * 1024
    frames = {int(page): int(frame, 16) for page, frame in re.findall(
        r"虚页(\d+)→物理页框0x([0-9A-F]+)", p[43]
    )}
    row, col, value, extra = read(44, r"现有a\[(\d+)\]\[(\d+)\]=0x([0-9A-F]+).*首地址加(\d+)处", str)
    offset = (int(row) * int(cols) + int(col)) * width + int(extra)
    picked = int(value, 16).to_bytes(width, "little")[int(extra)]
    physical = []
    for address in range(base, base + int(rows) * int(cols) * width):
        page, within = divmod(address, page_bytes)
        physical.append(frames[page] * page_bytes + within)
    segments = [[physical[0], 1]]
    for address in physical[1:]:
        start, length = segments[-1]
        if address == start + length:
            segments[-1][1] += 1
        else:
            segments.append([address, 1])
    models.append("0x{:X}；0x{:05X}；0x{:02X}；{}".format(
        base + offset, physical[offset], picked,
        zh("(0x{:05X},{} B)".format(start, length) for start, length in segments)
    ))

    resource_pairs = [tuple(map(int, pair)) for pair in re.findall(r"\((\d+),(\d+)\)", p[44])]
    available = resource_pairs[0]
    allocation = resource_pairs[1:4]
    need = [tuple(m - a for m, a in zip(maximum, granted)) for maximum, granted in zip(resource_pairs[4:7], allocation)]
    requestor, = read(45, r"P(\d+)申请")
    request = resource_pairs[7]

    def safe(work, current_need, current_allocation):
        remaining = list(range(len(current_need)))
        order = []
        while remaining:
            who = next((i for i in remaining if all(n <= w for n, w in zip(current_need[i], work))), None)
            if who is None:
                break
            remaining.remove(who)
            order.append(who)
            work = tuple(w + a for w, a in zip(work, current_allocation[who]))
        return order

    def trial_grant(amount):
        partial = amount, request[1]
        trial = tuple(a - r for a, r in zip(available, partial))
        trial_need = list(need)
        trial_need[requestor] = tuple(n - r for n, r in zip(need[requestor], partial))
        trial_allocation = list(allocation)
        trial_allocation[requestor] = tuple(a + r for a, r in zip(allocation[requestor], partial))
        if min((*trial, *trial_need[requestor])) < 0:
            return [], trial
        order = safe(trial, trial_need, trial_allocation)
        final_work = tuple(initial + sum(trial_allocation[i][j] for i in order)
                           for j, initial in enumerate(trial))
        return order, final_work

    amount = max(a for a in range(request[0] + 1) if len(trial_grant(a)[0]) == len(need))
    sequence_at_limit, _ = trial_grant(amount)
    finish_when_full, stuck = trial_grant(request[0])

    def processes(order):
        return "→".join("P{}".format(i) for i in order)

    models.append("{}；{}；{}；{}，Work=({})".format(
        zh("({})".format(comma(n)) for n in need), amount, processes(sequence_at_limit),
        processes(finish_when_full), comma(stuck)
    ))

    pages = sequence(46, r"初始页为([\d,]+)")
    accessed = sequence(46, r"访问位为([\d,]+)")
    hand, = read(46, r"指针指向框(\d+)")
    evicted = []
    for page in sequence(46, r"现按([\d,]+)的顺序"):
        if page in pages:
            accessed[pages.index(page)] = 1
            continue
        while accessed[hand]:
            accessed[hand] = 0
            hand = (hand + 1) % len(pages)
        evicted.append(pages[hand])
        pages[hand] = page
        accessed[hand] = 1
        hand = (hand + 1) % len(pages)
    models.append("{}；{}；{}；{}".format(zh(evicted), zh(pages), zh(accessed), hand))

    address, = read(47, r"目标IPv4地址([\d.]+)", str)
    routes = [(ip_network(network), gateway) for network, gateway in re.findall(r"([\d.]+/\d+)→网关(G\d+)", p[46])]
    gateway = max(((route.prefixlen, gw) for route, gw in routes if ip_address(address) in route), default=(0, read(47, r"默认→网关(G\d+)", str)[0]))[1]
    client, server, request, response = read(47, r"客户端(\d+)、服务器(\d+).*发送(\d+)B请求.*带(\d+)B数据")
    client += 1
    server += 1
    models.append("53；{}；{}；{}；{}".format(gateway, zh([client, server]), client + request, server + response))
    return list(map(str, models))


def ds_answers(prompts):
    """Derive the 25 data-structures results from the exercises' input data."""
    from collections import deque
    from heapq import heapify, heappop, heappush
    from itertools import combinations


    # These short fragments bind each independent model to the printed starting
    # state and tie rules. Descriptive wording outside those facts may change.
    cases = [
        ("下标 0 起", "[4,7,9,11,14,18]", "旧下标 2 的元素前插入 8", "只数旧元素"),
        ("H→3→8→12→NULL", "指向 3", "q=p->next", "值为 5",
         "s->next=q->next`、`p->next=s`、`q->next=NULL"),
        ("(()[()])", "左括号压栈", "初始栈空", "最大值"),
        ("后缀", "8 3 2 * - 5 +"),
        ("7 格", "空出一格", "front=5", "rear=2", "先连续入队两项，再出队一项"),
        ("6 阶", "含对角线的下三角", "按行", "第 1 行、第 1 列",
         "每项 2 B", "十进制 240", "第 5 行第 3 列"),
        ("非空二叉树", "7 个双孩子", "3 个单孩子"),
        ("先序序列是 `ABDECF`", "中序序列是 `DBEAFC`", "后序序列"),
        ("2、3、5、8", "二叉哈夫曼树", "最小 WPL"),
        ("无向图", "AD、AB、BC、DE、CE、BF", "从 A 做 BFS", "按字母升序", "入队立即标记"),
        ("连通无向图", "A、B、C、D、E", "AB=1、AC=5、BC=2、BD=6、CD=3、CE=7、DE=4",
         "Kruskal", "总权"),
        ("有向边", "S→A=4、S→B=1、B→A=2、A→T=3、B→T=8", "从 S", "到 T 的最短距离"),
        ("C→A、B→A、A→D、C→E、D→E", "入度为 0", "字母最小"),
        ("S→A=3、A→T=6", "S→B=5、B→T=2", "S 在时刻 0", "活动 B→T", "晚开工"),
        ("[10,20,30,40,50,60,70,80]", "中找 70", "闭区间从下标 0 至 7", "中点向下取整"),
        ("30、10、20", "依次插入空 AVL 树", "从最近失衡祖先往新叶"),
        ("长度为 7", "k%7", "从左到右线性探测", "尾后回到格 0",
         "10、17、24、12", "四个现存键等可能", "每检查一格计一次"),
        ("[49,38,65,13,97,27]", "以首项为枢轴", "从右找严格小于枢轴的数填左坑",
         "从左找严格大于枢轴的数填右坑", "仅完成这一趟"),
        ("[2,9,7,5,6]", "自底向上建大根堆", "较大孩子", "尚未取走堆顶"),
        ("3甲、1乙、3丙、2丁、1戊", "稳定的升序", "同键时先取左段"),
        ("头结点永久保留", "4、4、2、4、5、7、4", "x=4", "原地删除并释放所有"),
        ("先序 `FBADCEG`", "中序 `ABCDEFG`", "转换成后序", "空树 0、叶 1", "输出数组另计"),
        ("非负权有向图", "A、B、C、D、E", "A→B=7、A→C=2、C→B=1、B→D=4、C→D=8、D→E=1、B→E=9",
         "从 A 出发", "邻接矩阵", "恢复到 E 的路径"),
        ("长 7 的空表", "k%7", "向右一步步探测且尾后回绕", "无删除", "8、15、22、5、12",
         "成功时五个键等可能", "失败时七个原始地址等可能", "最终的空格也计一次"),
        ("从 0 编号", "[3,1,6,5,2,4]", "自底向上方式建大根堆", "下沉优先选较大孩子",
         "第一次把堆顶换到尾部并下沉完成后", "最终升序数组"),
    ]
    require_inputs(prompts, cases, "数据结构")

    def array_from_prompt(number):
        raw = re.search(r"\[([\d,\s]+)\]", prompts[number - 1])
        return [int(value) for value in raw.group(1).split(",")]

    def edges_from_prompt(number, arrow):
        pattern = r"([A-Z])" + arrow + r"([A-Z])\s*=\s*(\d+)"
        return [(u, v, int(w)) for u, v, w in re.findall(pattern, prompts[number - 1])]

    def joined(values, separator="，"):
        return separator.join(map(str, values))

    def array_text(values):
        return "[" + joined(values, ",") + "]"

    def adjacency(edges, directed):
        result = {}
        for left, right in edges:
            result.setdefault(left, set()).add(right)
            result.setdefault(right, set())
            if not directed:
                result[right].add(left)
        return result

    def reachable(graph, start):
        order = []
        waiting = deque([start])
        seen = {start}
        while waiting:
            u = waiting.popleft()
            order.append(u)
            for v in sorted(graph.get(u, ())):
                if v not in seen:
                    seen.add(v)
                    waiting.append(v)
        return order

    def subtree(preorder, inorder):
        # Earliest preorder visit among a consecutive inorder segment is its root.
        if not inorder:
            return None
        root = min(inorder, key=preorder.index)
        left, right = inorder.split(root)
        return (root, subtree(preorder, left), subtree(preorder, right))

    def post_height(tree):
        if tree is None:
            return "", 0
        root, left, right = tree
        lp, lh = post_height(left)
        rp, rh = post_height(right)
        return lp + rp + root, 1 + max(lh, rh)

    def weighted_paths(edges, start):
        # Enumerating simple paths is independent of the greedy Dijkstra trace.
        result = {start: [(0, start)]}
        def visit(u, cost, path):
            for left, right, weight in edges:
                if left == u and right not in path:
                    new_path = path + right
                    new_cost = cost + weight
                    result.setdefault(right, []).append((new_cost, new_path))
                    visit(right, new_cost, new_path)
        visit(start, 0, start)
        return result

    def probe_table(keys, size):
        slots = [None] * size
        def path(start, key):
            for count in range(1, size + 1):
                pos = (start + count - 1) % size
                if slots[pos] in (None, key):
                    return pos, count
            raise ValueError("no empty slot")
        for key in keys:
            pos, _ = path(key % size, key)
            slots[pos] = key
        success = sum(path(key % size, key)[1] for key in keys)
        failure = sum(path(start, None)[1] for start in range(size))
        return slots, Fraction(success, len(keys)), Fraction(failure, size)

    def partition(items):
        a = list(items)
        left, right = 0, len(a) - 1
        pivot = a[left]
        while left < right:
            while left < right and a[right] >= pivot:
                right -= 1
            a[left] = a[right]
            while left < right and a[left] <= pivot:
                left += 1
            a[right] = a[left]
        a[left] = pivot
        check_model(sorted(a) == sorted(items), "partition lost an input key")
        check_model(all(v <= pivot for v in a[:left]) and all(v >= pivot for v in a[left + 1:]), "partition ordering failed")
        return a

    def heap_snapshots(items):
        # Swap down the larger child rather than copying through a saved-value hole.
        a = list(items)
        def sink(index, stop):
            while 2 * index + 1 < stop:
                children = range(2 * index + 1, min(2 * index + 3, stop))
                child = max(children, key=a.__getitem__)
                if a[index] >= a[child]:
                    break
                a[index], a[child] = a[child], a[index]
                index = child
        for parent in reversed(range(len(a) // 2)):
            sink(parent, len(a))
        snapshots = [list(a)]
        for stop in reversed(range(1, len(a))):
            a[0], a[stop] = a[stop], a[0]
            sink(0, stop)
            snapshots.append(list(a))
        check_model(a == sorted(items), "heap extraction did not produce sorted output")
        return snapshots

    answers = []
    # 1. Label each original seat and count whose position changes.
    seats = array_from_prompt(1)
    updated = seats[:2] + [8] + seats[2:]
    answers.append(str(sum(updated.index(v) != i for i, v in enumerate(seats))))

    # 2. Address labels and next fields are independent of the nodes' reachability.
    link = {"H": 3, 3: 8, 8: 12, 12: None, 5: None}
    p, s = link["H"], 5
    q = link[p]
    link[s] = link[q]
    link[p] = s
    link[q] = None
    node, chain = link["H"], []
    while node is not None and node not in chain:
        chain.append(node)
        node = link[node]
    check_model(node is None, "the list unexpectedly contains a cycle")
    answers.append(joined(chain, "→"))

    # 3. Check matching kinds as well as the actual high-water mark.
    brackets, peak = [], 0
    for symbol in "(()[()])":
        if symbol in "([":
            brackets.append(symbol)
            peak = max(peak, len(brackets))
        else:
            check_model(bool(brackets) and brackets.pop() == {")": "(", "]": "["}[symbol],
                        "mismatched closing bracket")
    check_model(not brackets, "unclosed opening bracket")
    answers.append(str(peak))

    # 4. RPN evaluation.
    import operator
    arithmetic = {"*": operator.mul, "-": operator.sub, "+": operator.add}
    operands = []
    expression = re.search(r"`([^`]+)`", prompts[3]).group(1)
    for token in expression.split():
        if token not in arithmetic:
            operands.append(int(token))
        else:
            right, left = operands.pop(), operands.pop()
            operands.append(arithmetic[token](left, right))
    check_model(len(operands) == 1, "malformed postfix expression")
    answers.append(str(operands[0]))

    # 5. Track occupied slots explicitly, including the wrap from slot 6 to 0.
    size, front, rear = 7, 5, 2
    occupied = set()
    pos = front
    while pos != rear:
        occupied.add(pos)
        pos = (pos + 1) % size
    for _ in range(2):
        check_model((rear + 1) % size != front, "the circular queue cannot accept another element")
        occupied.add(rear)
        rear = (rear + 1) % size
    occupied.remove(front)
    front = (front + 1) % size
    answers.append(joined((front, rear, len(occupied))))

    # 6. Flatten the actual lower triangle in row order.
    cells = [(row, col) for row in range(1, 7) for col in range(1, row + 1)]
    answers.append(str(240 + 2 * cells.index((5, 3))))

    # 7. Count all outgoing edges and solve edges = vertices - 1.
    double, single = 7, 3
    vertices = 2 * double + single + 1
    answers.append(str(vertices - double - single))

    # 8. Reconstruct the entire tree.
    answers.append(post_height(subtree("ABDECF", "DBEAFC"))[0])

    # 9. Heap-based Huffman reduction.
    queue = [2, 3, 5, 8]
    heapify(queue)
    wpl = 0
    while len(queue) > 1:
        weight = heappop(queue) + heappop(queue)
        wpl += weight
        heappush(queue, weight)
    answers.append(str(wpl))

    # 10. Traverse actual edges in the specified tie order.
    graph = adjacency(["AD", "AB", "BC", "DE", "CE", "BF"], False)
    answers.append(joined(reachable(graph, "A"), " "))

    # 11. Independently enumerate every spanning tree and minimize its cost.
    edges = edges_from_prompt(11, "")
    totals = []
    for chosen in combinations(edges, len("ABCDE") - 1):
        graph = adjacency([(u, v) for u, v, _ in chosen], False)
        if set(reachable(graph, "A")) == set("ABCDE"):
            totals.append(sum(w for _, _, w in chosen))
    answers.append(str(min(totals)))

    # 12. Compare all acyclic routes from S to T.
    edges = edges_from_prompt(12, "→")
    answers.append(str(min(weighted_paths(edges, "S")["T"])[0]))

    # 13. Enforce the prerequisites and the lexicographic tie rule.
    waiting = {v: set() for v in "ABCDE"}
    for u, v in ("CA", "BA", "AD", "CE", "DE"):
        waiting[v].add(u)
    topo = []
    while waiting:
        ready = [v for v, required in waiting.items() if required <= set(topo)]
        v = min(ready)
        topo.append(v)
        del waiting[v]
    answers.append(joined(topo, " "))

    # 14. Compute project duration, earliest B event and latest B->T start.
    edges = edges_from_prompt(14, "→")
    all_paths = weighted_paths(edges, "S")
    finish = max(all_paths["T"])[0]
    earliest = max(all_paths["B"])[0]
    weight_bt = next(w for u, v, w in edges if (u, v) == ("B", "T"))
    answers.append(str(finish - weight_bt - earliest))

    # 15. Log the exact inclusive-interval search trace.
    keys, goal = array_from_prompt(15), 70
    low, high, trace = 0, len(keys) - 1, []
    while low <= high:
        middle = (low + high) // 2
        trace.append(keys[middle])
        if keys[middle] == goal:
            break
        if keys[middle] < goal:
            low = middle + 1
        else:
            high = middle - 1
    answers.append(joined(trace))

    # 16. Determine the path in the BST, then locate the root of the balanced
    # three-node tree. For three distinct keys that root must have rank one.
    keys = (30, 10, 20)
    nodes = {}
    for key in keys:
        root = keys[0]
        nodes.setdefault(key, {})
        route = ""
        while root != key:
            direction = "L" if key < root else "R"
            route += direction
            root = nodes[root].setdefault(direction, key)
    answers.append(route + "，" + str(sorted(keys)[1]))

    # 17-20. Replay operation traces and stable equal-key order.
    answers.append(str(probe_table([10, 17, 24, 12], 7)[1]))
    answers.append(joined(partition(array_from_prompt(18))))
    answers.append(joined(heap_snapshots(array_from_prompt(19))[0]))
    records = [(3,"甲"), (1,"乙"), (3,"丙"), (2,"丁"), (1,"戊")]
    answers.append(joined((label for _, label in sorted(records, key=lambda x: x[0])), " "))

    # 21. Independent filter/count oracle, including leading, adjacent and tail matches.
    values, x = [4, 4, 2, 4, 5, 7, 4], 4
    kept = [v for v in values if v != x]
    answers.append("余链 {}，删除 {} 个，时间 O(n)，辅助空间 O(1)".format(
        joined(kept, "→"), len(values) - len(kept)))

    # 22. Independently cut inorder segments by preorder priority.
    post, height = post_height(subtree("FBADCEG", "ABCDEFG"))
    check_model(post_height(subtree("", "")) == ("", 0), "empty-tree base case failed")
    answers.append("后序 {}，高度 {}，最坏时间 O(n²)，辅助空间 O(h)".format(post, height))

    # 23. Enumerate route lengths and recover the unique minimum route to E.
    edges = edges_from_prompt(23, "→")
    paths = weighted_paths(edges, "A")
    best = [min(paths[v])[0] for v in "ABCDE"]
    shortest = [route for cost, route in paths["E"] if cost == best[-1]]
    check_model(len(shortest) == 1, "the problem needs a unique shortest path")
    answers.append("距离 {}；路径 {}；时间 O(V²)，辅助空间 O(V)".format(
        joined(best), joined(shortest[0], "→")))

    # 24. Probe the final table afresh for every present key and every initial slot.
    slots, success, failure = probe_table([8, 15, 22, 5, 12], 7)
    display = array_text("空" if key is None else key for key in slots)
    answers.append("表 {}，成功 ASL {}，失败 ASL {}".format(display, success, failure))

    # 25. Verify the entire sort, including its first intermediate permutation.
    snaps = heap_snapshots(array_from_prompt(25))
    check_model(heap_snapshots([]) == [[]] and heap_snapshots([8]) == [[8]], "heap boundary case failed")
    check_model(heap_snapshots([2, 2, 1])[-1] == [1, 2, 2], "heap with duplicate keys failed")
    answers.append("建堆 {}，首轮 {}，升序 {}，最坏时间 O(n log n)，辅助空间 O(1)".format(
        array_text(snaps[0]), array_text(snaps[1]), array_text(snaps[-1])))
    return answers


def diagnostic_answers(prompts):
    """Solve the twenty entry questions directly from their prompts."""
    require_inputs(prompts, (
        ("标题和记录不会重叠", "没有其他开销"),
        ("C 语言数组", "从左到右"),
        ("break 立即跳出整个循环",),
        ("按 left, right 的顺序",),
        ("struct Ticket second = first", "按 first.number, second.number 的顺序"),
        ("每进函数体一次就记一次", "依次调用两次 move(n-1)", "move(0) 都计入"),
        ("异或规则为两位不同得 1，相同得 0",),
        ("带符号补码", "选真值最小"),
        ("队头指向第一个已有号码", "队尾指向下一个可写格", "没人离队"),
        ("小号走左，大号走右", "左子树、当前结点、右子树"),
        ("无向图", "度数是接到该房间的走廊条数"),
        ("从小到大稳定排序", "同分者保持登记先后"),
        ("仅计 CPU 执行时间",),
        ("小端", "四位十六进制"),
        ("块从地址 0 起按块大小对齐", "开始全空", "空间足够且不驱逐"),
        ("单核", "读盘完成只唤醒等待者，不立即抢占"),
        ("初值可为 0 或正整数", "P 申请一张许可", "V 归还一张许可"),
        ("从 0 开始", "按字节编号"),
        ("单程传播时延都为", "忽略其他时延"),
        ("累计确认号表示从起点起还在等的第一个字节号", "没有其他字节到达"),
    ), "408 摸底卷")
    results = []

    total, title_bytes, records, record_bytes = prompt_values(
        prompts, 1, r"可用(\d+)B.*?占用(\d+)B.*?存(\d+)条记录,每条记录占(\d+)B")
    results.append("{} B".format(total - title_bytes - records * record_bytes))

    numbers, index, replacement = prompt_values(
        prompts, 2, r"inta\[\]=\{([\d,]+)\};.*?a\[(\d+)\]=(\d+);", str)
    array = numbers.split(",")
    array[int(index)] = replacement
    results.append(", ".join(array))

    value, limit, increment, stop = prompt_values(
        prompts, 3, r"inti=(\d+);.*?for\(;i<=(\d+);i\+=(\d+)\)\{if\(i>=(\d+)\)break;\}")
    check_model(increment > 0, "诊断第 3 题的循环增量须为正数")
    while value <= limit and value < stop:
        value += increment
    results.append(str(value))

    left, right, pointed, source, offset = prompt_values(
        prompts, 4, r"intleft=(\d+),right=(\d+);.*?int\*p=&(left|right);.*?\*p=(left|right)\+(\d+);", str)
    variables = {"left": int(left), "right": int(right)}
    variables[pointed] = variables[source] + int(offset)
    results.append("{left}, {right}".format(**variables))

    first, step = prompt_values(prompts, 5, r"structTicketfirst=\{(\d+)\};.*?second\.number\+=(\d+);")
    copied = first
    copied += step
    results.append("{}, {}".format(first, copied))

    base, start = prompt_values(prompts, 6, r"n==(\d+).*?从move\((\d+)\)开始")
    check_model(start >= base, "诊断第 6 题的入口须可到达出口")
    results.append(str(sum(2 ** depth for depth in range(start - base + 1))))

    initial, first_mask, second_mask = prompt_values(
        prompts, 7, r"四位开关最初为([01]{4}),先与([01]{4})做按位异或,再与([01]{4})做按位异或", str)
    state = int(initial, 2) ^ int(first_mask, 2) ^ int(second_mask, 2)
    results.append(format(state, "04b"))

    codes = prompt_values(prompts, 8, r"八位带符号补码([01]{8})、([01]{8})、([01]{8})", str)
    readings = {code: int(code, 2) - (256 if code.startswith("1") else 0) for code in codes}
    results.append(min(readings, key=readings.get))

    slots, reserve, front, rear = prompt_values(
        prompts, 9, r"循环队列有(\d+)个格.*?空着(\d+)个格.*?队头下标为(\d+),队尾下标为(\d+)")
    used = (rear - front) % slots
    results.append("{} 个".format(slots - reserve - used))

    insertion, target = prompt_values(prompts, 10, r"插入([\d,]+).*?紧跟在(\d+)后面", str)
    # In-order traversal of a binary search tree with distinct keys yields sorted order.
    traversal = sorted(map(int, insertion.split(",")))
    results.append(str(traversal[traversal.index(int(target)) + 1]))

    edges, removed, added = prompt_values(
        prompts, 11, r"走廊是([A-Z,-]+),每条.*?封掉([A-Z]-[A-Z]),增设([A-Z]-[A-Z])", str)
    initial_edges = set(edges.split(","))
    final_edges = (initial_edges - {removed}) | {added}
    old_degree = Counter(room for edge in initial_edges for room in edge.split("-"))
    new_degree = Counter(room for edge in final_edges for room in edge.split("-"))
    results.append("、".join(room for room in sorted(old_degree.keys() | new_degree.keys())
                            if old_degree[room] != new_degree[room]))

    registration, = prompt_values(prompts, 12, r"分数用([A-Z\d:,]+)表示", str)
    entries = [entry.split(":") for entry in registration.split(",")]
    results.append("".join(label for label, _ in sorted(entries, key=lambda entry: int(entry[1]))))

    count, old_cycle_count, old_ns, new_cycle_count, new_ns = prompt_values(
        prompts, 13, r"均执行(\d+)条指令。旧机平均每条用(\d+)个时钟周期,每周期(\d+)ns;"
                     r"新机平均每条用(\d+)个时钟周期,每周期(\d+)ns")
    old_time = count * old_cycle_count * old_ns
    new_time = count * new_cycle_count * new_ns
    results.append("{} ns".format(old_time - new_time))

    low, high = prompt_values(
        prompts, 14, r"低地址格的十六进制字节为0x([0-9A-F]{2}),紧邻的高地址格为0x([0-9A-F]{2})", str)
    word = int.from_bytes(bytes.fromhex(low + high), "little")
    results.append("0x{:04X}".format(word))

    block_bytes, addresses = prompt_values(
        prompts, 15, r"每次搬入(\d+)B.*?依次读取地址([\d,]+)各一个字节", str)
    blocks = {int(address) // int(block_bytes) for address in addresses.split(",")}
    results.append("{} 块".format(len(blocks)))

    events, first, second = prompt_values(
        prompts, 16, r"这些事:([A-Z运行等待读盘完成,]+)。.*?按([A-Z]),([A-Z])顺序", str)
    status_after_event = {"运行": "运行", "等待读盘": "阻塞", "读盘完成": "就绪"}
    states = {}
    for event in events.split(","):
        process, action = event[0], event[1:]
        states[process] = status_after_event[action]
    results.append("、".join(states[process] for process in (first, second)))

    operations, = prompt_values(prompts, 17, r"严格按顺序执行([PV,]+)。", str)
    balance = minimum_balance = 0
    for operation in operations.split(","):
        balance += 1 if operation == "V" else -1
        minimum_balance = min(minimum_balance, balance)
    results.append("{} 张".format(-minimum_balance))

    page_bytes, start, length = prompt_values(
        prompts, 18, r"每页(\d+)B.*?虚拟字节地址(\d+)开始,连续占用(\d+)B")
    results.append("{} 页".format((start + length - 1) // page_bytes - start // page_bytes + 1))

    bits, old_rate, new_rate, propagation = prompt_values(
        prompts, 19, r"发一个(\d+)bit.*?旧链路每秒传(\d+)bit,新链路每秒传(\d+)bit,"
                     r"单程传播时延都为(\d+)ms")
    old_ms = Fraction(bits * 1000, old_rate) + propagation
    new_ms = Fraction(bits * 1000, new_rate) + propagation
    results.append("{} ms".format(old_ms - new_ms))

    expected, start1, size1, start2, size2 = prompt_values(
        prompts, 20, r"原本等(\d+),后来收到从(\d+)开始的(\d+)字节,以及从(\d+)开始的(\d+)字节")
    received = set(range(start1, start1 + size1)) | set(range(start2, start2 + size2))
    while expected in received:
        expected += 1
    results.append(str(expected))
    return results


def co_answers(prompts):
    """Solve the 25 architecture problems from instruction streams and machine parameters."""
    import struct
    from decimal import Decimal

    # Units, interpretation and operation order can change even when the
    # written numbers stay the same. Keep only the decisive phrases.
    cases = (
        ("平均 CPI", "条各用", "条指令"),
        ("GHz", "万条指令", "平均 CPI", "只计 CPU 执行时间"),
        ("八位位串", "先按带符号补码、再按无符号数", "扩为十六位"),
        ("八位补码", "0x50 + 0x38", "低八位", "带符号溢出"),
        ("十进制", "IEEE 754 单精度", "从最高位到最低位", "十六进制机器字"),
        ("IEEE 754 单精度机器字", "十进制数"),
        ("按字节编址的小端机", "连续存", "位整数"),
        ("结构体依次含", "B 字符", "B 整数", "按本成员大小对齐", "结构体总长补成"),
        ("位芯片拼成", "位存储器", "不设冗余", "K 表示"),
        ("四体低位交叉", "读字地址", "交付和再次受理", "总线允许相邻请求", "第八个字"),
        ("按字节编址", "Cache 数据容量", "KiB", "四路组相联", "Tag、组号、块内偏移"),
        ("位字节地址", "行直接映射", "块长", "以十进制写 Tag、行号、块内偏移"),
        ("两路组相联", "初始为空", "同一组", "依次读取 A、B、A、C", "按 LRU、FIFO 顺序"),
        ("固定花", "ns", "命中率", "之外还需再花", "平均访存时间"),
        ("下一条指令的字节地址", "八位补码", "位移单位是", "跳转目标的字节地址"),
        ("一次内存间接寻址", "内存格", "有效地址、最终操作数"),
        ("单发射五级流水", "延迟依次为", "ns", "流水寄存器开销", "六条独立指令", "无任何停顿"),
        ("各一拍", "单发射", "访存互不冲突", "完整旁路", "加载在 MEM 末出数",
         "ALU 在 EX 末出数", "在 EX 初用数", "加载得 R1", "加法读 R1 得 R2", "异或读 R2"),
        ("位数据总线", "MHz", "上升沿和下降沿各传", "有效数据", "MB 按十进制"),
        ("MB/s", "B 触发一次中断", "CPU 主频", "MHz", "MB 按十进制", "忽略其他开销"),
        ("八位带符号整数", "两数补码", "x-y", "低八位", "双符号位", r"\dfrac{y}", "IEEE 754 单精度"),
        ("位芯片拼成", "字节地址", "位字自然对齐", "同组两片", "低、高字节", "连续编号"),
        ("按字节编址", "数据容量", "二路组相联", "每组独立执行 LRU", "初始全空", "只读",
         "顺序访问", "缺失额外花", "从最旧到最新"),
        ("五级单发射", "指令和数据分开存", "ps", "完整旁路送到 EX", "加载在 MEM 末出数",
         "ALU 在 EX 末出数", "在 EX 初用操作数", "先猜不跳", "到 EX 末才判定", "下一拍取目标",
         "相加读 R1 写 R3", "相减读 R3 写 R5", "分支读 R5 且实际跳转", "目标处一条独立的或运算"),
        ("MiB", "GHz", "B 中断一次", "DMA", "KiB 为一块", "完成处理", "位、50 MHz",
         "每拍传一次", "无额外协议开销", "时间均以 ms 表示"),
    )
    require_inputs(prompts, cases, "计组")
    # Verify the ordered numerical operands (including registers and widths).
    # Comparing numeric tokens keeps prose, bolding and whitespace editable;
    # int/Decimal also equate 0x00FC with 0xfc and 2.40 with 2.4.
    datasets = (
        "1000 500 1 300 2 200 4", "2.4 480 3", "0xDC", "0x50 0x38",
        "-0.375 754", "754 0x41280000", "0x100 32 0x2468ACE0 0x102",
        "1 4 1 4 0", "16 8 64 32 1024", "0 7 0 80 20", "20 4 32",
        "16 8 16 0x027B 0", "", "2 95 2 60", "2 0x1004 0xFC 2",
        "0x0120 0x0120 0x0310 0x0310 0x00A5", "1 3 2 2 1 1", "1 1 2 2",
        "64 100 64 75", "2.56 256 400 200", "-113 28 8 754",
        "8 8 32 16 1024 0 16 0 0xB6DA 16",
        "16 128 16 0x0010 0x001F 0x0050 0x0090 0x0054 0x0010 0x0020 0x0098 2 24 1",
        "100 80 120 110 90 20 1 1 2 1 3 3 3 5 4 5 5 4 1 1 2 3 5",
        "8 1 2 20 1 32 160 4 1200 800 64 50",
    )

    def numbers(line):
        tokens = re.findall(r"0[xX][0-9a-fA-F]+|[-+]?\d+(?:\.\d+)?", line.replace("−", "-"))
        values = []
        for token in tokens:
            if token.lower().startswith("0x"):
                values.append(int(token, 16))
            elif "." in token:
                values.append(Decimal(token))
            else:
                values.append(int(token))
        return values

    data = {}
    for n, (prompt, expected) in enumerate(zip(prompts, datasets), 1):
        data[n] = numbers(prompt)
        if data[n] != numbers(expected):
            raise PackError("计组第{}题：题干中的数值、寄存器或顺序与验算算例不一致".format(n))

    def signed(bits, width):
        modulus = 1 << width
        return bits - modulus if bits & (modulus >> 1) else bits

    def hexword(value, digits):
        return "0x{:0{}X}".format(value, digits)

    def binary32(number):
        return "0x" + struct.pack(">f", float(number)).hex().upper()

    def ratio_text(numerator, denominator):
        return format(Decimal(numerator) / Decimal(denominator), "f")

    def align(start, boundary):
        return ((start + boundary - 1) // boundary) * boundary

    def fields(width, capacity, line_bytes, ways):
        sets = capacity // line_bytes // ways
        if sets < 1 or sets & (sets - 1) or line_bytes & (line_bytes - 1):
            raise ValueError("This exercise requires power-of-two indexing")
        index = sets.bit_length() - 1
        offset = line_bytes.bit_length() - 1
        return width - index - offset, index, offset

    def cache_run(addresses, sets, ways, line_bytes, policy):
        # Oldest on the left. FIFO keeps hit entries in place; LRU moves them.
        rows = [[] for _ in range(sets)]
        events = []
        removed = []
        for address in addresses:
            block, unused_offset = divmod(address, line_bytes)
            tag, index = divmod(block, sets)
            row = rows[index]
            if tag in row:
                events.append("H")
                if policy == "LRU":
                    row.remove(tag)
                    row.append(tag)
            else:
                events.append("M")
                if len(row) == ways:
                    removed.append(row.pop(0))
                row.append(tag)
        return "".join(events), rows, removed

    def pipe_run(program, targets=None):
        # A tuple is (kind, destination register, source registers). A taken
        # branch flushes ID and IF; a load-use freezes ID and IF for one cycle.
        targets = {} if targets is None else targets
        slots = [0, None, None, None, None]
        next_pc = 1
        cycle = 0
        lost_fetches = 0
        load_stalls = 0
        visited = [{} for _ in program]
        while any(pc is not None for pc in slots):
            cycle += 1
            for stage, pc in zip(("IF", "ID", "EX", "MEM", "WB"), slots):
                if pc is not None:
                    visited[pc].setdefault(stage, []).append(cycle)
            fetch, decode, execute, memory, writeback = slots
            if execute in targets:
                lost_fetches += sum(pc is not None for pc in (fetch, decode))
                target = targets[execute]
                slots = [target, None, None, execute, memory]
                next_pc = target + 1
            elif (execute is not None and decode is not None
                  and program[execute][0] == "load"
                  and program[execute][1] in program[decode][2]):
                slots = [fetch, decode, None, execute, memory]
                load_stalls += 1
            else:
                next_fetch = next_pc if next_pc < len(program) else None
                next_pc += 1
                slots = [next_fetch, fetch, decode, execute, memory]
        return visited, cycle, load_stalls, lost_fetches

    out = []
    classes = list(zip(data[1][1::2], data[1][2::2]))
    cycles = sum(count * cpi for count, cpi in classes)
    if sum(count for count, _ in classes) != data[1][0]:
        raise PackError("计组第1题：各类条数与动态指令总数不符")
    out.append(ratio_text(cycles, data[1][0]))
    freq_ghz, ten_thousands, cpi = data[2]
    out.append(ratio_text(ten_thousands * 10000 * cpi * 1000, freq_ghz * 10**9) + " ms")
    old = data[3][0]
    out.append("{} 和 {}".format(hexword(signed(old, 8) & 0xFFFF, 4), hexword(old, 4)))
    result = sum(signed(value, 8) for value in data[4])
    overflow = "正溢出" if result > 127 else "负溢出" if result < -128 else "无溢出"
    out.append("{}，{}".format(hexword(result & 255, 2), overflow))
    out.append(binary32(data[5][0]))
    out.append("{:g}".format(struct.unpack(">f", data[6][1].to_bytes(4, "big"))[0]))
    start, width, original, requested = data[7]
    out.append(hexword(original.to_bytes(width // 8, "little")[requested - start], 2))
    members = [(size, size) for size in data[8][:3]]
    end = data[8][4]
    for size, alignment in members:
        end = align(end, alignment) + size
    out.append("{} B".format(align(end, data[8][3])))
    chip_k, chip_width, memory_k, memory_width, k_unit = data[9]
    out.append("{} 片".format((memory_k * k_unit // (chip_k * k_unit)) * (memory_width // chip_width)))
    first, last, next_bus, bank_cycle, bus_gap = data[10]
    ready = [0] * 4
    for word in range(first, last + 1):
        bank = word % len(ready)
        launch = max(ready[bank], next_bus)
        delivered = launch + bank_cycle
        ready[bank] = launch + bank_cycle
        next_bus = launch + bus_gap
    out.append("{} ns".format(delivered))

    width, capacity_kib, block_length = data[11]
    out.append("{} / {} / {}".format(*fields(width, capacity_kib * 1024, block_length, 4)))
    width, line_count, block_length, address, base = data[12]
    block, offset = divmod(address - base, block_length)
    tag, line = divmod(block, line_count)
    out.append("{}，{}，{}".format(tag, line, offset))
    order = re.search(r"依次读取([ABC、]+)", compact_prompt(prompts[12])).group(1)
    trace = ["ABC".index(letter) for letter in order if letter in "ABC"]
    victims = [cache_run(trace, 1, 2, 1, rule)[2][-1] for rule in ("LRU", "FIFO")]
    out.append("，".join("ABC"[victim] for victim in victims))
    hit, hit_percent, lookup_again, extra = data[14]
    out.append("{} ns".format((hit_percent * hit + (100 - hit_percent) * (lookup_again + extra)) // 100))
    unused_alignment, next_pc, displacement, scale = data[15]
    out.append(hexword(next_pc + signed(displacement, 8) * scale, 4))
    pointer, cell_a, value_a, cell_b, value_b = data[16]
    memory = {cell_a: value_a, cell_b: value_b}
    effective = memory[pointer]
    out.append("{}，{}".format(hexword(effective, 4), hexword(memory[effective], 4)))
    _, ncycles, _, _ = pipe_run([("alu", i, ()) for i in range(6)])
    out.append("{} ns".format(ncycles * (max(data[17][:5]) + data[17][5])))
    destination, read1, write2, read2 = data[18]
    dependences = [("load", destination, ()), ("alu", write2, (read1,)), ("alu", None, (read2,))]
    out.append("{} 拍".format(pipe_run(dependences)[1]))
    width, mhz, bits_per_edge, percent = data[19]
    useful = Fraction((bits_per_edge // 8) * mhz * 1000000 * 2) * Fraction(percent, 100)
    out.append("{} MB/s".format(useful / 1000000))
    rate_mb, quantum, cpu_cycles, cpu_mhz = data[20]
    interrupts = int(rate_mb * 1000000) // quantum
    out.append(ratio_text(interrupts * cpu_cycles * 100, cpu_mhz * 1000000) + "%")

    x, y, divisor, ieee = data[21]
    width = 8
    modulus = 1 << width
    true_result = x - y
    encoded = true_result % modulus
    wider_bits = true_result % (modulus * 2)
    signs = "{:02b}".format(wider_bits >> (width - 1))
    kind = {"00": "无溢出", "01": "正溢出", "10": "负溢出", "11": "无溢出"}[signs]
    out.append("x={}，y={}；真值 {}，低八位 {}，双符号位 {}（{}）；单精度 {}。".format(
        hexword(x % modulus, 2), hexword(y % modulus, 2), true_result,
        hexword(encoded, 2), signs, kind, binary32(Fraction(y, divisor))))
    chip_k, chip_width, memory_k, word_bits, k_unit = data[22][:5]
    rows_per_chip, words = chip_k * k_unit, memory_k * k_unit
    per_group = word_bits // chip_width
    groups = words // rows_per_chip
    word_bytes = word_bits // 8
    address = data[22][-2] - data[22][5]
    group, row = divmod(address // word_bytes, rows_per_chip)
    lane_bits = word_bytes.bit_length() - 1
    group_low = lane_bits + rows_per_chip.bit_length() - 1
    address_top = (words * word_bytes).bit_length() - 2
    out.append("每组 {} 片，共 {} 组、{} 片；选组 A{}～A{}，片内 A{}～A{}，字节 A{}；"
               "选组 {} 的两片，片内行号 {}。".format(
                   per_group, groups, per_group * groups, address_top, group_low,
                   group_low - 1, lane_bits, lane_bits - 1, group, hexword(row, 4)))
    width, capacity, line_bytes = data[23][:3]
    addresses = data[23][3:-3]
    hit_ns, penalty_ns, selected_group = data[23][-3:]
    ways = 2
    widths = fields(width, capacity, line_bytes, ways)
    marks, rows, _ = cache_run(addresses, capacity // line_bytes // ways, ways, line_bytes, "LRU")
    hits, misses = marks.count("H"), marks.count("M")
    amat = ratio_text(hit_ns * len(marks) + penalty_ns * misses, len(marks))
    out.append("字段 {} / {} / {} 位；轨迹 {}；命中率 {}%，平均 {} ns；组 1 从旧到新为 {}。".format(
        *widths, marks, ratio_text(hits * 100, len(marks)), amat, "、".join(map(str, rows[selected_group]))))
    program = [
        ("load", 1, (2,)), ("add", 3, (1, 4)), ("sub", 5, (3, 6)),
        ("branch", None, (5,)), ("wrong", None, ()), ("wrong", None, ()), ("or", 7, (8, 9)),
    ]
    visited, cycles, stalls, flushed = pipe_run(program, {3: 6})
    period = max(data[24][:5]) + data[24][5]
    out.append("I2 的 EX 在第 {} 拍，I3 在第 {} 拍；作废 {} 条；I5 第 {} 拍 IF、第 {} 拍 WB；"
               "损失 {} 拍，用时 {} ps。".format(
                   visited[1]["EX"][0], visited[2]["EX"][0], flushed,
                   visited[6]["IF"][0], visited[6]["WB"][0], stalls + flushed, cycles * period))
    size_mib, _, radix, exponent, ghz, interrupt_bytes, service, chunk_kib, setup, finish, bus_bits, mhz = data[25]
    size, cpu_hz = size_mib * radix ** exponent, ghz * 10 ** 9
    irqs = (size + interrupt_bytes - 1) // interrupt_bytes
    chunk = chunk_kib * 1024
    chunks = (size + chunk - 1) // chunk
    irq_ms = ratio_text(irqs * service * 1000, cpu_hz)
    dma_cpu_ms = ratio_text(chunks * (setup + finish) * 1000, cpu_hz)
    bus_ms = ratio_text(size * 1000, (bus_bits // 8) * mhz * 1000000)
    out.append("甲 {} 次、{} ms；乙 {} 块、{} ms；理想总线时间 {} ms。".format(
        irqs, irq_ms, chunks, dma_cpu_ms, bus_ms))
    return out


def os_answers(prompts):
    """Simulate the workloads in OS questions 1–20, returning option text or a full result."""
    from collections import deque
    from itertools import product

    # Guard the rules and units that select the model. Read numeric workloads from
    # the stem when their value is used as data, including tables and address traces.
    cases = [
        ("最初在用户态", "一次立即成功返回的系统调用", "一次外部中断", "返回该进程的用户态", "没有嵌套事件"),
        ("一开始正运行", "时间片到、甲再次获调度", "甲发起必须等待的读盘、读盘完成、甲再次获调度", "进入"),
        ("单核", "忽略切换开销", "A、B、C", "单位 ms", "SRTF", "完成次序"),
        ("2 ms 到达", "3 ms CPU", "11 ms 完成", "带权周转"),
        ("Q0、Q1、Q2 优先级递减", "最高的非空队", "新进程进 Q0", "整片用完还没结束就降一级", "Q2 按先来先服务", "A 在 Q2"),
        ("有符号计数信号量", "各申请一次", "没有其他操作", "唤醒后从已成功的 P 后继续"),
        ("0 至 4 号", "左叉是", r"(i+1)\bmod 5", "至多 4 人", "0、1、2、3 号各已拿到左叉", "都还没拿右叉"),
        ("两类资源", "P0、P1、P2", "做完各自还需要", "按银行家算法", "先满足谁"),
        ("按地址从低到高", "1、2、3号", "最佳适应", "保留原编号", "两次之间不释放"),
        ("按字节编址", "虚拟页", "物理页框", "十进制逻辑地址", "十进制物理地址"),
        ("30 位虚拟字节地址", "每页 1 KiB", "每张二级表恰放满一页", "页表项 4 B", "一级表大小不限于一页", "一级索引、二级索引、页内偏移"),
        ("一级页表", "TLB 串行查找耗 4 ns", "访内存一次耗 40 ns", "命中率为四分之三", "所有页均驻留", "无数据 Cache"),
        ("两个初始空框", "比较 FIFO 和 LRU", "首次填空框也计缺页"),
        ("普通文件最初只有名字", "硬链接", "软链接", "保存路径", "删除名字", "没有再建同名文件"),
        ("转/分", "随机到达", "平均寻道", "B/s", "忽略排队与控制器开销"),
        ("单核", "RR 时间片", "忽略切换开销", "到达者进队尾", "先入新到者，再入用完片者", "按 A、B、C 序", "平均带权周转"),
        ("可反复使用的有界缓冲区", "入队前必须先预订一个真实空位", "放入后发一张可取货票",
         "出队前必须先预订一件已有的货", "取走后归还一张空位票", "票不能多于实际空位",
         "票不能多于柜中实物", "两个生产者各放一件", "一个消费者取两次", "每次 P、V 原子执行",
         "P(empty)", "P(full)", "V(empty)", "V(full)", "不会读空"),
        ("三种资源次序固定", "当前可完成者中编号最小", "已分配 Allocation", "最大声明 Max",
         "原状态的安全序列", "回到题首原状态", "P0 新申请"),
        ("按字节编址", "开始都空", "空框先用小号", "满时按 LRU", "每次缺页均能成功调入", "淘汰的虚拟页号顺序"),
        ("块号占", "全部可用", "文件长度字段足够", "首字节为 0", "均从 0 编号",
         "初向大号", "SCAN 抵达物理端点才转向", "空返", "路程全计", "服务完最后一项即停"),
    ]
    require_inputs(prompts, cases, "操作系统")
    texts = [re.sub(r"\s+", "", stem.replace("**", "").replace(chr(96), "")) for stem in prompts]

    def fields(number, pattern):
        match = re.search(pattern, texts[number - 1])
        if not match:
            raise ValueError("OS question {}: cannot read {}".format(number, pattern))
        return match.groups()

    def numbers(raw, separator=","):
        return tuple(int(n) for n in raw.split(separator))

    def job_table(number):
        rows = re.findall(r"([A-Z])在(\d+)ms(?:到达|来)需(\d+)ms", texts[number - 1])
        if not rows or len({p for p, _, _ in rows}) != len(rows):
            raise ValueError("OS question {}: invalid process table".format(number))
        return {p: (int(a), int(b)) for p, a, b in rows}

    def vector(values):
        return "(" + ",".join(map(str, values)) + ")"

    def latex_fraction(value):
        if value.denominator == 1:
            return str(value.numerator)
        return r"\dfrac{%d}{%d}" % (value.numerator, value.denominator)

    results = []

    # 1–2: follow transitions from the given initial state and count actual changes.
    handlers = {"syscall": "kernel", "timer": "kernel", "return": "user"}
    modes = ["user"]
    for event in ("syscall", "return", "timer", "return"):
        modes.append(handlers[event])
    results.append("{} 次".format(sum(a != b for a, b in zip(modes, modes[1:]))))

    lifecycle = {("run", "expire"): "ready", ("ready", "dispatch"): "run",
                 ("run", "read_pending"): "blocked", ("blocked", "io_done"): "ready"}
    state = "run"
    visits = []
    for event in ("expire", "dispatch", "read_pending", "io_done", "dispatch"):
        state = lifecycle[state, event]
        visits.append(state)
    results.append("{} 次".format(visits.count("ready")))

    # 3: reconsider the shortest remaining time at each integer clock tick.
    schedule = re.findall(r"\((\d+),(\d+)\)", texts[2])
    if len(schedule) != 3:
        raise ValueError("OS question 3: require three (arrival, burst) pairs")
    arrivals = {p: int(a) for p, (a, b) in zip("ABC", schedule)}
    remaining = {p: int(b) for p, (a, b) in zip("ABC", schedule)}
    completed = []
    for now in range(max(arrivals.values()) + sum(remaining.values())):
        ready = [p for p in remaining if remaining[p] and arrivals[p] <= now]
        if not ready:
            continue
        chosen = min(ready, key=lambda p: (remaining[p], arrivals[p], p))
        remaining[chosen] -= 1
        if remaining[chosen] == 0:
            completed.append(chosen)
    results.append(" → ".join(completed))

    # 4: normalised turnaround is elapsed time divided by the process's own burst.
    arrival, burst, finish = 2, 3, 11
    results.append(str(Fraction(finish - arrival, burst)))

    # 5: simulate three feedback queues, preserving the consumed quantum on preemption.
    jobs = job_table(5)
    if set(jobs) != {"A", "B"}:
        raise ValueError("OS question 5: A and B workloads required")
    levels = [deque() for _ in range(3)]
    first, second = fields(5, r"时间片分别是(\d+)、(\d+)ms")
    quanta = (int(first), int(second), None)
    remaining = {p: duration for p, (_, duration) in jobs.items()}
    slice_used = {p: 0 for p in jobs}
    history = []
    for now in range(max(a for a, b in jobs.values()) + sum(remaining.values())):
        for p, (arrival, _) in jobs.items():
            if arrival == now:
                levels[0].append(p)
        if not any(levels):
            continue
        level = next(i for i, queue in enumerate(levels) if queue)
        process = levels[level][0]
        history.append((process, level))
        remaining[process] -= 1
        slice_used[process] += 1
        if not remaining[process]:
            levels[level].popleft()
        elif quanta[level] is not None and slice_used[process] == quanta[level]:
            levels[level + 1].append(levels[level].popleft())
            slice_used[process] = 0
    results.append("{} ms".format(history.count(("A", 2))))

    # 6: signed counting semaphore, including the waiter released by V.
    count = int(fields(6, r"初始为(\d+)")[0])
    order = fields(6, r"按([^。]+)的顺序发生")[0].split("、")
    waiters = deque()
    for call in order:
        if not re.fullmatch(r"[甲乙丙丁][PV]", call):
            raise ValueError("OS question 6: invalid semaphore event " + call)
        person, operation = call
        if operation == "P":
            count -= 1
            if count < 0:
                waiters.append(person)
        else:
            count += 1
            if count <= 0:
                waiters.popleft()
    results.append("值 {}，等待 {} 个".format(count, len(waiters)))

    # 7–9: derive free forks, eligible processes and smallest fitting holes.
    forks = 5
    diners = tuple(range(4))
    free_forks = set(range(forks)) - set(diners)
    can_eat = [i for i in diners if (i + 1) % forks in free_forks]
    check_model(len(can_eat) == 1, "the philosopher example needs one eligible seat")
    results.append("{} 号".format(can_eat[0]))

    def fits(demand, stock):
        return all(need <= have for need, have in zip(demand, stock))

    stock_and_needs = [numbers(row) for row in re.findall(r"\((\d+,\d+)\)", texts[7])]
    if len(stock_and_needs) != 4:
        raise ValueError("OS question 8: require stock and three need vectors")
    available, needs = stock_and_needs[0], stock_and_needs[1:]
    eligible = [i for i, need in enumerate(needs) if fits(need, available)]
    check_model(len(eligible) == 1, "the banker example needs one eligible process")
    results.append("P{}".format(eligible[0]))

    holes = list(numbers(fields(9, r"空闲区大小为([\d、]+)KiB")[0], "、"))
    requests = numbers(fields(9, r"依次申请([\d、]+)KiB")[0], "、")
    choices = []
    for request in requests:
        hole = min((i for i, size in enumerate(holes) if size >= request),
                   key=lambda i: (holes[i], i))
        holes[hole] -= request
        choices.append("{} 号".format(hole + 1))
    results.append("、".join(choices))

    # 10–12: byte translation, field widths, and exact weighted latency.
    page_size = int(fields(10, r"每页(\d+)B")[0])
    vp, frame = fields(10, r"虚拟页(\d+)当前在物理页框(\d+)")
    table = {int(vp): int(frame)}
    virtual = int(fields(10, r"十进制逻辑地址(\d+)")[0])
    page, offset = divmod(virtual, page_size)
    results.append("{} B".format(table[page] * page_size + offset))

    address_bits, page_bytes, entry_bytes = 30, 1024, 4
    offset_width = page_bytes.bit_length() - 1
    leaf_width = (page_bytes // entry_bytes).bit_length() - 1
    results.append("{} 位、{} 位、{} 位".format(
        address_bits - leaf_width - offset_width, leaf_width, offset_width))

    tlb, ram, hit = 4, 40, Fraction(3, 4)
    results.append("{} ns".format(hit * (tlb + ram) + (1 - hit) * (tlb + 2 * ram)))

    # 13: the list's front is either oldest admission or least recent reference.
    def page_faults(references, capacity, refresh):
        cache = []
        faults = 0
        for page in references:
            if page not in cache:
                faults += 1
                if len(cache) == capacity:
                    cache.pop(0)
                cache.append(page)
            elif refresh:
                cache.remove(page)
                cache.append(page)
        return faults

    references = numbers(fields(13, r"访问页号依次为([\d、]+)")[0], "、")
    results.append("FIFO {} 次，LRU {} 次".format(
        page_faults(references, 2, False), page_faults(references, 2, True)))

    # 14: directory entries for a hard link and a symlink have different targets.
    original = ("inode", 8)
    initial_name = fields(14, r"最初只有名字([a-z]+)")[0]
    hard = fields(14, r"再建硬链接([a-z]+)")[0]
    soft = fields(14, r"又建软链接([a-z]+)")[0]
    target = fields(14, r"保存路径([a-z]+)")[0]
    removed = fields(14, r"删除名字([a-z]+)")[0]
    asked = fields(14, r"通过([a-z]+)打开目标")[0]
    directory = {initial_name: original}
    directory[hard] = original
    directory[soft] = ("symlink", target)
    del directory[removed]
    link_count = sum(target == original for target in directory.values())
    follows = directory[asked][1] in directory
    results.append("计数 {}，打开{}".format(link_count, "成功" if follows else "失败"))

    # 15: all components in milliseconds, using exact rational arithmetic.
    rpm = int(fields(15, r"机械盘(\d+)转/分")[0])
    seek_ms = int(fields(15, r"平均寻道为(\d+)ms")[0])
    rate = int(fields(15, r"传输率为(\d+)B/s")[0])
    byte_count = int(fields(15, r"一次读(\d+)B")[0])
    rotation = Fraction(60000, 2 * rpm)
    transfer = Fraction(1000 * byte_count, rate)
    results.append("{} ms".format(seek_ms + rotation + transfer))

    # 16: simulate the ready queue. Enqueue new arrivals before a preempted job.
    records = job_table(16)
    if set(records) != set("ABC"):
        raise ValueError("OS question 16: A, B, C workloads required")
    pending = deque(sorted(records, key=lambda p: (records[p][0], p)))
    remaining = {p: duration for p, (_, duration) in records.items()}
    ready = deque()
    segments, finishes = [], {}
    now, quantum = 0, int(fields(16, r"RR时间片(\d+)ms")[0])
    if quantum <= 0:
        raise ValueError("OS question 16: time slice must be positive")
    while pending or ready:
        if not ready:
            now = max(now, records[pending[0]][0])
        while pending and records[pending[0]][0] <= now:
            ready.append(pending.popleft())
        p = ready.popleft()
        step = min(quantum, remaining[p])
        segments.append("{}–{} {}".format(now, now + step, p))
        now += step
        remaining[p] -= step
        while pending and records[pending[0]][0] <= now:
            ready.append(pending.popleft())
        if remaining[p]:
            ready.append(p)
        else:
            finishes[p] = now
    order = sorted(records)
    turnaround = [finishes[p] - records[p][0] for p in order]
    average = Fraction(sum(turnaround), len(records))
    weighted = sum(Fraction(t, records[p][1]) for p, t in zip(order, turnaround)) / len(records)
    results.append("，".join(segments) + "。周转 {} ms，平均 ${}$ ms，平均带权 ${}$。".format(
        vector(turnaround), latex_fraction(average), latex_fraction(weighted)))

    # 17: synthesise the four calls. Explore every runnable instruction in every
    # reachable state for both producers and the two consecutive consume operations.
    # A waiting P stays at its PC until a permit is available (nonnegative model).
    capacity = int(fields(17, r"容量(\d+)的空队列")[0])
    skeleton = re.findall(r"[①②③④]|[PV]\(mutex\)|从队尾放入|从队头取出", texts[16])
    operations = ["①", "③", "P(mutex)", "P(mutex)", "从队尾放入", "从队头取出",
                  "V(mutex)", "V(mutex)", "②", "④"]
    if skeleton != operations:
        raise ValueError("OS question 17: mutex, enqueue, dequeue or blank order changed")
    initial = (capacity, 0, 1)
    empty, full, mutex = range(3)

    def explore_buffer(calls):
        before_put, after_put, before_get, after_get = calls
        put = (before_put, ("P", mutex), ("put", None), ("V", mutex), after_put)
        get = (before_get, ("P", mutex), ("get", None), ("V", mutex), after_get)
        programs = (put, put, get + get)
        start = ((0, 0, 0), initial, 0)
        frontier, seen = [start], {start}
        terminals, peak = set(), 0
        while frontier:
            pcs, tickets, stored = frontier.pop()
            if all(pos == len(program) for pos, program in zip(pcs, programs)):
                terminals.add((tickets, stored))
                continue
            advanced = False
            for thread, program in enumerate(programs):
                pos = pcs[thread]
                if pos == len(program):
                    continue
                op, resource = program[pos]
                if op == "P" and tickets[resource] == 0:
                    continue
                advanced = True
                balances = list(tickets)
                occupied = stored
                if op == "P":
                    balances[resource] -= 1
                elif op == "V":
                    balances[resource] += 1
                else:
                    occupied += 1 if op == "put" else -1
                    if not 0 <= occupied <= capacity:
                        return None
                if balances[empty] > capacity - occupied or balances[full] > occupied:
                    return None  # tokens may only promise a real free slot or stored item
                peak = max(peak, occupied)
                next_pcs = list(pcs)
                next_pcs[thread] += 1
                successor = (tuple(next_pcs), tuple(balances), occupied)
                if successor not in seen:
                    seen.add(successor)
                    frontier.append(successor)
            if not advanced:
                return None
        if terminals == {(initial, 0)} and peak == min(capacity, 2):
            return peak, next(iter(terminals))[0]
        return None

    valid = []
    permitted_calls = tuple(product(("P", "V"), (empty, full)))
    for calls in product(permitted_calls, repeat=4):
        trace = explore_buffer(calls)
        if trace is not None:
            valid.append((calls, trace))
    check_model(len(valid) == 1, "the bounded buffer blanks need a unique safe assignment")
    calls, (peak, final_balances) = valid[0]
    named_calls = ["{} {}({})".format(number, op, ("empty", "full")[resource])
                   for number, (op, resource) in zip("①②③④", calls)]
    results.append("初值 {}，{}，最大占用 {}，终态 {}。".format(
        vector(initial), "，".join(named_calls), peak, vector(final_balances)))

    # 18: compute Need from the question's raw holdings and claims; repeat with a trial loan.
    rows = re.findall(r"\|P(\d+)\|\(([\d,]+)\)\|\(([\d,]+)\)\|", texts[17])
    if [i for i, held, limit in rows] != list("0123"):
        raise ValueError("OS question 18: expect one allocation and maximum row per process")
    alloc = [numbers(held) for i, held, limit in rows]
    maximum = [numbers(limit) for i, held, limit in rows]
    available = numbers(fields(18, r"当前余量\(([\d,]+)\)")[0])

    def subtract(left, right):
        return tuple(a - b for a, b in zip(left, right))

    def safety_sequence(stock, holdings):
        need = [subtract(limit, held) for limit, held in zip(maximum, holdings)]
        work = stock
        sequence = []
        while len(sequence) < len(holdings):
            eligible = [i for i, row in enumerate(need) if i not in sequence and fits(row, work)]
            if not eligible:
                break
            p = min(eligible)
            work = tuple(a + b for a, b in zip(work, holdings[p]))
            sequence.append(p)
        return need, sequence

    needs, safe = safety_sequence(available, alloc)
    check_model(len(safe) == len(alloc), "the starting loan state has no complete safe sequence")
    request = numbers(fields(18, r"P0新申请\(([\d,]+)\)")[0])
    check_model(fits(request, needs[0]) and fits(request, available), "request exceeds declared need or availability")
    trial_stock = subtract(available, request)
    trial_alloc = list(alloc)
    trial_alloc[0] = tuple(a + b for a, b in zip(alloc[0], request))
    _, trial_seq = safety_sequence(trial_stock, trial_alloc)
    decision = "批准" if len(trial_seq) == len(alloc) else "暂不批准"
    progress = "无人可先完成" if not trial_seq else "可先完成 " + str(trial_seq[0])
    results.append("Need {}，安全序列 {}，试分配余量 {}，{}，{}。".format(
        "、".join(vector(n) for n in needs), "→".join("P{}".format(p) for p in safe),
        vector(trial_stock), progress, decision))

    # 19: a page fault assigns a free frame or reuses the victim's physical frame.
    page_size = int(fields(19, r"页大(\d+)B")[0])
    free = sorted(numbers(fields(19, r"仅可用框([\d、]+)")[0], "、"))
    raw_addresses = fields(19, r"地址依次为(0x[0-9A-Fa-f]+(?:、0x[0-9A-Fa-f]+)*)")[0]
    virtuals = [int(addr, 16) for addr in raw_addresses.split("、")]
    resident, used_at, addresses, victims = {}, {}, [], []
    misses = 0
    for tick, virtual in enumerate(virtuals):
        page, offset = divmod(virtual, page_size)
        if page not in resident:
            misses += 1
            if free:
                frame = free.pop(0)
            else:
                victim = min(resident, key=used_at.get)
                victims.append(victim)
                frame = resident.pop(victim)
            resident[page] = frame
        used_at[page] = tick
        addresses.append("0x{:04X}".format(resident[page] * page_size + offset))
    results.append("{}，缺页 {} 次，淘汰页 {}。".format(
        "、".join(addresses), misses, "→".join(map(str, victims))))

    # 20: indexed file capacity and offset, followed by a separate disk queue.
    block_size = int(fields(20, r"每块(\d+)KiB")[0]) * 1024
    pointer_size = int(fields(20, r"块号占(\d+)B")[0])
    direct, singles, doubles = map(int, fields(20, r"有(\d+)个直接、(\d+)个一级、(\d+)个二级间接指针"))
    fanout = block_size // pointer_size
    max_bytes = (direct + singles * fanout + doubles * fanout ** 2) * block_size
    offset = int(fields(20, r"文件偏移(\d+)B")[0])
    logical, within = divmod(offset, block_size)
    relative = logical - direct - singles * fanout
    if not (0 <= relative < doubles * fanout ** 2):
        raise ValueError("OS question 20: requested offset is outside double-indirect area")
    outer, inner = divmod(relative % (fanout ** 2), fanout)
    start = int(fields(20, r"磁头在(\d+)")[0])
    low, high = map(int, fields(20, r"柱面范围(\d+)至(\d+)"))
    requests = numbers(fields(20, r"柱面为([\d、]+)")[0], "、")
    wrap_from, wrap_to = map(int, fields(20, r"C-SCAN从(\d+)空返(\d+)"))
    if (wrap_from, wrap_to) != (high, low):
        raise ValueError("OS question 20: C-SCAN wrap disagrees with cylinder range")
    upward = sorted(c for c in requests if c >= start)
    left = sorted(c for c in requests if c < start)
    scan = [start] + upward + [high] + list(reversed(left))
    circular = [start] + upward + [high, low] + left

    def path_report(path):
        distance = sum(abs(a - b) for a, b in zip(path, path[1:]))
        return "{}，共 {} 柱面".format("→".join(map(str, path)), distance)

    results.append("最大 {} B，外层 {}、内层 {}、块内 {} B。SCAN {}。C-SCAN {}。".format(
        max_bytes, outer, inner, within, path_report(scan), path_report(circular)))
    return results


def net_answers(prompts):
    """Solve the network exercises via CRC arithmetic, packet timings and prefix matching."""
    from ipaddress import IPv4Address, IPv4Network, collapse_addresses
    from math import log2

    def join(items, sep="，"):
        return sep.join(map(str, items))

    def send_ms(octets, megabits_per_second):
        return Fraction(octets * 8, megabits_per_second * 1000)

    def crc(word, generator):
        # Shift in one bit at a time, cancelling the leading term whenever it reaches
        # the generator's degree. Unlike polynomial long division on paper this
        # never stores the full dividend.
        remainder = 0
        leading_term = 1 << (len(generator) - 1)
        for bit in word:
            remainder = (remainder << 1) | int(bit)
            if remainder & leading_term:
                remainder ^= int(generator, 2)
        return format(remainder, "0{}b".format(len(generator) - 1))

    def checkbits(payload, generator):
        return crc(payload + "0" * (len(generator) - 1), generator)

    def route(target, routes):
        destination = IPv4Address(target)
        matches = []
        for prefix, next_hop in routes:
            network = IPv4Network(prefix)
            if destination in network:
                matches.append((network.prefixlen, next_hop))
        return max(matches)[1]

    def ack_after(sequence, payload=0, syn=False, fin=False):
        return (sequence + payload + int(syn) + int(fin)) % (1 << 32)

    def loss_window(flight, event):
        threshold = max(flight // 2, 2)
        if event == "timeout":
            return threshold, 1
        return threshold, threshold + 3

    facts = [
        ("分组", "链路", "一次处理", "排队", "末位到达"),
        ("单向链路", "单程传播", "在途多少字节"),
        ("每码元", "线性值", "奈奎斯特与香农"),
        ("最高位在左", "无初始异或或末尾翻转"),
        ("GBN的接收窗口为1", "SR的收发窗口等大"),
        ("半双工", "最远单程", "CSMA/CD"),
        ("空转发表", "1、2、4在VLAN10", "3在VLAN20", "第三帧"),
        ("第二片紧接第一片", "片偏移字段"),
        ("普通广播子网", "广播地址", "可分配给主机"),
        ("转发表", "目的"),
        ("RIP", "尚无到网络N的条目"),
        ("rwnd=", "cwnd=", "已发送未确认"),
        ("按序收齐", "FIN置1"),
        ("无流水线", "各请求串行", "一份HTML及三张图", "初始无TCP连接", "忽略处理、对象传输和关闭时间"),
        ("先用DNS", "再用SMTP", "用POP3收信", "服务器之间投递"),
        ("0ms开始背靠背发送两个", "必须收齐整包", "无其他流量和处理开销"),
        ("最高位在左", "初值零、无反转、无末异或", "只翻转最右一位", "半双工"),
        ("原始未分片", "DF=0", "非末片尽量装满", "若设DF=1"),
        ("从小到大等分为四个", "第三个的前缀", "将前两个子网精准合成", "第三子网指向R2", "默认指向R0"),
        ("无握手载荷", "经典Reno", "逐轮发满", "三个重复ACK", "无额外重复ACK", "超时"),
    ]
    require_inputs(prompts, facts, "Networks")
    answers = []
    size, rate, distance, speed, processing, waiting = prompt_values(
        prompts, 1, r"(\d+)B.*?(\d+)Mb/s.*?长(\d+)km.*?走(\d+)km.*?处理([\d.]+)ms.*?排队([\d.]+)ms", Fraction)
    delay_ms = send_ms(size, rate) + 1000 * distance / speed + processing + waiting
    answers.append("{} ms".format(delay_ms))                       # 1
    rate, prop_ms = prompt_values(prompts, 2, r"速率(\d+)Mb/s.*?时延([\d.]+)ms", Fraction)
    in_flight_bits = rate * 1000 * prop_ms
    answers.append("{} B".format(in_flight_bits / 8))              # 2
    bandwidth, levels, ratio = prompt_values(prompts, 3, r"带宽(\d+)Hz.*?允许(\d+)个状态.*?=(\d+)\$")
    nyquist = 2 * bandwidth * log2(levels)
    shannon = bandwidth * log2(1 + ratio)
    answers.append("{:g} kb/s".format(min(nyquist, shannon) / 1000))  # 3
    data, polynomial = prompt_values(prompts, 4, r"数据([01]+).*?位串([01]+)", str)
    answers.append(checkbits(data, polynomial))                      # 4
    sequence_bits, = prompt_values(prompts, 5, r"使用(\d+)位")
    sequence_space = 1 << sequence_bits
    answers.append(join((sequence_space - 1, sequence_space // 2)))  # 5
    rate, prop_us = prompt_values(prompts, 6, r"速率(\d+)Mb/s.*?时延([\d.]+)微秒", Fraction)
    min_bits = rate * 2 * prop_us
    answers.append("{} B".format(min_bits / 8))                    # 6

    vlan = {1: 10, 2: 10, 3: 20, 4: 10}
    forwarding = {}
    frames = re.findall(r"端口(\d+)收([A-Z])→([A-Z])", compact_prompt(prompts[6]))
    if len(frames) != 3:
        raise PackError("Networks Q7: expected three ingress frames")
    for port, source, destination in frames:
        entry = int(port)
        domain = vlan[entry]
        forwarding[domain, source] = entry
        known = forwarding.get((domain, destination))
        egress = [p for p in vlan if p != entry and vlan[p] == domain
                  and (known is None or known == p)]
    answers.append("仅端口 {}".format(join(egress)))                 # 7
    payload, = prompt_values(prompts, 8, r"原数据的前(\d+)B")
    if payload % 8:
        raise PackError("Networks Q8: non-final payload must be a multiple of eight")
    answers.append(str(payload // 8))                                  # 8
    cidr, = prompt_values(prompts, 9, r"地址为([\d.]+/\d+)", str)
    subnet = IPv4Network(cidr, strict=False)
    answers.append(join([subnet.broadcast_address, subnet.num_addresses - 2]))  # 9
    entries = re.findall(r"([\d.]+/\d+)→(口\d+)", compact_prompt(prompts[9]))
    address, = prompt_values(prompts, 10, r"目的([\d.]+)", str)
    answers.append(route(address, entries))                  # 10
    left, right, cost = prompt_values(prompts, 11, r"距离为(\d+)跳.*?乙称为(\d+)跳.*?代价为(\d+)")
    candidates = [min(16, reported + cost) for reported in (left, right)]
    answers.append("{} 跳".format(min(candidates)))                 # 11
    rwnd, cwnd, mss, flight = prompt_values(
        prompts, 12, r"rwnd=(\d+)B.*?cwnd=(\d+)MSS.*?MSS为(\d+)B.*?未确认(\d+)B")
    answers.append("{} B".format(max(0, min(rwnd, cwnd * mss) - flight)))  # 12
    waiting_for, seq, size = prompt_values(prompts, 13, r"字节号(\d+).*?seq=(\d+).*?携带(\d+)B")
    answers.append(str(ack_after(seq, size, fin=True) if seq == waiting_for else waiting_for))               # 13
    objects = ["html", "image1", "image2", "image3"]
    dns_ms, web_rtt = prompt_values(prompts, 14, r"DNS共耗(\d+)ms.*?RTT为(\d+)ms")
    answers.append("{} ms".format(dns_ms + web_rtt + sum(web_rtt for _ in objects)))  # 14
    services = {"domain": 53, "smtp": 25, "pop3": 110, "http": 80, "ftp": 21}
    actions = ["domain", "smtp", "pop3"]
    answers.append(join(services[service] for service in actions))  # 15, IANA ports

    source_idle, relay_idle = 0, 0
    deliveries, waits = [], []
    packet_bytes, r1, p1, r2, p2 = prompt_values(
        prompts, 16, r"各(\d+)B.*?链路(\d+)Mb/s.*?传播(\d+)ms.*?第二条(\d+)Mb/s.*?传播(\d+)ms")
    for _ in range(2):
        source_idle += send_ms(packet_bytes, r1)
        arrived = source_idle + p1
        start = max(arrived, relay_idle)
        waits.append(start - arrived)
        relay_idle = start + send_ms(packet_bytes, r2)
        deliveries.append(relay_idle + p2)
    answers.append("第一包 {} ms；第二包 {} ms；第二包等 {} ms".format(
        deliveries[0], deliveries[1], waits[1]))                    # 16

    data, generator = prompt_values(prompts, 17, r"数据([01]+).*?生成式([01]+)", str)
    remainder = checkbits(data, generator)
    frame = data + remainder
    if int(crc(frame, generator), 2) != 0:
        raise ValueError("constructed CRC codeword has a nonzero remainder")
    corrupted = frame[:-1] + str(1 - int(frame[-1]))
    rate, prop_us = prompt_values(prompts, 17, r"速率(\d+)Mb/s.*?时延([\d.]+)微秒", Fraction)
    slot_us = 2 * prop_us
    min_bytes = rate * slot_us / 8
    answers.append("余数 {}；码字 {}；接收余数 {}；争用期 {:g} 微秒；最短帧 {} B".format(
        remainder, frame, crc(corrupted, generator), float(slot_us), min_bytes))  # 17

    def fragments(total, header, mtu, dont_fragment=False):
        if not 0 < header < total or mtu <= header or (total > mtu and mtu - header < 8):
            raise ValueError("invalid IPv4 fragment dimensions")
        if total > mtu and dont_fragment:
            return []
        capacity = (mtu - header) // 8 * 8
        offset = 0
        remaining = total - header
        chunks = []
        while remaining:
            size = remaining if remaining + header <= mtu else capacity
            chunks.append((size, header + size, int(size < remaining), offset // 8))
            remaining -= size
            offset += size
        return chunks

    length, mtu, header = prompt_values(prompts, 18, r"总长(\d+)B.*?MTU=(\d+)B.*?首部均为(\d+)B")
    raw = length, header, mtu
    parts = ["({})".format(join(fields, ",")) for fields in fragments(*raw)]
    effect = "不能分片" if not fragments(*raw, dont_fragment=True) else "可以分片"
    answers.append("{}；DF=1 时{}".format(join(parts), effect))     # 18

    parent, more_specific, hop, destination = prompt_values(
        prompts, 19, r"将([\d.]+/\d+).*?指向R2,([\d.]+/\d+)指向(R\d+).*?到([\d.]+)", str)
    nets = list(IPv4Network(parent).subnets(prefixlen_diff=2))
    third = nets[2]
    aggregate, = collapse_addresses(nets[:2])
    hops = [(str(third), "R2"), (more_specific, hop), ("0.0.0.0/0", "R0")]
    answers.append("{}；{} 至 {}；{} 台；{}；{}".format(
        third, third.network_address + 1, third.broadcast_address - 1,
        third.num_addresses - 2, aggregate, route(destination, hops)))  # 19

    client, server, size = prompt_values(prompts, 20, r"初始序号为(\d+)和(\d+).*?客户立即发(\d+)B")
    first, threshold0, target, dup_flight, timeout_flight = prompt_values(
        prompts, 20, r"初始cwnd=(\d+),门限(\d+).*?首次达到(\d+).*?在途恰为(\d+)时.*?在途恰为(\d+)时超时")
    next_client = ack_after(client, syn=True)
    next_server = ack_after(server, syn=True)
    segments = [(client, "-"), (server, next_client), (next_client, next_server)]
    if not 1 <= first <= target or threshold0 < 1:
        raise PackError("Networks Q20: initial window and threshold must be positive")
    rounds, initial_threshold = [first], threshold0
    while rounds[-1] < target:
        window = rounds[-1]
        rounds.append(min(2 * window, initial_threshold)
                      if window < initial_threshold else window + 1)
    threshold, temporary = loss_window(dup_flight, "duplicates")
    recovered = threshold
    answers.append("握手 {}；数据确认 {}；轮首 {}；快恢复 {}；超时 {}".format(
        join("({},{})".format(*segment) for segment in segments),
        ack_after(next_client, size), join(rounds), join((threshold, temporary, recovered)),
        join(loss_window(timeout_flight, "timeout"))))                       # 20
    return answers


def main(root=ROOT):
    root = Path(root)
    lecture_dir, practice_dir, exam_dir = root / LECTURE_DIR, root / PRACTICE_DIR, root / EXAM_DIR
    check_inventory(lecture_dir, [entry[0] for entry in LECTURES])
    check_inventory(practice_dir, [entry[0] for entry in PRACTICE])
    check_inventory(exam_dir, [DIAGNOSTIC] + [name for pair in MOCKS for name in pair])
    docs, stems, targets = [], [], {}
    for filename, prefix, subject, required_count in LECTURES:
        doc = scan_document(lecture_dir / filename)
        for key, anchor in check_lecture(doc, prefix, subject, required_count):
            if key in targets:
                fail(doc.path, 1, "讲义小节 ID 重复：" + key)
            targets[key] = (doc.path.resolve(), anchor)
        docs.append(doc)

    levels = []
    solvers = (warm_answers, ds_answers, co_answers, os_answers, net_answers)
    for (filename, _, count, choice_count), solve in zip(PRACTICE, solvers):
        doc = scan_document(practice_dir / filename)
        levels.append(check_practice(doc, count, choice_count, solve, targets, stems))
        docs.append(doc)
    diag = scan_document(exam_dir / DIAGNOSTIC)
    diag_count = check_diagnostic(diag, targets, stems)
    docs.append(diag)
    exams, algorithms, papers = [], [], []
    for version, ((filename, solution), solve) in enumerate(zip(MOCKS, (mock_one_answers, mock_two_answers)), 1):
        paper, review = scan_document(exam_dir / filename), scan_document(exam_dir / solution)
        count, totals, algorithm = check_mock(paper, review, solve, targets, stems, version)
        exams.append((count, totals))
        algorithms.append(algorithm)
        papers.append(paper)
        docs.extend([paper, review])

    exam_links = set()
    for doc in docs:
        for n, line in enumerate(doc.visible, 1):
            found = lecture_refs(doc, n, line, targets)
            if doc.path.parent == exam_dir:
                exam_links.update(found)
    unique = unique_prompts(stems)
    total = sum(levels) + diag_count + sum(count for count, _ in exams)
    check_model((len(docs), len(targets), unique, total) == (17, 78, 224, 224), "408 资料包总数不符")
    formulas = [formula for doc in docs for formula in doc.math]
    blocks = [block for doc in docs for block in doc.code]
    languages = Counter(block.language for block in blocks)
    check_katex(formulas, root)
    compiler = c_compiler()
    backend = check_c([block for block in blocks if block.language == "c"], compiler)
    span_count, tree_count = run_exam_algorithms(algorithms, compiler, papers)

    print("Validated {} UTF-8 Markdown files (7 lectures, 5 practice sets, 5 exam/solution files); no forbidden text or encoding damage.".format(len(docs)))
    print("Validated {} ordered four-step lecture sections with unique IDs and exact heading links.".format(len(targets)))
    print("Validated {} closed code fences ({} text, {} c) and {} KaTeX formulas ({} display); zero render errors.".format(
        len(blocks), languages["text"], languages["c"], len(formulas), sum(f.display for f in formulas)))
    print("C syntax checked {} standalone code blocks with {}.".format(languages["c"], backend))
    print("Executed both Q41 C implementations: {} array/threshold cases and {} binary trees matched Python oracles, including all printed examples.".format(
        span_count, tree_count))
    choices = sum(entry[3] for entry in PRACTICE)
    print("Practice: {} = {} problems; {} single-choice keys, {} written rubrics.".format(
        " + ".join(map(str, levels)), sum(levels), choices, sum(levels) - choices))
    print("Diagnostic: {}/20 problems, 100 points (foundations 40, DS 20, CO 15, OS 15, CN 10); four score bands.".format(diag_count))
    for version, (count, totals) in enumerate(exams, 1):
        print("Mock {}: {}/47 problems, {} points (DS {}, CO {}, OS {}, CN {}); 40 single-choice + 7 written.".format(
            version, count, sum(totals.values()), totals[DS], totals[CO], totals[OS], totals[NET]))
    print("Validated question numbering, options, solution links, quick keys and rubric totals; {} distinct question stems.".format(unique))
    print("Exam files link to {}/{} lecture sections.".format(len(exam_links), len(targets)))
    print("Verified {}/224 408 problems".format(total))


if __name__ == "__main__":
    try:
        main()
    except (OSError, PackError) as problem:
        print("408 validation failed: {}".format(problem), file=sys.stderr)
        sys.exit(1)
