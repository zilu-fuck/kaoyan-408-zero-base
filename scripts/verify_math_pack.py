"""Validate the mathematics pack against independent SymPy calculations (tested with 1.1.1)."""
import ast
import math
import operator
import re
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import unquote

import sympy as sp

ROOT = Path(__file__).resolve().parent.parent
LECTURES = "01-数学-讲义与资料"
PRACTICE = "02-数学-分级习题与逐行详解"
EXAMS = "03-数学-成套试卷与保姆级解析"
GUIDE = "00-书单网课与避坑指南.md"
LECTURE_FILES = [
    "00-高中数学补漏急救包（高一到高三衔接）.md",
    "01-高等数学-傻瓜式核心讲义（上：极限导数与一元积分）.md",
    "02-高等数学-傻瓜式核心讲义（下：多元微积分与数一专属）.md",
    "03-线性代数-傻瓜式核心讲义.md",
    "04-概率论与数理统计-傻瓜式核心讲义（仅数一）.md",
    "05-考研数学终极必背公式急救手册.md",
]
STUDY_FILES = [
    "01-第0关-高中衔接热身题（30题+逐行详解）.md",
    "02-第1关-高等数学保姆级母题（30题+逐行详解）.md",
    "03-第2关-线性代数保姆级母题（20题+逐行详解）.md",
    "04-第3关-概率论保姆级母题（15题+逐行详解-数一）.md",
]
DIAG = EXAMS + "/01-入学摸底诊断卷（高一水准自测卷+评分诊断+详解）.md"
EXAM_BASE = [EXAMS + "/02-考研数学一-全真风格模拟卷", EXAMS + "/03-考研数学二-全真风格模拟卷"]
ENGLISH = {
    "04-英语-讲义与资料": [
        "00-英语语法从零重建（高一到考研一步到位）", "01-考研高频词汇记忆法与核心词表",
        "02-长难句切豆腐拆解大法（20句保姆级拆解）", "03-考研阅读理解-傻瓜式解题套路与避坑手册",
        "04-翻译-新题型-完形填空-抢分指南", "05-考研英语大小作文-傻瓜级万能模板与范文库"],
    "05-英语-分级习题与逐句详解": [
        "01-第0关-基础语法与简单句改造训练（30题+详解）", "02-第1关-考研长难句拆解与翻译专项（20句+详解）",
        "03-第2关-阅读理解核心题型精练（4篇20题+精翻详解）", "04-第3关-完形新题型与大小作文实战（含批改示范）"],
    "06-英语-成套试卷与保姆级解析": [
        "01-入学摸底诊断卷（高一水准英语自测卷+诊断+详解）", "02-考研英语一-全真风格模拟卷（100分完整卷）",
        "02-考研英语一-全真风格模拟卷-全文精翻与保姆级解析", "03-考研英语二-全真风格模拟卷（100分完整卷）",
        "03-考研英语二-全真风格模拟卷-全文精翻与保姆级解析"],
}
SIZES = {"H0": 30, "H1": 30, "L": 20, "P": 15, "D": 15, "M1": 22, "M2": 22}
TEACH = ("一句话人话版", "考试怎么考 & 分值权重", "核心公式/操作步骤（保姆流水线）", "傻瓜例题 + 避坑红线")
SOLVE = ("考点与难度", "人话翻译题目", "思路触发器", "一步不跳的完整演算", "傻瓜避坑提醒")
SCOPE = re.compile(r"【(?:数一/数二通用|仅数一)】")
JUMP = re.compile(r"显然|不难看出|易得|同理可得|读者自证|证明从略|(?:过程|计算|演算|解答|推导|此处|证明)(?:省略|从略|略去|略)|留作练习|留给读者|[（(]略[）)]")
OUTSIDE = re.compile(r"概率|随机变量|贝叶斯|正态分布|数理统计|协方差|最大似然|极大似然|条件分布|边缘分布|数学期望|期望方差|期望与方差|泊松分布|二项分布|"
                     r"三重积分|曲线积分|曲面积分|空间解析几何|空间直线|空间向量|"
                     r"斯托克斯|斯托克斯定理|高斯(?:积分)?公式|高斯散度定理|格林(?:公式|定理)|方向导数|散度|旋度|\\iiint\b|\\oint\b|"
                     r"级数|傅里叶|收敛半径|收敛域|【仅数一】")


class InvalidPack(Exception):
    pass


def require(condition, where, reason):
    if not condition:
        raise InvalidPack("{}: {}".format(where, reason))


def visible_lines(source, path):
    lines = []
    fence = None
    start = 0
    for n, line in enumerate(source.splitlines(), 1):
        if fence:
            if re.fullmatch(r" {0,3}" + re.escape(fence[0]) + "{%d,}[ \t]*" % len(fence), line):
                fence = None
            lines.append("")
            continue
        opening = re.match(r"^ {0,3}(\x60{3,}|~{3,})", line)
        if opening:
            fence = opening.group(1)
            start = n
            lines.append("")
        else:
            lines.append(line)
    require(not fence, path, "unclosed code fence on line {}".format(start))
    return lines


def escaped(text, pos):
    prev = pos - 1
    while prev >= 0 and text[prev] == "\\":
        prev -= 1
    return (pos - prev - 1) % 2 == 1


def formula(text, where):
    require(text.strip(), where, "empty math expression")
    depth = 0
    for i, char in enumerate(text):
        if char in "{}" and not escaped(text, i):
            depth += 1 if char == "{" else -1
            require(depth >= 0, where, "unmatched closing math brace")
    require(depth == 0, where, "unclosed math brace")
    environments = []
    for m in re.finditer(r"\\(begin|end)\s*\{([^{}]+)\}", text):
        if m.group(1) == "begin":
            environments.append(m.group(2))
        else:
            require(environments and environments.pop() == m.group(2), where,
                    "unmatched LaTeX environment end: " + m.group(2))
    require(not environments, where, "unclosed LaTeX environment")
    sizing = 0
    for marker in re.findall(r"\\(left|right)(?![a-zA-Z])", text):
        sizing += 1 if marker == "left" else -1
        require(sizing >= 0, where, "unmatched LaTeX right delimiter")
    require(sizing == 0, where, "unclosed LaTeX left delimiter")


def check_math(lines, path):
    block = None
    count = 0
    start = ""
    for n, line in enumerate(lines, 1):
        where = "{}:{}".format(path, n)
        if line.strip() == "$$":
            if block is None:
                block = []
                start = where
            else:
                formula("\n".join(block), start)
                block = None
                count += 1
            continue
        dollars = [i for i, ch in enumerate(line) if ch == "$" and not escaped(line, i)]
        if block is not None:
            require(not dollars, where, "nested math delimiter inside display math")
            block.append(line)
            continue
        require(all(b - a > 1 for a, b in zip(dollars, dollars[1:])), where,
                "display delimiters must each be on their own line")
        require(len(dollars) % 2 == 0, where, "unclosed inline math delimiter")
        for a, b in zip(dollars[::2], dollars[1::2]):
            formula(line[a+1:b], where)
            count += 1
    require(block is None, path, "unclosed display math at " + start)
    return count


def read_files(manifest):
    docs = {}
    formulas = 0
    for path, minimum in manifest.items():
        full = ROOT / path
        require(full.is_file(), path, "missing required document")
        try:
            source = full.read_bytes().decode("utf-8-sig", errors="strict")
        except UnicodeDecodeError as err:
            raise InvalidPack("{}: invalid UTF-8 at byte {}".format(path, err.start))
        require(len(source.strip()) >= minimum, path, "document shorter than {} characters".format(minimum))
        require(re.search(r"^#\s+\S", source, re.M), path, "missing document title")
        for n, line in enumerate(source.splitlines(), 1):
            marker = re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]|锟斤拷|烫烫烫|ï¿½|"
                               r"(?i:\bTODO\b|\bTBD\b|\bFIXME\b|lorem ipsum)|待补充|此处填入", line)
            if marker:
                raise InvalidPack("{}:{}: encoding/placeholder marker {}".format(path, n, marker.group()))
        lines = visible_lines(source, path)
        formulas += check_math(lines, path)
        docs[path] = "\n".join(lines)
    print("PASS {} UTF-8 documents, fenced code, {} math expressions and LaTeX delimiters".format(
        len(docs), formulas))
    return docs


def clean(text):
    return text.replace("**", "").strip()


def sections(text):
    lines = text.splitlines()
    matches = [(i, m) for i, line in enumerate(lines)
               for m in [re.match(r"^(#{1,3})\s+(.+?)\s*$", line)] if m]
    for j, (i, m) in enumerate(matches):
        end = matches[j+1][0] if j+1 < len(matches) else len(lines)
        yield len(m.group(1)), clean(m.group(2)), clean("\n".join(lines[i+1:end])), i+1


def fields(body, names, where):
    tokens = ["【" + name + "】" for name in names]
    positions = []
    for token in tokens:
        require(body.count(token) == 1, where, "expected exactly one " + token)
        positions.append(body.index(token))
    require(positions == sorted(positions), where, "required labels out of order")
    values = [body[pos+len(token):end].strip() for pos, token, end in
              zip(positions, tokens, positions[1:] + [len(body)])]
    require(all(values), where, "empty required section")
    return values


def check_lectures(docs):
    total = 0
    for name in LECTURE_FILES:
        path = LECTURES + "/" + name
        checked = 0
        for level, title, body, line in sections(docs[path]):
            if level < 2:
                continue
            where = "{}:{} {}".format(path, line, title)
            brief, weight, steps, example = fields(body, TEACH, where)
            require(len(re.findall(r"[。！？]", brief)) <= 2, where, "summary exceeds two sentences")
            require(SCOPE.search(weight) and re.search(r"题|分", weight), where, "missing exam scope/type")
            ordered = [steps.find("第{}步".format(n)) for n in (1, 2, 3)]
            require(ordered[0] >= 0 and ordered == sorted(ordered), where, "missing ordered three steps")
            require(len(re.findall(r"(?m)^\s*-\s+\S", example)) >= 2, where, "need two distinct pitfalls")
            checked += 1
        require(checked >= 5, path, "too few substantive teaching sections")
        total += checked
    print("PASS 6 lectures, {} teaching sections with four ordered labels".format(total))


def problems(path, text, with_scores=False):
    questions, solutions = {}, {}
    kind = None
    for level, title, body, line in sections(text):
        if level == 2:
            kind = next((word for word in ("选择题", "填空题", "解答题") if word in title), None)
        if level != 3 or not title.startswith("第"):
            continue
        where = "{}:{} {}".format(path, line, title)
        h = re.fullmatch(r"第\s*(\d+)\s*题(解析)?(.*)", title)
        require(h, where, "malformed question heading")
        number = int(h.group(1))
        tail = h.group(3)
        is_solution = bool(h.group(2))
        table = solutions if is_solution else questions
        require(number not in table, where, "duplicate question/solution number")
        require(body, where, "empty question/solution")
        points = subject = None
        if is_solution:
            require(not tail.strip(), where, "unexpected text after solution heading")
        elif with_scores:
            meta = re.fullmatch(r"\s*[（(]\s*(\d+)\s*分\s*[,，]\s*(高中|高数|线代|概率)\s*[）)]\s*", tail)
            require(meta, where, "missing point value or subject")
            points, subject = int(meta.group(1)), meta.group(2)
        else:
            require(not tail or tail[0].isspace(), where, "unexpected question heading suffix")
        table[number] = (body, where, points, subject, kind)
    return questions, solutions


def sequence(table, count, where):
    require(list(table) == list(range(1, count+1)), where,
            "expected 1..{} in order, found {}".format(count, list(table)))


def normalized(value):
    # Tuple separators use \quad or a TeX space depending on the SymPy version.
    return re.sub(r"\\(?:left|right|quad)(?![a-zA-Z])|\\[ \t]|\s+", "", value)


def answer_latex(value):
    # Pin the published pack's term order and long-fraction layout across SymPy versions.
    return sp.latex(value, order="lex", long_frac_ratio=2)


def choice_value(value, where):
    """Read the exact numbers, ordered pairs and elementary expressions used on these two papers."""
    expr = normalized(value)
    if expr.startswith(r"\text{"):
        return expr  # Verbal propositions are named by the independent matrix classification.

    # In TeX an unbraced argument is one token: \frac16 means 1/6, while \frac1{16} means 1/16.
    atom = r"(\{[^{}]+\}|[0-9ex])"
    fraction = re.compile(r"\\(?:dfrac|tfrac|frac)" + atom + atom)
    while fraction.search(expr):
        expr = fraction.sub(lambda m: "((" + m[1].strip("{}") + ")/(" + m[2].strip("{}") + "))", expr)
    expr = expr.replace(r"\cdot", "*").replace(r"\times", "*")
    expr = expr.replace("{", "(").replace("}", ")").replace("^", "**")
    expr = re.sub(r"(?<=[0-9)])(?=[ex(])|(?<=[ex])(?=[ex(])", "*", expr)
    allowed = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
               ast.Div: operator.truediv, ast.Pow: operator.pow}

    def read(node):
        if isinstance(node, ast.Num):
            return sp.Rational(str(node.n))
        if isinstance(node, ast.Name) and node.id in ("e", "x"):
            return sp.E if node.id == "e" else sp.Symbol("x", real=True)
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            inner = read(node.operand)
            return -inner if isinstance(node.op, ast.USub) else inner
        if isinstance(node, ast.BinOp) and type(node.op) in allowed:
            return allowed[type(node.op)](read(node.left), read(node.right))
        if isinstance(node, ast.Tuple):
            return sp.Tuple(*(read(item) for item in node.elts))
        raise InvalidPack("{}: unsupported expression in choice {!r}".format(where, value))

    try:
        parsed = ast.parse(expr, mode="eval")
    except SyntaxError:
        raise InvalidPack("{}: unreadable choice {!r}".format(where, value))
    return sp.simplify(read(parsed.body))


def check_solution(item, expected, options, score):
    body, where = item[:2]
    difficulty, _, _, steps, pitfalls = fields(body, SOLVE, where)
    require(SCOPE.search(difficulty) and re.search(r"(?<!★)★{1,5}(?!★)", difficulty),
            where, "missing scope or difficulty stars")
    numbered = re.findall(r"(?m)^\s*(\d+)[.、．]\s*", steps)
    require(len(numbered) >= 2 and list(map(int, numbered)) == list(range(1, len(numbered)+1)),
            where, "working must give at least two numbered lines in order")
    if score:
        row = re.search(r"(?m)^【采分点】[ \t]*(.+)$", body)
        require(row, where, "missing marking scheme")
        allocations = re.findall(r"(\d+)\s*分", row.group(1))
        require(len(allocations) >= 2 and sum(map(int, allocations)) == score,
                where, "marking scheme must allocate {} points".format(score))
    require(body.count("【答案】") == 1, where, "need one final answer")
    final = body.splitlines()[-1].strip()
    if options is not None:
        match = re.fullmatch(r"【答案】\s*([A-D])", final)
        correct_value = choice_value(expected, where)
        choices = [(letter, choice_value(value, where)) for letter, value in options]
        require(len({value for _, value in choices}) == 4, where, "two choices are mathematically equivalent")
        correct = [letter for letter, value in choices if value == correct_value]
        require(len(correct) == 1, where, "computed answer {!r} matches {} options".format(expected, correct))
        require(match and match.group(1) == correct[0], where, "expected answer option " + correct[0])
        # Exclude formula variables (such as event A) and the final answer label.
        commentary = re.split(r"【(?:答案|采分点)】", pitfalls, maxsplit=1)[0]
        commentary = re.sub(r"\$[^$\n]*\$", "", commentary)
        discussed = set(re.findall(r"(?<![A-Za-z])([A-D])(?![A-Za-z])", commentary))
        require(set("ABCD") - {correct[0]} <= discussed, where,
                "explain each of the three incorrect choices in the pitfalls section")
    else:
        match = re.fullmatch(r"【答案】\s*\$([^$]+)\$", final)
        require(match, where, "last line must give a single inline mathematical answer")
        require(normalized(match.group(1)) == normalized(expected), where,
                "computed {!r}, printed {!r}".format(expected, match.group(1)))


def check_exam(group, questions):
    point_totals = Counter()
    section_totals = Counter()
    for n, (_, where, score, subject, kind) in questions.items():
        point_totals[subject] += score
        if group == "D":
            require(subject in ("高中", "高数") and score > 0, where, "invalid diagnostic metadata")
            continue
        expected_kind = "选择题" if n <= 10 else "填空题" if n <= 16 else "解答题"
        require(kind == expected_kind, where, "wrong section for question number")
        require(score == (5 if n <= 16 else 10 if n == 17 else 12), where, "wrong points for question")
        section_totals[(kind, subject)] += 1
    if group == "D":
        require(sum(point_totals.values()) == 100 and set(point_totals) == {"高中", "高数"},
                group, "diagnostic should allocate 100 points to both subject areas")
    else:
        desired = [(4, 3, 3), (4, 1, 1), (4, 1, 1)] if group == "M1" else [(7, 3, 0), (5, 1, 0), (5, 1, 0)]
        matrix = [tuple(section_totals[(k, s)] for s in ("高数", "线代", "概率"))
                  for k in ("选择题", "填空题", "解答题")]
        require(matrix == desired and sum(point_totals.values()) == 150, group,
                "subject matrix or total points mismatch: {}".format(matrix))
    print("PASS {} points by subject: {}".format(group, dict(point_totals)))


def paths():
    groups = {group: (PRACTICE + "/" + name, PRACTICE + "/" + name)
              for group, name in zip(("H0", "H1", "L", "P"), STUDY_FILES)}
    groups["D"] = (DIAG, DIAG)
    for group, base in zip(("M1", "M2"), EXAM_BASE):
        groups[group] = (base + "（150分完整卷）.md", base + "-逐行保姆级解析.md")
    manifest = {"README.md": 800, GUIDE: 800}
    manifest.update({LECTURES + "/" + name: 1600 for name in LECTURE_FILES})
    for group, (paper, solution) in groups.items():
        if paper == solution:
            manifest[paper] = SIZES[group] * 150
        else:
            manifest[paper] = SIZES[group] * 45
            manifest[solution] = SIZES[group] * 150
    return manifest, groups


def navigation(docs):
    needed = set(docs) - {"README.md"}
    english = {folder + "/" + name + ".md" for folder, names in ENGLISH.items() for name in names}
    links = set()
    for label, target in re.findall(r"\[([^\]\n]+)\]\(([^)\n]+)\)", docs["README.md"]):
        target = unquote(target.strip().strip("<>")).split("#")[0]
        if target.startswith("./"):
            target = target[2:]
        if target in needed or target in english:
            require(re.search(r"[\u3400-\u9fff]", label), "README.md", "link needs Chinese label: " + target)
            links.add(target)
    missing = sorted((needed | english) - links)
    require(not missing, "README.md", "missing exact navigation targets: " + ", ".join(missing))
    print("PASS README links to 16 local documents and 15 reserved English targets")


def scope_and_style(docs):
    for path, text in docs.items():
        if path in ("README.md", GUIDE):
            continue
        for n, line in enumerate(text.splitlines(), 1):
            where = "{}:{}".format(path, n)
            jump = JUMP.search(line)
            if jump:
                raise InvalidPack(where + ": skipped-step phrase " + jump.group())
            if path.startswith(EXAM_BASE[1]):
                outside = OUTSIDE.search(line)
                if outside:
                    raise InvalidPack(where + ": topic outside mathematics II: " + outside.group())
    print("PASS teaching language and mathematics II topic checks")


def verify_groups(docs, groups, answers):
    require(set(answers) == set(SIZES), "calculation oracles", "wrong group inventory")
    total = 0
    for group, (paper, solution) in groups.items():
        scored = group in ("D", "M1", "M2")
        questions, solutions = problems(paper, docs[paper], scored)
        if paper != solution:
            require(not solutions, paper, "solutions exposed in test booklet")
            extras, solutions = problems(solution, docs[solution])
            require(not extras, solution, "unexpected question headings in answer booklet")
        elif questions and solutions:
            headings = [title for level, title, _, _ in sections(docs[paper])
                        if level == 3 and re.match(r"第\s*\d+\s*题", title)]
            require(all("解析" not in title for title in headings[:len(questions)]),
                    paper, "test booklet must present all questions before worked solutions")
        count = SIZES[group]
        sequence(questions, count, paper)
        sequence(solutions, count, solution)
        require(len(answers[group]) == count, group, "wrong number of computed results")
        if scored:
            check_exam(group, questions)
        for n in range(1, count+1):
            question, where, score, _, kind = questions[n]
            options = None
            if kind == "选择题":
                options = re.findall(r"(?m)^\s*([A-D])\.\s*\$([^$\n]+)\$[ \t]*$", question)
                require([option[0] for option in options] == list("ABCD"), where, "need four options A through D")
            rubric_total = score if group == "D" or kind == "解答题" else None
            if group in ("H0", "H1", "L", "P"):
                rubric_total = 5
            check_solution(solutions[n], answers[group][n-1], options, rubric_total)
            total += 1
        print("PASS {} {}/{} question/solution pairs and computed results".format(group, count, count))
    require(total == 154, "problem inventory", "expected 154")
    print("Verified {}/154 problems".format(total))


def bridge_oracles():
    from itertools import combinations, permutations

    x, y, z, a, h, r, theta, t = sp.symbols("x y z a h r theta t", real=True)
    k = sp.symbols("k", positive=True, integer=True)
    C = sp.Symbol("C")

    def pair(*items):
        return sp.Tuple(*items)

    circle = x**2 + y**2 - 4*x + 6*y - 3
    cx = sp.solve(sp.diff(circle, x), x)[0]
    cy = sp.solve(sp.diff(circle, y), y)[0]
    ellipse = x**2/25 + y**2/9 - 1
    ex = max(sp.solve(ellipse.subs(y, 0), x))
    ey = max(sp.solve(ellipse.subs(x, 0), y))
    hyperbola = x**2/4 - y**2/9 - 1
    hx = max(sp.solve(hyperbola.subs(y, 0), x))
    hy = sp.sqrt(-1/hyperbola.coeff(y, 2))

    cubic = x**3 - 3*x
    internal_points = [p for p in sp.solve(sp.diff(cubic, x), x) if -2 < p < 1]
    gval = [cubic.subs(x, p) for p in [-2, 1] + internal_points]
    fxy = x**2*y + 3*x*y**2
    bivar = x**2 + 2*y**2 - 4*x + 8*y + 9
    crit = sp.solve([sp.diff(bivar, x), sp.diff(bivar, y)], [x, y])
    power_term = (x-1)**k / (k * 2**k)
    ratio_limit = sp.limit(k/(2*(k+1)), k, sp.oo) * sp.Abs(x-1)
    endpoints = sp.solve(sp.Eq(ratio_limit, 1), x)
    left_term, right_term = [sp.simplify(power_term.subs(x, end)) for end in endpoints]
    # At these endpoints the terms are alternating or positive multiples of 1/k.
    endpoint_open = []
    for term in (left_term, right_term):
        if term.subs(k, 1) * term.subs(k, 2) < 0:
            endpoint_open.append(sp.limit(sp.Abs(term), k, sp.oo) != 0)
        else:
            endpoint_open.append(sp.integrate(term, (k, 1, sp.oo)) == sp.oo)

    def solve_first_order(coefficient, forcing, initial_value):
        factor = sp.exp(sp.integrate(coefficient, x))
        antiderivative = sp.integrate(factor * forcing, x)
        integration_constant = factor.subs(x, 0)*initial_value - antiderivative.subs(x, 0)
        return sp.simplify((antiderivative + integration_constant) / factor)

    results = {
        "H0": [
            sp.expand(3*x-2*(4-x)+5),
            sp.factor(6*x**2-9*x),
            sp.factor(x**2-5*x+6),
            pair(sp.cancel((x**2-4)/(x-2)),sp.Ne(x,sp.solve(x-2,x)[0])),
            sp.Le(x, sp.solve_univariate_inequality(7 - 2*x >= 1, x, relational=False).end),
            pair(*sorted(sp.solve(2*x-3-5,x)+sp.solve(2*x-3+5,x))),
            27**sp.Rational(2,3)*9**sp.Rational(-1,2),
            sp.solve(4**(x+1)-8,x)[0],
            sp.log(32,2)-sp.log(9,3),
            next(r for r in sp.solve((x-1)*(x-3)-2**3,x) if r>3),
            sp.Rational(8-2,4-1),
            pair(sp.Rational(150,180)*sp.pi,sp.sin(sp.Rational(150,180)*sp.pi)),
            pair(sp.sqrt(1-sp.Rational(3,5)**2),sp.Rational(3,5)/sp.sqrt(1-sp.Rational(3,5)**2)),
            sp.asin(sp.sin(5*sp.pi/6)),
            sp.atan(-sp.sqrt(3)),
            4+(12-1)*3,
            sum(range(7,48,4)),
            sum(3*2**k for k in range(6)),
            sp.Piecewise((2*x+1,x<1),(x**2+3,True)).subs(x,1)-sp.Piecewise((2*x+1,x<1),(x**2+3,True)).subs(x,-2),
            pair(sp.solve(sp.diff(x**2-6*x+11,x),x)[0],(x**2-6*x+11).subs(x,sp.solve(sp.diff(x**2-6*x+11,x),x)[0])),
            pair(cx,cy,sp.sqrt(-circle.subs({x:cx,y:cy}))),
            pair(pair(ex,0),pair(0,ey),pair(-ex,0),pair(0,-ey)),
            pair(pair(hx,0),pair(-hx,0),sp.Eq(y,hy*x/hx),sp.Eq(y,-hy*x/hx)),
            pair(*(pair(4*sp.cos(t)**2,4*sp.cos(t)*sp.sin(t)) for t in (0,sp.pi/4,sp.pi/2))),
            sum(1 for p in permutations((0,2,4,6),3) if p[0]!=0),
            sum(1 for group in combinations(range(5),2) for p in permutations(set(range(5))-set(group),2)),
            sp.expand((2+x)**4).coeff(x,2),
            ((x**2+x).subs(x,3)-(x**2+x).subs(x,1))/sp.Integer(3-1),
            sp.limit(((2+h)**2-2**2)/h,h,0),
            sp.Eq(y,sp.expand((x**3-2*x).subs(x,2)+sp.diff(x**3-2*x,x).subs(x,2)*(x-2))),
        ],
        "H1": [
            sp.limit((x**2-9)/(x-3),x,3),
            sp.limit((sp.sqrt(4+x)-2)/x,x,0),
            sp.limit(sp.sin(3*x)/(2*x),x,0),
            sp.solve(sp.limit(a*x+1,x,2)-sp.limit(x**2+3,x,2),a)[0],
            sp.limit(((x**2+3*x).subs(x,1+h)-(x**2+3*x).subs(x,1))/h,h,0),
            sp.diff((1+2*x)**5,x).subs(x,1),
            sp.diff(sp.sqrt(25-x**2),x).subs(x,3),
            sp.solve(sp.diff(x**2-6*x+8,x),x)[0],
            sp.solve(sp.diff(x**2+2*x,x)-((x**2+2*x).subs(x,5)-(x**2+2*x).subs(x,1))/4,x)[0],
            pair(min(gval),max(gval)),
            sp.limit(sp.log(1+x)/x,x,0),
            sp.integrate(6*x**2-4*x+3,x)+C,
            sp.integrate(2*x+1,(x,1,3)),
            sp.integrate(2*x*(1+x**2)**3,(x,0,1)),
            sp.integrate(x*sp.exp(x),(x,0,1)),
            sp.integrate(1-x,(x,0,sp.solve(x-1,x)[0]))+sp.integrate(x-1,(x,sp.solve(x-1,x)[0],3)),
            solve_first_order(-2*x, 0, 3),
            solve_first_order(1, 2, 5),
            pair(sp.diff(fxy,x).subs({x:1,y:2}),sp.diff(fxy,y).subs({x:1,y:2})),
            pair(crit[x],crit[y],bivar.subs(crit)),
            sp.integrate(x+2*y,(x,0,2),(y,0,1)),
            sp.integrate(y,(y,0,2-x),(x,0,2)),
            sp.integrate(r**3,(r,0,2),(theta,0,sp.pi/2)),
            sp.summation(5*sp.Rational(1,3)**k,(k,0,sp.oo)),
            sp.Interval(endpoints[0], endpoints[1], left_open=endpoint_open[0], right_open=endpoint_open[1]),
            sp.integrate(x*y*z,(z,0,3),(y,0,2),(x,0,1)),
            sp.integrate((t+t)*sp.sqrt(sp.diff(t,t)**2+sp.diff(t,t)**2),(t,0,2)),
            sp.integrate(t**2*sp.diff(t,t)+t*sp.diff(t**2,t),(t,0,2)),
            sp.integrate(sp.sqrt(1+sp.diff(x+2*y,x)**2+sp.diff(x+2*y,y)**2),(x,0,1),(y,0,2)),
            sp.integrate(sp.Matrix([0,0,z]).subs(z,2).dot(sp.Matrix([0,0,1])),(x,0,1),(y,0,3)),
        ],
    }
    return {name: [answer_latex(value) for value in values] for name, values in results.items()}


def linear_probability_oracles():
    """Solve the 20 matrix problems and 15 probability problems from their input data."""
    from itertools import combinations, product

    M, R = sp.Matrix, sp.Rational
    x, y, z, t, p, q, s = sp.symbols("x y z t p q s", real=True)

    def tex(value):
        if isinstance(value, str):
            return value
        if isinstance(value, tuple):
            return "(" + ",".join(tex(item) for item in value) + ")"
        if isinstance(value, sp.MatrixBase):
            rows = ["&".join(tex(number) for number in row) for row in value.tolist()]
            return r"\begin{pmatrix}" + r"\\".join(rows) + r"\end{pmatrix}"
        return answer_latex(value)

    def integer_direction(vector):
        """Select a primitive integer representative of a rational eigen-direction."""
        common = 1
        for entry in vector:
            common = sp.ilcm(common, sp.denom(entry))
        values = list(common * vector)
        divisor = 0
        for entry in values:
            divisor = math.gcd(divisor, abs(int(entry)))
        result = M(values) / divisor
        if next(entry for entry in result if entry) < 0:
            result = -result
        return result

    linear = []
    linear.append(M([[3, -1], [2, 4]]).det())
    linear.append(M([[1, 2, -1], [2, 5, 1], [3, 8, 5]]).det())
    left, right = M([[1, 2], [0, 1]]), M([[2, 0], [1, 3]])
    linear.append(left * right - right * left)
    linear.append(M([[2, 1], [5, 3]]).inv())
    linear.append(M([[1, 2, 0], [0, 3, 0], [0, 0, 0]]).adjugate())
    linear.append(M([[1, 1], [1, 2]]).inv() * M([[4, 1], [7, 3]]))
    linear.append(M([[1, 2, 0, 1], [2, 4, 1, 3], [1, 2, 2, 3]]).rank())
    columns = M([[1, 2, 0, 1], [1, 2, 1, 2], [0, 0, 1, 1]])
    linear.append(tuple(i + 1 for i in columns.rref()[1]))
    singular = M([[1, 1, 0], [0, t, 1], [0, 2, t - 1]])
    linear.append(tuple(sorted(sp.solve(singular.det(), t))))
    basis = M([[1, 0, 1], [1, 1, 0], [0, 1, 1]])
    linear.append(tuple(basis.LUsolve(M([1, 3, 0]))))

    hom = M([[1, 2, -1], [2, 4, -2]])
    xv = sp.solve(list(hom * M([x, p, q])), x, dict=True)[0][x]
    linear.append((xv, p, q))
    coef = M([[1, 1, 1], [1, -1, 1], [2, 0, 2]])
    sol = sp.solve(list(coef * M([x, y, t]) - M([4, 2, 6])), (x, y), dict=True)[0]
    linear.append((sol[x], sol[y], t))

    # Classify the singular parameter values by augmented rank, then solve the generic case.
    coef = M([[1, 1], [1, 1 + t * (t - 1)]])
    rhs = M([2, 1 + t])
    roots = sorted(sp.solve(coef.det(), t))
    cases = []
    for root in roots:
        c, b = coef.subs(t, root), rhs.subs(t, root)
        if c.rank() < c.row_join(b).rank():
            result = r"\varnothing"
        else:
            chosen_x = sp.solve(list(c * M([x, s]) - b), x, dict=True)[0][x]
            result = tex((chosen_x, s)) + r",\ s\in\mathbb R"
        cases.append(result + "&t=" + tex(root))
    general = tuple(sp.expand(sp.cancel(entry)) for entry in coef.inv() * rhs)
    cases.append(tex(general) + r"&t\notin\{" + ",".join(tex(i) for i in roots) + r"\}")
    linear.append(r"\begin{cases}" + r"\\".join(cases) + r"\end{cases}")

    A = M([[3, 1], [0, 1]])
    directions = []
    for eigenvalue, multiplicity, vectors in sorted(A.eigenvects(), key=lambda item: item[0]):
        vec = vectors[0] / vectors[0][0]
        directions.append((eigenvalue, vec[0], vec[1]))
    linear.append(tuple(directions))
    A = M([[2, 1, 0], [0, 2, 0], [0, 0, 5]])
    spaces = A.eigenvects()
    eigenvalue, multiplicity, vectors = next(item for item in spaces if item[0] == 2)
    total = sum(len(item[2]) for item in spaces)
    verdict = r"\text{能对角化}" if total == A.rows else r"\text{不能对角化}"
    linear.append((multiplicity, len(vectors), total, verdict))
    linear.append(M([[2, 1], [1, 2]]) ** 5)

    first, second = M([1, 1, 0]), M([1, 0, 1])
    perpendicular = integer_direction(second - first * second.dot(first) / first.dot(first))
    orthogonal = [first, perpendicular]
    linear.append(tuple(r"\frac{" + tex(tuple(v)) + "}{" + tex(v.norm()) + "}" for v in orthogonal))

    # Recover the symmetric quadratic form from its polynomial, not from a proposed change of basis.
    u, v = sp.symbols("u v")
    quadratic = 5*x**2 - 4*x*y + 2*y**2
    Q = sp.hessian(quadratic, (x, y)) / 2
    axes = [integer_direction(item[2][0]) for item in sorted(Q.eigenvects(), key=lambda item: item[0])]
    lengths = [axis.norm() for axis in axes]
    assert lengths[0] == lengths[1]
    numerators = M.hstack(*axes)
    rotation = numerators / lengths[0]
    assert sp.simplify(rotation.T * rotation) == sp.eye(2)
    diag = rotation.T * Q * rotation
    polynomial = sp.expand((M([u, v]).T * diag * M([u, v]))[0])
    displayed_rotation = r"\frac{1}{" + tex(lengths[0]) + "}" + tex(numerators)
    linear.append((displayed_rotation, polynomial))

    coef = M([[2, t, 0], [t, 2, 0], [0, 0, 3]])
    conditions = [coef[:k, :k].det() > 0 for k in range(1, 4)]
    feasible = sp.S.Reals
    for condition in conditions:
        if condition != sp.true:
            feasible = feasible.intersect(sp.solve_univariate_inequality(condition, t, relational=False))
    assert feasible.left_open and feasible.right_open
    linear.append((feasible.start, feasible.end))

    direction, rhs = M([1, 2, 0]), M([1, 2, 1])
    coef = sp.eye(3) + t * direction * direction.T
    exceptional, = sp.solve(coef.det(), t)
    special = coef.subs(t, exceptional)
    assert special.rank() < special.row_join(rhs).rank()
    linear.append((exceptional, tuple(sp.factor(entry) for entry in coef.inv() * rhs)))

    probability = []
    draws = list(combinations(range(7), 3))
    probability.append(R(sum(sum(i < 4 for i in group) == 2 for group in draws), len(draws)))
    bad, flagged_if_bad, flagged_if_good = R(2, 100), R(90, 100), R(4, 100)
    flagged = bad * flagged_if_bad + (1 - bad) * flagged_if_good
    probability.append((flagged, bad * flagged_if_bad / flagged))
    pairs = [roll for roll in product(range(1, 7), repeat=2) if sum(roll) % 2 == 0]
    probability.append(R(sum(6 in roll for roll in pairs), len(pairs)))

    chance = R(1, 3)
    probability.append(sum(chance**sum(row) * (1-chance)**(4-sum(row))
                           for row in product((0, 1), repeat=4) if sum(row) >= 2))
    chance = R(1, 4)
    k = sp.Symbol("k", integer=True, positive=True)
    remaining_mean = sp.summation(k * (1-chance)**(k-1) * chance, (k, 1, sp.oo))
    probability.append((1 - (1-chance)**2, 2 + remaining_mean))
    rate = 2 * R(1, 2)
    counts = [sp.exp(-rate) * rate**i / sp.factorial(i) for i in (0, 2)]
    probability.append(sp.simplify(counts[0] * counts[1]))

    c = sp.Symbol("c")
    normalizer, = sp.solve(sp.integrate(c*x, (x, 0, 2)) - 1, c)
    cdf1 = sp.integrate(normalizer*x, (x, 0, 1))
    cdf_bound = sp.integrate(normalizer*x, (x, 0, R(3, 2)))
    probability.append((normalizer, cdf1, (cdf_bound - cdf1)/cdf_bound))

    def table_cdf(value):
        # The prompt gives a four-decimal table. Round each table entry before taking differences.
        return R(str(round((1 + math.erf(float(value) / math.sqrt(2))) / 2, 4)))

    zlow, zhigh = (R(bound - 50, 4) for bound in (46, 58))
    probability.append(format(float(table_cdf(zhigh) - table_cdf(zlow)), ".4f"))

    def independence_text(joint):
        xs = sorted(set(i for i, j in joint))
        ys = sorted(set(j for i, j in joint))
        mx = {i: sum(joint.get((i, j), 0) for j in ys) for i in xs}
        my = {j: sum(joint.get((i, j), 0) for i in xs) for j in ys}
        independent = all(joint.get((i, j), 0) == mx[i]*my[j] for i in xs for j in ys)
        return r"\text{独立}" if independent else r"\text{不独立}"

    joint = dict(zip(product((0, 1), repeat=2), (R(1, 8), R(3, 8), R(2, 8), R(2, 8))))
    px = sum(weight for (i, j), weight in joint.items() if i == 1)
    probability.append((px, joint[0, 1]/(1-px), independence_text(joint)))
    marginal = sp.integrate(2, (y, 0, x))
    condition_density = 2 / marginal.subs(x, R(1, 2))
    probability.append((marginal, sp.integrate(condition_density, (y, 0, R(1, 4)))))

    weights = {-1: R(1, 4), 0: R(1, 2), 1: R(1, 4)}
    joint = {(i, i**2): weight for i, weight in weights.items()}
    mean_x = sum(i*weight for (i, j), weight in joint.items())
    mean_y = sum(j*weight for (i, j), weight in joint.items())
    cov = sum((i-mean_x)*(j-mean_y)*weight for (i, j), weight in joint.items())
    probability.append((cov, independence_text(joint)))
    cov_matrix = M([[3, -1], [-1, 4]])
    coefficients = M([2, -1])
    probability.append(((coefficients.T*cov_matrix*coefficients)[0],
                        sp.simplify(cov_matrix[0, 1]/sp.sqrt(cov_matrix[0, 0]*cov_matrix[1, 1]))))

    mean_sum, sd_sum = 64*5, sp.sqrt(64*4)
    limits = [(bound-mean_sum)/sd_sum for bound in (304, 336)]
    probability.append(format(float(table_cdf(limits[1]) - table_cdf(limits[0])), ".4f"))
    theta = sp.Symbol("theta", positive=True)
    theoretical = sp.integrate(x * (2*x/theta**2), (x, 0, theta))
    data = [1, 2, 3, 4]
    probability.append(sp.solve(theoretical - R(sum(data), len(data)), theta)[0])
    rate = sp.Symbol("rate", positive=True)
    samples = [1, 1, 3, 5]
    likelihood = sp.prod(rate * sp.exp(-rate*i) for i in samples)
    log_likelihood = sp.expand_log(sp.log(likelihood), force=True)
    optimum, = sp.solve(sp.diff(log_likelihood, rate), rate)
    assert sp.diff(log_likelihood, rate, 2).is_negative is True and optimum > 0
    probability.append(optimum)

    return {"L": [tex(value) for value in linear], "P": [tex(value) for value in probability]}


def exam_oracles():
    x,y,z,a,b,t,h,u,v,w=sp.symbols("x y z a b t h u v w",real=True)
    n=sp.Symbol("n",positive=True,integer=True)
    R=sp.Rational
    E=sp.E

    def tex(value):
        if isinstance(value,str):
            return value
        if isinstance(value,tuple):
            return "(" + ",".join(tex(part) for part in value) + ")"
        if isinstance(value,sp.MatrixBase):
            rows=["&".join(tex(entry) for entry in row) for row in value.tolist()]
            return r"\begin{pmatrix}" + r"\\".join(rows) + r"\end{pmatrix}"
        return answer_latex(value).replace(r"\log",r"\ln")

    g=x**2-6*x+11
    vertex=sp.solve(sp.diff(g,x),x)[0]
    first=sp.solve(x-1,x)[0]
    hole=sp.solve(x-3,x)[0]
    D=[
        -3**2+2*(5-1),  # D-1
        R(2,3)-R(1,4)+R(1,6),  # D-2
        sp.solve(3*(x-2)-2*x-5,x)[0],  # D-3
        sp.Lt(x,sp.solve_univariate_inequality(-2*x+3>7,x,relational=False).end),  # D-4
        sp.factor(x**2-5*x+6),  # D-5
        tuple(sorted(sp.solve(x**2-4*x-5,x))),  # D-6
        sp.Interval.Ropen(first,hole)|sp.Interval.open(hole,sp.oo),  # D-7
        sp.expand((x+1)**2-2*(x+1)),  # D-8
        R(6-2,3-1),  # D-9
        sp.sin(sp.pi/6)+sp.cos(sp.pi/3),  # D-10
        sp.solve(x-1-2**3,x)[0],  # D-11
        tuple(sp.Matrix([[1,1],[2,-1]]).LUsolve(sp.Matrix([7,2]))),  # D-12
        (vertex,g.subs(x,vertex)),  # D-13
        sp.limit((x**2-4)/(x-2),x,2),  # D-14
        sp.limit(((3+h)**2-3**2)/h,h,0),  # D-15
    ]
    implicit=x**2+x*y+y**2-7
    cubic=x**3-3*x+1
    breakpoints=[-2]+sorted(sp.solve(sp.diff(cubic,x),x))+[2]
    changes=sum(int(bool(cubic.subs(x,i)*cubic.subs(x,j)<0)) for i,j in zip(breakpoints,breakpoints[1:]))
    qform=sp.Matrix([[1,2],[2,5]])
    ps=R(1,4)
    # M1-12: compute the coefficient ratio, then test each endpoint separately.
    center = -2
    term = (-1)**n * (x-center)**n / (n * 3**n)
    coeff = sp.simplify(term/(x-center)**n)
    ratio = sp.simplify(coeff.subs(n,n+1)/coeff)
    radius = 1/sp.limit(sp.Abs(ratio),n,sp.oo)
    lower, upper = center-radius, center+radius
    left_term = sp.simplify(term.subs(x,lower))
    right_term = sp.simplify(term.subs(x,upper))
    # The lower endpoint becomes a positive harmonic sum. At the upper endpoint
    # Leibniz's test checks alternation, monotone decrease and the zero limit.
    left_sum = sp.summation(left_term, (n, 1, sp.oo))
    magnitude = sp.simplify(right_term / (-1)**n)
    right_converges = (magnitude.is_positive
                       and sp.simplify(magnitude - magnitude.subs(n, n + 1)).is_positive
                       and sp.limit(magnitude, n, sp.oo) == 0)
    assert left_sum == sp.oo and right_converges
    convergence_interval = sp.Interval(lower, upper, left_open=(left_sum == sp.oo),
                                       right_open=not right_converges)
    grad=sp.Matrix([sp.diff(x*y+y*z+z*x,var) for var in (x,y,z)])
    direction=sp.Matrix([2,-1,2])
    roots=sorted(sp.solve(x**2-2*x,x))
    interval=(x,roots[0],roots[-1])
    ellipse=x**2+2*y**2-2
    candidates=sp.solve([y-a*sp.diff(ellipse,x),x-a*sp.diff(ellipse,y),ellipse],(x,y,a))
    # M1-18: on this ellipse the constraint gradient never vanishes. Compare
    # all Lagrange points with the equality cases from (x +/- sqrt(2)*y)^2 >= 0.
    assert ellipse.subs({x:0,y:0}) != 0
    ellipse_points = {(i,j):sp.simplify(i*j) for i,j,_ in candidates}
    ellipse_vals = list(ellipse_points.values())
    bound = sp.sqrt(2)/2
    for target, line in [(bound,x-sp.sqrt(2)*y),(-bound,x+sp.sqrt(2)*y)]:
        assert sp.expand(line**2-ellipse-2+2*x*y/target)==0
        equality_points = set(sp.solve([ellipse,line],(x,y)))
        assert len(equality_points)==2
        assert equality_points == {point for point,value in ellipse_points.items() if value==target}
        for i,j in equality_points:
            assert ellipse.subs({x:i,y:j})==0 and sp.simplify(i*j-target)==0
    tetra_bounds=((w,0,1-u-v),(v,0,1-u),(u,0,1))
    jac=sp.diag(1,2,3).det()
    pos=sp.Symbol("x",positive=True)
    log_primitive=-sp.log(1-t)
    assert sp.simplify(sp.diff(log_primitive,t)-1/(1-t))==0
    geometric_integral=log_primitive.subs(t,pos)-log_primitive.subs(t,0)
    series_sum=1-(1/pos-1)*geometric_integral
    A=sp.Matrix([[2,a,1],[0,2,1],[0,0,3]])
    # Dimension of the eigenspace at 2 is two precisely when this minor vanishes.
    scalar=sp.solve((A-2*sp.eye(3))[:2,1:].det(),a)[0]
    axes, diagonal=A.subs(a,scalar).diagonalize()
    power=axes*sp.diag(*(diagonal[i,i]**n for i in range(diagonal.rows)))*axes.inv()
    marginal=sp.integrate(2,(y,0,x))
    crossing=sp.solve(x-(1-x),x)[0]
    M1=[
        sp.limit((sp.sin(x)-x*sp.cos(x))/x**3,x,0),  # M1-1
        (-sp.diff(implicit,x)/sp.diff(implicit,y)).subs({x:1,y:2}),  # M1-2
        changes,  # M1-3
        sp.integrate(x-y,(x,y,1),(y,0,1)),  # M1-4
        sp.Matrix([[1,2,1],[2,4,2],[0,1,1]]).rank(),  # M1-5
        tuple(sorted(sp.Matrix([[2,1],[1,2]]).eigenvals())),  # M1-6
        r"\text{正定}" if qform[0,0]>0 and qform.det()>0 else r"\text{非正定}",  # M1-7
        (R(1,2)+R(1,3)-R(2,3))/R(1,3),  # M1-8
        sp.binomial(3,2)*ps**2*(1-ps),  # M1-9
        sp.integrate((x-1)**2/2,(x,0,2)),  # M1-10
        sp.expand_log(sp.integrate(sp.log(1+x),(x,0,1)),force=True),  # M1-11
        convergence_interval,  # M1-12
        grad.subs({x:1,y:2,z:0}).dot(direction/direction.norm()),  # M1-13
        (sp.exp(x**2)-2*x*sp.exp(x**4)).subs(x,1),  # M1-14
        sp.solve(sp.Matrix([[1,2,0],[2,a,1],[0,1,1]]).det(),a)[0],  # M1-15
        2**2*4+(-1)**2*9,  # M1-16
        (sp.integrate(2*x-x**2,interval),sp.pi*sp.integrate(4*x**2-x**4,interval)),  # M1-17
        (max(ellipse_vals),min(ellipse_vals)),  # M1-18
        (jac*sp.integrate(1,*tetra_bounds),jac*sp.integrate(u+v+w,*tetra_bounds)),  # M1-19
        (series_sum,series_sum.subs(pos,R(1,2))),  # M1-20
        (scalar,power),  # M1-21
        (marginal,sp.integrate(2*y/marginal,(y,0,x)),
         sp.integrate(2*x,(x,0,crossing))+sp.integrate(2*(1-x),(x,crossing,1))),  # M1-22
    ]

    splice=sp.solve([(x**2-a*x-b).subs(x,1),sp.diff(x**2-a*x-b,x).subs(x,1)],(a,b))
    param_slope=sp.diff(t**3,t)/sp.diff(1+t**2,t)
    quotient,_=sp.div(2*x**2+3*x+1,x-1)
    hill=x**2*sp.exp(-x)
    hill_values=[hill.subs(x,c) for c in [0,3]+sp.solve(sp.diff(hill,x),x)]
    objective=x+2*y-x**2-y**2
    points={(0,0),(0,1),(1,0)}
    # M2-18: include interior stationary points if they belong to the open triangle.
    interior = sp.solve([sp.diff(objective,x),sp.diff(objective,y)],(x,y),dict=True)
    for candidate in interior:
        px,py = candidate[x],candidate[y]
        if px>0 and py>0 and px+py<1:
            points.add((px,py))
    for px,py in [(t,0),(0,t),(t,1-t)]:
        edge=objective.subs({x:px,y:py})
        for c in sp.solve(sp.diff(edge,t),t):
            if 0<c<1:
                points.add((sp.sympify(px).subs(t,c),sp.sympify(py).subs(t,c)))
    vals={p:objective.subs({x:p[0],y:p[1]}) for p in points}
    maxpoint=max(vals,key=vals.get)
    assert sum(value==vals[maxpoint] for value in vals.values())==1
    minimum=min(vals.values())
    minpoints=sorted(p for p,f in vals.items() if f==minimum)
    c1,c2=sp.symbols("C_1 C_2")
    ode_ans=sp.exp(x)*(sp.integrate(sp.integrate(x,x),x)+c1*x+c2)
    initial=sp.solve([ode_ans.subs(x,0)-1,sp.diff(ode_ans,x).subs(x,0)-2],(c1,c2))
    endpoints=sorted(root for root in sp.solve(x-x**4,x) if root.is_real and root>=0)
    pa=(1+x)*sp.log(1+x)-a*x
    derivative=sp.diff(pa,x)
    threshold=sp.solve(derivative.subs(x,0),a)[0]
    min_location=sp.solve(derivative,x)[0]
    # M2-21: threshold is necessary from the right derivative at zero.
    # At the threshold the derivative starts at zero and is strictly increasing.
    positive_x = sp.Symbol("positive_x",nonnegative=True)
    increment = sp.Symbol("increment",positive=True)
    curvature = sp.diff(pa,x,2).subs(x,positive_x)
    assert curvature.is_positive and pa.subs(x,0)==0
    assert derivative.subs({a:threshold,x:0})==0
    family = pa.subs(a,threshold+increment)
    assert sp.simplify(sp.diff(family,x).subs(x,0)+increment)==0
    critical = sp.simplify(min_location.subs(a,threshold+increment))
    assert sp.simplify(sp.diff(family,x).subs(x,critical))==0
    # critical(u)>0 follows from critical(0)=0 and positive derivative for every u>0.
    assert critical.subs(increment,0)==0 and sp.diff(critical,increment).is_positive
    critical_value = sp.simplify(family.subs(x,critical))
    # minimum value is negative for every increment>0: its derivative is -critical.
    assert critical_value.subs(increment,0)==0
    assert sp.simplify(sp.diff(critical_value,increment)+critical)==0
    positive_tail = sp.limit(family,x,sp.oo)==sp.oo
    # Strict convexity makes the function decrease then increase: only the
    # increasing branch can cross zero again, and the positive tail forces it to.
    assert positive_tail and curvature.is_positive
    root_count = int(positive_tail)
    # M2-22: perform the same row operations on both sides; the final row
    # states pivot*z=rhs. Check ranks symbolically in both singular branches.
    coefficients=sp.Matrix([[1,1,1],[1,2,3],[1,3,a+5]])
    rhs = sp.Matrix([1,2,b])
    reduced = coefficients.row_join(rhs)
    reduced[2,:] = reduced[2,:]-reduced[0,:]
    reduced[1,:] = reduced[1,:]-reduced[0,:]
    reduced[2,:] = reduced[2,:]-2*reduced[1,:]
    assert reduced[2,0]==reduced[2,1]==0
    pivot, last_rhs = reduced[2,2], reduced[2,3]
    exceptions = sp.solve(pivot,a)
    assert exceptions == [0] and sp.simplify(coefficients.det()-pivot)==0
    exceptional = exceptions[0]
    compatible = sp.solve(last_rhs.subs(a,exceptional),b)
    assert compatible == [3]
    singular = reduced.subs(a,exceptional)
    delta = sp.Symbol("delta",nonzero=True)
    assert singular[:,:3].rank()==2
    assert singular.subs(b,compatible[0]).rank()==2
    assert singular.subs(b,compatible[0]+delta).rank()==3
    unique=coefficients.inv()*rhs
    assert (coefficients*unique-rhs).applyfunc(sp.simplify)==sp.zeros(3,1)
    free=sp.solve([x+y+t-1,x+2*y+3*t-2],(x,y))
    family_solution = sp.Matrix([free[x],free[y],t])
    assert coefficients.subs(a,exceptional)*family_solution==rhs.subs(b,compatible[0])
    prev=sp.Symbol("I_{n-1}")
    f_rec=(x**n*sp.exp(x)).subs(x,1)-n*prev
    M2=[
        sp.limit((sp.exp(2*x)-1-2*x)/x**2,x,0),  # M2-1
        (splice[a],splice[b]),  # M2-2
        sp.solve(1/x-1/(E-1),x)[0],  # M2-3
        sp.integrate(x*(1-x),(x,0,1))+sp.integrate(x*(x-1),(x,1,2)),  # M2-4
        2*sp.exp(sp.integrate(2*x,x)),  # M2-5
        (sp.diff(param_slope,t)/sp.diff(1+t**2,t)).subs(t,1),  # M2-6
        sp.integrate(x*sp.exp(y),(x,0,1),(y,0,1)),  # M2-7
        sp.Matrix([[1,2,0],[0,3,1],[1,0,2]]).det(),  # M2-8
        sp.zeros(3,5).cols-sp.diag(1,1).rank(),  # M2-9
        (sp.diag(-1,2,4)**2).trace(),  # M2-10
        "y="+tex(quotient),  # M2-11
        sp.integrate(x*sp.cos(x),(x,0,sp.pi/2)),  # M2-12
        max(hill_values),  # M2-13
        sp.diff(sp.exp(x*y),x,y).subs({x:1,y:1}),  # M2-14
        sp.integrate(sp.sqrt(1+sp.diff(R(2,3)*x**R(3,2),x)**2),(x,0,3)),  # M2-15
        tuple(sp.Matrix([[2,1],[1,3]]).inv().row(0)),  # M2-16
        (f_rec,sp.integrate(x**2*sp.exp(x),(x,0,1)),sp.integrate(x**3*sp.exp(x),(x,0,1))),  # M2-17
        (maxpoint,vals[maxpoint],r"\{"+",".join(tex(p) for p in minpoints)+r"\}",minimum),  # M2-18
        "y="+tex(ode_ans.subs(initial)),  # M2-19
        2*sp.integrate(x*(sp.sqrt(x)-x**2),(x,endpoints[0],endpoints[-1])),  # M2-20
        (threshold,min_location,root_count),  # M2-21
        (tuple(unique.applyfunc(sp.factor)),(free[x],free[y],t)),  # M2-22
    ]
    return {name:[tex(value) for value in values]
            for name,values in {"D":D,"M1":M1,"M2":M2}.items()}


def main():
    manifest, groups = paths()
    docs = read_files(manifest)
    navigation(docs)
    scope_and_style(docs)
    check_lectures(docs)
    answers = {}
    for calculate in (bridge_oracles, linear_probability_oracles, exam_oracles):
        result = calculate()
        require(not (set(answers) & set(result)), "oracles", "duplicate group")
        answers.update(result)
    verify_groups(docs, groups, answers)


if __name__ == "__main__":
    try:
        main()
    except (InvalidPack, OSError) as error:
        print("FAIL " + str(error), file=sys.stderr)
        sys.exit(1)
