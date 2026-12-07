"""Check the English study pack, its bilingual text and keys, then run the maths oracle.

Run from any working directory with Python 3.7+ and the SymPy used by the maths pack.
The visible headings, score tables and numbered paragraphs are the data being tested.
"""
import re
import subprocess
import sys
import unicodedata
from decimal import Decimal
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
LECTURES = "04-英语-讲义与资料"
PRACTICE = "05-英语-分级习题与逐句详解"
EXAMS = "06-英语-成套试卷与保姆级解析"
NAMES = {
    LECTURES: (
        "00-英语语法从零重建（高一到考研一步到位）", "01-考研高频词汇记忆法与核心词表",
        "02-长难句切豆腐拆解大法（20句保姆级拆解）", "03-考研阅读理解-傻瓜式解题套路与避坑手册",
        "04-翻译-新题型-完形填空-抢分指南", "05-考研英语大小作文-傻瓜级万能模板与范文库",
    ),
    PRACTICE: (
        "01-第0关-基础语法与简单句改造训练（30题+详解）",
        "02-第1关-考研长难句拆解与翻译专项（20句+详解）",
        "03-第2关-阅读理解核心题型精练（4篇20题+精翻详解）",
        "04-第3关-完形新题型与大小作文实战（含批改示范）",
    ),
    EXAMS: (
        "01-入学摸底诊断卷（高一水准英语自测卷+诊断+详解）",
        "02-考研英语一-全真风格模拟卷（100分完整卷）", "02-考研英语一-全真风格模拟卷-全文精翻与保姆级解析",
        "03-考研英语二-全真风格模拟卷（100分完整卷）", "03-考研英语二-全真风格模拟卷-全文精翻与保姆级解析",
    ),
}
TEACH = ("【一句话人话版】", "【考试怎么考 & 分值权重】", "【傻瓜操作步骤（照着做就会）】", "【保姆例句 + 避坑红线】")
SCOPE = re.compile(r"【(?:英一/英二通用|仅英一|仅英二)】")
# “省略” is also the grammatical term for ellipsis. Match its use as a placeholder.
LAZY = re.compile(r"(?:TODO|TBD)|待补充|待填写|待完善|此处省略|略去|自行翻译|读者自做|仅节选|任务058将交付|同理|全文略|从略|"
                  r"(?<![\u3400-\u9fff])略(?![\u3400-\u9fff])|(?:答案|过程|解析|译文|其余)[：: ]*(?:略[。！\n]|省略)|[（(]略[）)]|(?:^|[：:])\s*略[。.]?\s*$", re.I | re.M)
WORD = re.compile(r"[A-Za-z]+(?:['’\-][A-Za-z]+)*")
HAN = re.compile(r"[\u3400-\u9fff]")
HEADING = re.compile(r"^(#{1,6}) (.+?)\s*$", re.M)
BLANK = re.compile(r"\((\d+)\)\s*_{2,}")
LOCAL_LINK = re.compile(r"\[[^]\n]*\]\((<[^>\n]+>|[^()\n]+(?:\([^()\n]*\)[^()\n]*)*)\)")
PASSAGE_IDS = ("CLOZE", "R1", "R2", "R3", "R4", "NEW", "TRANS")
READINGS = ("R1", "R2", "R3", "R4")


class InvalidPack(ValueError):
    pass


def require(ok, location, message):
    if not ok:
        raise InvalidPack("{}: {}".format(location, message))


def words(text):
    return WORD.findall(text)


def numbered(actual, count, label):
    expected = list(range(1, count + 1))
    require(list(actual) == expected, label, "expected 1..{}, found {}".format(count, list(actual)))


def headings(text, level, pattern=".+"):
    """The body ends at the next sibling or higher heading; nested content stays with its owner."""
    items = list(HEADING.finditer(text))
    result = []
    for i, item in enumerate(items):
        if len(item[1]) != level or not re.fullmatch(pattern, item[2]):
            continue
        end = next((m.start() for m in items[i + 1:] if len(m[1]) <= level), len(text))
        result.append((item[2], text[item.end():end].strip()))
    return result


def labels(body, names, where):
    positions = []
    for name in names:
        require(body.count(name) == 1, where, "missing or repeated " + name)
        positions.append(body.index(name))
    require(positions == sorted(positions), where, "labels out of order")
    ends = positions[1:] + [len(body)]
    values = [body[start + len(name):end].strip(" *\n\t") for name, start, end in zip(names, positions, ends)]
    require(all(values), where, "empty teaching or answer field")
    return values


def rows(text):
    return [[cell.strip() for cell in line.strip().strip("|").split("|")]
            for line in text.splitlines() if line.startswith("|") and line.rstrip().endswith("|")]


def links(text, document):
    targets = set()
    for match in LOCAL_LINK.finditer(text):
        raw = match[1].strip("<>")
        parts = urlsplit(raw)
        if parts.scheme or parts.netloc or not parts.path:
            continue
        resolved = (document.parent / unquote(parts.path)).resolve()
        require(ROOT in resolved.parents and resolved.is_file(), document.name, "broken link " + raw)
        targets.add(resolved.relative_to(ROOT).as_posix())
    return targets


def inventory():
    english_files = [folder + "/" + name + ".md" for folder, names in NAMES.items() for name in names]
    text_by_folder = {folder: [] for folder in NAMES}
    readme = ROOT / "README.md"
    nav = links(readme.read_text(encoding="utf-8"), readme)
    md_links = {path for path in nav if path.endswith(".md")} | {"README.md"}
    original = {"README.md", "00-书单网课与避坑指南.md"}
    for mask, count in (("01-数学-*/*.md", 6), ("02-数学-*/*.md", 4), ("03-数学-*/*.md", 5)):
        found = list(ROOT.glob(mask))
        require(len(found) == count, "navigation", "unexpected inventory under " + mask)
        original.update(p.relative_to(ROOT).as_posix() for p in found)
    require(len(md_links) == 32 and md_links == original | set(english_files), "README.md", "expected 32 unique documents including README")
    for path in english_files:
        doc = ROOT / path
        text = doc.read_text(encoding="utf-8")
        location = doc.name
        require(len(text.encode("utf-8")) >= 4800 and len(HAN.findall(text)) >= 100, location, "too little study material")
        require(not re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]|锟斤拷|ï¿½|Ãƒ", text), location, "damaged text")
        for i, line in enumerate(text.splitlines(), 1):
            lazy = LAZY.search(line)
            require(not lazy, "{}:{}".format(location, i), "placeholder " + (lazy[0] if lazy else ""))
            for dollar in re.finditer(r"(\\*)\$", line):
                require(len(dollar[1]) % 2 == 1, "{}:{}".format(location, i), "unescaped dollar")
        links(text, doc)
        text_by_folder[doc.parent.name].append(text)
    print("PASS 15 UTF-8 English files; all README local links resolve (32 documents including README)")
    print("PASS English files contain substantive text, no placeholders, damaged text or bare dollar signs")
    return text_by_folder


def lectures(docs):
    total = 0
    for name, doc in zip(NAMES[LECTURES], docs):
        lessons = headings(doc, 2)
        require(lessons, name, "no teaching sections")
        for title, body in lessons:
            fields = labels(body, TEACH, title)
            require(all(len(v) >= 6 for v in fields) and SCOPE.search(fields[1]), title, "exam scope missing in scoring field")
        total += len(lessons)

    vocab = headings(docs[1], 2)
    roots = [r for r in rows(vocab[1][1]) if r[0].isdigit()]
    secondary = [r for r in rows(vocab[2][1]) if r[0].isdigit()]
    require(len(roots) >= 20 and len({r[1] for r in roots}) == len(roots), "roots", "need 20 distinct families")
    for r in roots:
        require(len(r) == 3 and 3 <= len(r[2].split("；")) <= 4, "roots " + r[0], "need 3-4 decompositions")
    require(len(secondary) >= 30 and len({r[1] for r in secondary}) == len(secondary), "word senses", "need 30 different words")
    for r in secondary:
        require(len(r) == 6 and r[2] != r[3] and len(words(r[4])) >= 3 and HAN.search(r[5]), "word senses " + r[0], "need two senses and a bilingual sentence")
    themes = [body for name, body in vocab if name.startswith("核心词表 ")]
    require(len(themes) == 8, "vocabulary", "need eight themes")
    entries = []
    for i, body in enumerate(themes):
        group = [r for r in rows(body) if r[0].isdigit()]
        require(len(group) == 25, "theme {}".format(i + 1), "need 25 rows")
        for r in group:
            require(len(r) == 7 and all(r) and re.fullmatch(r"/[^/]+/", r[2]) and HAN.search(r[3]) and HAN.search(r[4])
                    and len(words(r[5])) >= 3 and HAN.search(r[6]), "word " + r[0], "missing IPA, part of speech, meaning or bilingual example")
        entries.extend(group)
    numbered([int(r[0]) for r in entries], 200, "core vocabulary")
    require(len({r[1].casefold() for r in entries}) == 200, "core vocabulary", "duplicate headword")
    cases = headings(docs[2], 2, r"第\d+句.*")
    numbered([int(re.match(r"第(\d+)", title)[1]) for title, _ in cases], 20, "worked sentences")
    taught = []
    for name, body in cases:
        fields = labels(body, ["**" + tag + "**" for tag in ("原句", "主干", "切块", "直译", "顺译", "避坑")], name)
        require(len(words(fields[0])) >= 12, name, "missing full English sentence")
        taught.append(fields[0].strip())
    writing = headings(docs[5], 2)
    models = [(name, body) for name, body in writing if "### 完整范文" in body]
    require(len(models) == 10, "writing guide", "need ten models")
    for i, (name, body) in enumerate(models):
        parts = dict(headings(body, 3))
        require("逐句翻译与拆解" in parts, name, "missing writing notes")
        bounds = (85, 120) if i < 6 else (160, 200) if i < 8 else (140, 180)
        annotated_text(parts["完整范文"], parts["逐句翻译与拆解"], name, bounds)
    require(len([r for r in rows(writing[-1][1]) if r[0].isdigit()]) >= 30, "writing guide", "need 30 expression upgrades")
    print("PASS 6 lectures, {} four-step teaching sections; 20 roots, 30 secondary senses, 8 x 25 core entries".format(total))
    print("PASS 20 worked sentences; 6 letter/notice models, 4 essays and 30 expression upgrades")
    return taught

def halves(doc, where):
    split = dict(headings(doc, 2))
    require("试题" in split and "解析" in split and doc.index("## 试题") < doc.index("## 解析"), where, "need separate paper followed by solutions")
    return split["试题"], split["解析"]


def questions(text, count, where):
    items = [(int(title[1:]), body) for title, body in headings(text, 4, r"Q\d+")]
    numbered([n for n, _ in items], count, where)
    require(all(body for _, body in items), where, "empty question")
    return dict(items)


def options(text):
    return re.findall(r"^- ([A-G])\.[ \t]+(.+)$", text, re.M)


def canonical(text):
    return " ".join(unicodedata.normalize("NFKC", text).replace("’", "'").replace("“", '"').replace("”", '"').split())


def option_map(items, letters, where):
    require([k for k, _ in items] == list(letters), where, "expected options " + letters)
    require(len({canonical(v).casefold() for _, v in items}) == len(items), where, "duplicate choices")
    return dict(items)


def field(body, name, where):
    hits = re.findall(r"^\*\*" + re.escape(name) + r"\*\*[ \t　]*(\S.*)$", body, re.M)
    require(len(hits) == 1, where, "need one nonempty " + name)
    return hits[0]


def choice(q, a, where, shared=None, translated_bank=False):
    choices = option_map(options(q), "ABCD", where) if shared is None else shared
    if shared is not None:
        require(not options(q), where, "unexpected private options for a shared bank")
    answer = field(a, "答案", where).strip()
    require(answer in choices, where, "answer letter is outside the option set")
    field(a, "定位", where)
    field(a, "理由", where)
    explained = option_map(options(a), "".join(choices), where + " explanations")
    for letter, explanation in explained.items():
        opening = canonical(choices[letter]).rstrip(".。")
        written = canonical(explanation)
        repeats_option = written.casefold().startswith(opening.casefold())
        require(repeats_option or translated_bank, where, "explanation refers to a different option " + letter)
        reason = written[len(opening):] if repeats_option else written
        require(HAN.search(reason) and (len(HAN.findall(reason)) >= 4 or len(words(reason)) >= 3),
                where, "missing an actual reason for " + letter)
    return answer


def passages(text, expected, where):
    found = headings(text, 3, r"Passage [A-Z0-9]+ \| .+")
    result = {}
    ids = []
    for heading, body in found:
        ident, title = heading[len("Passage "):].split(" | ", 1)
        ids.append(ident)
        result[ident] = (title, body)
    require(ids == list(expected), where, "expected passage IDs {}, got {}".format(expected, ids))
    return result


def paragraphs(body, suffix, where):
    matches = re.findall(r"^\*\*P(\d+)" + suffix + r"\*\*[ \t　]*(.+)$", body, re.M)
    require(matches, where, "no labeled paragraphs " + suffix)
    numbered([int(n) for n, _ in matches], len(matches), where + " paragraphs")
    return [p.strip() for _, p in matches]


def plain_source(text):
    text = re.sub(r"\(\d+\)\s*<u>(.*?)</u>", r"\1", text)
    return canonical(text)


def compare_passage(ident, paper_part, solution_part, bank, where):
    """Restore cloze blanks from the keyed answers before comparing the English paragraph pairs."""
    title, paper = paper_part
    answer_title, solution = solution_part
    where += "/" + ident
    require(title == answer_title and "生词急救" in solution, where, "title/dictionary mismatch")
    original = paragraphs(paper, "", where)
    translated_en = paragraphs(solution, " 英", where)
    translated_zh = paragraphs(solution, " 中", where)
    require(len(original) == len(translated_en) == len(translated_zh), where, "incomplete bilingual coverage")
    order = []
    def restore(match):
        number = int(match[1])
        require(number in bank, where, "unexpected blank {}".format(number))
        order.append(number)
        return bank[number]
    restored = []
    for i, (source, en, zh) in enumerate(zip(original, translated_en, translated_zh), 1):
        full = plain_source(BLANK.sub(restore, source))
        loc = where + "/P" + str(i)
        require(full == plain_source(en), loc, "English translation copy differs from restored question text")
        require(len(words(full)) >= 5, loc, "empty source paragraph")
        require(len(HAN.findall(zh)) >= max(7, len(words(full)) // 2), loc, "Chinese translation missing or implausibly short")
        require(not re.search(r"\.{3,}|…", full), loc, "incomplete source text")
        restored.append(full)
    require(order == list(bank), where, "missing, repeated or out-of-order cloze blanks")
    return title, restored


def score_table(doc, expected, where):
    pattern = r"(?:\d+(?:[–-]\d+)?|迷你写作)"
    table = [r for r in rows(doc.split("## ", 1)[0]) if re.fullmatch(pattern, r[0])]
    require(len(table) == len(expected), where, "missing/extra score row")
    total = Decimal(0)
    for row, (first, last, points) in zip(table, expected):
        require(len(row) == 4, where, "malformed score table")
        name = "迷你写作" if first == 0 else str(first) if first == last else "{}–{}".format(first, last)
        count, unit, block = map(Decimal, row[1:])
        require(row[0].replace("-", "–") == name and count == last-first+1 and unit == Decimal(str(points))
                and count * unit == block, where, "wrong scoring for " + row[0])
        total += block
    require(total == 100, where, "scored {} rather than 100".format(total))


def bank_for(part, where):
    before_questions = part[1].split("#### Q", 1)[0]
    return option_map(options(before_questions), "ABCDEFG", where)


def page_questions(part, first, last, where):
    ids = [int(title[1:]) for title, _ in headings(part[1], 4, r"Q\d+")]
    require(ids == list(range(first, last+1)), where, "passage/questions mismatch: {}".format(ids))


def range_check(passages_by_id, limits, where):
    counts = {}
    for ident, (lo, hi) in limits.items():
        count = sum(len(words(p)) for p in passages_by_id[ident][1])
        require(lo <= count <= hi, where + "/" + ident, "{} words, expected {}..{}".format(count, lo, hi))
        counts[ident] = count
    return counts


def key_table(solution, answers, where):
    key = []
    for r in rows(solution):
        if len(r) != 2 or not re.fullmatch(r"\d+–\d+", r[0]):
            continue
        first, last = map(int, r[0].split("–"))
        letters = r[1].split()
        require(first == len(key)+1 and last == len(key)+len(letters), where, "bad quick-key numbering")
        key.extend(letters)
    require(key == [answers[i] for i in range(1, 46)], where, "quick key and detailed answers disagree")


def paired_text(paper, solution, ids, ranges, choices, q, a, where):
    p = passages(paper, ids, where)
    s = passages(solution, ids, where + " solutions")
    key = {}
    texts = {}
    for ident in ids:
        shared = bank_for(p[ident], where + "/" + ident) if ident.startswith("NEW") else None
        translated_bank = False
        if shared:
            front = s[ident][1].split("#### Q", 1)[0]
            shared_rows = [r for r in rows(front) if len(r) == 3 and re.fullmatch(r"[A-G]", r[0])]
            if shared_rows:
                copy = option_map([(r[0], r[1]) for r in shared_rows], "ABCDEFG", where + " translated options")
                require(copy == shared and all(HAN.search(r[2]) for r in shared_rows), where, "incorrect bilingual option bank")
                translated_bank = True
        blanks = {}
        if ident in ranges:
            first, last = ranges[ident]
            page_questions(p[ident], first, last, where + "/" + ident)
            page_questions(s[ident], first, last, where + "/" + ident + " solutions")
            for i in range(first, last+1):
                if i not in choices:
                    continue
                key[i] = choice(q[i], a[i], "{} Q{}".format(where, i), shared, translated_bank)
                if ident == "CLOZE":
                    blanks[i] = dict(options(q[i]))[key[i]]
            if shared:
                require(len({key[i] for i in range(first, last+1)}) == last-first+1, where, "duplicate match in " + ident)
        texts[ident] = compare_passage(ident, p[ident], s[ident], blanks, where)
    return key, texts


def standard_fields(body, names, where):
    return labels(body, ["**" + tag + "**" for tag in names], where)


def graduate_practice(docs, taught):
    halves0, halves1, halves2, halves3 = [halves(doc, "practice L" + str(i)) for i, doc in enumerate(docs)]
    q0, a0 = (questions(part, 30, "L0") for part in halves0)
    multiple = 0
    for i in q0:
        where = "L0 Q{}".format(i)
        standard_fields(a0[i], ("答案", "题意", "定位", "理由", "避坑与迁移"), where)
        if options(q0[i]):
            multiple += 1
            choice(q0[i], a0[i], where)
        else:
            require(words(field(a0[i], "答案", where)), where, "missing model correction")
    require(multiple and multiple < 30, "L0", "need both selection and constructed responses")
    q1, a1 = (questions(part, 20, "L1") for part in halves1)
    for i in q1:
        standard_fields(a1[i], ("生词小词典", "切豆腐成分拆解", "直译", "顺译", "避坑与采分点"), "L1 Q{}".format(i))
    fingerprints = {tuple(w.lower() for w in words(s)) for s in list(taught) + list(q1.values())}
    require(len(fingerprints) == 40, "L1", "duplicate sentence within/between lectures and practice")
    print("PASS L0 30/30 ({} multiple choice); L1 20/20 five-part translations; 40 distinct sentences".format(multiple))
    q2, a2 = (questions(part, 20, "L2") for part in halves2)
    ranges = {ident: (5*n+1, 5*n+5) for n, ident in enumerate(READINGS)}
    _, readings = paired_text(*halves2, READINGS, ranges, set(q2), q2, a2, "L2")
    counts = range_check(readings, {ident: (330, 400) for ident in READINGS}, "L2")
    for first, last in ranges.values():
        reasons = "\n".join(a2[i] for i in range(first, last+1)).replace("【句意题】", "【词义题】")
        tags = set(re.findall(r"【(细节题|词义题|推理题|态度题|主旨题)】", reasons))
        require(len(tags) == 5, "L2 Q{}".format(first), "five question types required per text")
    print("PASS L2 4 readings ({} words), 20/20 questions, five types per passage and full translations".format("/".join(map(str, counts.values()))))
    q3, a3 = (questions(part, 22, "L3") for part in halves3)
    ranges = {"CLOZE": (1, 10), "NEW1": (11, 15), "NEW2": (16, 20)}
    paired_text(*halves3, tuple(ranges), ranges, set(range(1, 21)), q3, a3, "L3")
    for n in (21, 22):
        draft, edits, final = standard_fields(a3[n], ("病句初稿", "红笔批改", "升格定稿"), "L3 Q{}".format(n))
        revisions = re.findall(r"^\*\*第(\d+)句\*\*", edits, re.M)
        numbered(list(map(int, revisions)), len(revisions), "L3 red pen")
        originals = re.findall(r"^\*\*第\d+句\*\* 原句 “(.+?)”", edits, re.M)
        corrected = re.findall(r"^改成 “(.+?)”", edits, re.M)
        require(len(originals) == len(corrected) == len(revisions)
                and canonical(" ".join(originals)) in canonical(draft)
                and canonical(" ".join(corrected)) in canonical(final), "L3 Q{}".format(n), "corrections must match each draft and final sentence")
        require(len(revisions) >= 5 and len(words(draft)) >= 45 and len(words(final)) >= (85 if n == 21 else 140), "L3 Q{}".format(n), "short draft, corrections or final model")
    print("PASS L3 cloze 10/10, heading/speaker matches 5/5 + 5/5, 2 annotated writing revisions")
    return readings

def diagnostic(doc):
    where = "diagnostic"
    score_table(doc, [(1, 10, 2), (11, 18, 3), (19, 22, 6), (23, 25, 4), (0, 0, 20)], where)
    p, s = halves(doc, where)
    q, a = [questions(part, 25, where) for part in (p, s)]
    for part in (p, s):
        blocks = re.split(r"^### 第([一二三四])块[^\n]*\n", part, flags=re.M)
        require(blocks[1::2] == list("一二三四"), where, "need four test blocks in order")
        for block, (first, last) in zip(blocks[2::2], [(1, 10), (11, 18), (19, 22), (23, 25)]):
            ids = [int(title[1:]) for title, _ in headings(block, 4, r"Q\d+")]
            require(ids == list(range(first, last+1)), where, "question displaced from its diagnostic block")
    for i in range(1, 19):
        choice(q[i], a[i], "diagnostic Q{}".format(i))
    paired_text(p, s, ("R1",), {"R1": (19, 22)}, set(range(19, 23)), q, a, where)
    for i in range(23, 26):
        loc = "diagnostic Q{}".format(i)
        field(a[i], "答案", loc)
        scheme = field(a[i], "采分点", loc)
        points = [Decimal(n) for n in re.findall(r"(\d+(?:\.\d+)?)\s*分", scheme.partition("。")[0])]
        require(len(points) >= 2 and sum(points) == 4, loc, "translation rubric must allocate 4 points")
    for part in (p, s):
        require(len(headings(part, 4, "迷你写作")) == 1, where, "need one separately scored writing task")
    model = headings(s, 4, "迷你写作")[0][1]
    rubric = [r for r in rows(model) if len(r) == 3 and r[-1].isdigit() and r[0] != "合计"]
    require(len(rubric) >= 4 and sum(int(r[-1]) for r in rubric) == 20, where, "writing rubric must allocate 20 points")
    require("45" in doc[:900] and all(re.search(band + r"\s*分", doc) for band in ("0–39", "40–59", "60–79", "80–100")), where, "time or diagnostic bands missing")
    print("PASS diagnostic 25/25 + separate writing; 20 + 24 + 24 + 12 + 20 = 100; four study routes")


def annotated_text(essay, notes, where, bounds):
    pairs = [(r[1], r[2]) for r in rows(notes) if len(r) == 3 and r[0].isdigit()]
    if not pairs:
        pairs = re.findall(r"^\d+\.\s+(.+?)　+(.+)$", notes, re.M)
    require(len(pairs) >= 4 and all(HAN.search(zh) for _, zh in pairs), where, "missing bilingual sentence notes")
    continuous = canonical(" ".join(en for en, _ in pairs))
    require(continuous in canonical(essay), where, "sentence analysis does not match the model wording/order")
    require(bounds[0] <= len(words(continuous)) <= bounds[1], where, "model outside word range")
    return continuous


def explained_models(body, where, bounds):
    sections = headings(body, 5, r"(?:保底范文|高分范文)")
    require([name for name, _ in sections] == ["保底范文", "高分范文"] and "审题清单" in body, where, "need task analysis and both sample levels")
    for name, sample in sections:
        require("**逐句解剖**" in sample, where, name + " lacks sentence notes")
        essay, notes = sample.split("**逐句解剖**", 1)
        continuous = annotated_text(essay, notes, where + " " + name, bounds)
        # Ensure unannotated prose was not tacked onto a letter before/after the explained sentences.
        extra = canonical(essay).replace(continuous, "")
        extra = re.sub(r"Dear [^,]+,|Yours (?:sincerely|faithfully),?|Li Ming", "", extra, flags=re.I)
        require(len(words(extra)) <= 3, where, name + " contains prose missing from sentence notes")


def mock(paper, solution, version):
    one = version == 1
    where = "English " + ("I" if one else "II")
    end = 52 if one else 48
    scores = [(1, 20, .5), (21, 40, 2), (41, 45, 2)]
    scores += [(46, 50, 2), (51, 51, 10), (52, 52, 20)] if one else [(46, 46, 15), (47, 47, 10), (48, 48, 15)]
    score_table(paper, scores, where)
    require("180" in paper[:1000] and "100" in paper[:1000], where, "missing duration/total")
    q, a = (questions(part, end, where) for part in (paper, solution))
    require("**答案**" not in paper, where, "test paper contains answer labels")
    sections = headings(paper, 2, r"Section [IV]+\b.*")
    section_nums = [re.match(r"Section ([IV]+)\b", title)[1] for title, _ in sections]
    require(section_nums == (["I", "II", "III"] if one else ["I", "II", "III", "IV"]), where, "wrong section layout")
    spans = [(1, 20), (21, 50), (51, 52)] if one else [(1, 20), (21, 45), (46, 46), (47, 48)]
    for section, (first, last) in zip(sections, spans):
        page_questions(section, first, last, where + " " + section[0])
    ranges = {"CLOZE": (1, 20), "NEW": (41, 45), "TRANS": (46, 50 if one else 46)}
    ranges.update({ident: (21+n*5, 25+n*5) for n, ident in enumerate(READINGS)})
    key, full = paired_text(paper, solution, PASSAGE_IDS, ranges, set(range(1, 46)), q, a, where)
    key_table(solution, key, where)
    limits = {ident: ((350, 430) if one else (320, 400)) for ident in READINGS}
    limits.update(CLOZE=(240, 300) if one else (280, 350), NEW=(500, 600) if one else (450, 550),
                  TRANS=(350, 420) if one else (140, 165))
    sizes = range_check(full, limits, where)
    reading_total = sum(sizes[ident] for ident in READINGS)
    require((1600 <= reading_total <= 1700) if one else (1500 <= reading_total <= 1600), where, "wrong combined reading length")
    for ident in PASSAGE_IDS[:-1]:
        first, last = ranges[ident]
        for i in range(first, last+1):
            loc = where + " Q" + str(i)
            cite = re.fullmatch(r"P(\d+)\s*·\s*(.+)", field(a[i], "定位", loc))
            require(cite and 1 <= int(cite[1]) <= len(full[ident][1]), loc, "missing cited paragraph")
            quote = canonical(cite[2]).strip('"')
            require(quote in full[ident][1][int(cite[1])-1], loc, "cited words do not occur in the named paragraph")
    if one:
        require("图画及配文" in q[52] and len(HAN.findall(q[52])) >= 45, where, "picture description or caption missing")
        underlined = re.findall(r"\((\d+)\)\s*<u>([^<\n]+)</u>", paper)
        require([int(n) for n, _ in underlined] == list(range(46, 51)), where, "need five numbered underlined sentences")
        for n, sentence in underlined:
            body = a[int(n)]
            require(canonical(sentence) in canonical(field(body, "定位", where)) and "切豆腐" in body and "采分点" in body, where + " Q" + n, "wrong translation or missing marking scheme")
    else:
        marks = re.findall(r"共\s*(\d+)\s*分", "\n".join(r[-1] for r in rows(a[46]) if r[0].isdigit()))
        require(len(marks) >= 3 and sum(map(int, marks)) == 15, where, "sentence-by-sentence translation marks do not add to 15")
        chart = [r for r in rows(q[48]) if len(r) > 1 and all(re.fullmatch(r"\d+%", cell) for cell in r[1:])]
        require(len(chart) >= 3 and chart[-1][0] == "Total", where, "missing chart categories or totals")
        require(len({len(r) for r in chart}) == 1 and len(chart[-1]) >= 3, where, "inconsistent chart columns")
        for column in zip(*(r[1:] for r in chart)):
            percentages = [int(c[:-1]) for c in column]
            require(sum(percentages[:-1]) == percentages[-1] == 100, where, "chart shares must sum to 100 percent")
    explained_models(a[end-1], where + " short writing", (85, 120))
    explained_models(a[end], where + " essay", (160, 200) if one else (140, 180))
    nums = "/".join(str(sizes[ident]) for ident in READINGS)
    print("PASS {} {}/{}; 100 points; words: cloze {}, reading {}, matching {}, translation {}".format(
        where, end, end, sizes["CLOZE"], nums, sizes["NEW"], sizes["TRANS"]))
    print("PASS {} 45/45 keys and exact source locations; all 195 option explanations; {} bilingual paragraphs; 4 annotated models".format(
        where, sum(len(ps) for _, ps in full.values())))
    return full


def independent(collections):
    """Ignore punctuation and case, detect identical titles/paragraphs and heavily reused prose."""
    titles, paragraphs_seen, texts = set(), set(), []
    for group in collections:
        for title, paragraphs_in_passage in group.values():
            title_key = tuple(w.lower() for w in words(title))
            require(title_key not in titles, title, "duplicate passage title")
            titles.add(title_key)
            shingles = set()
            for para in paragraphs_in_passage:
                tokens = tuple(w.lower() for w in words(para))
                require(tokens not in paragraphs_seen, title, "duplicate paragraph")
                paragraphs_seen.add(tokens)
                shingles.update(tokens[i:i+10] for i in range(len(tokens)-9))
            for other_title, other in texts:
                smaller = min(len(shingles), len(other))
                require(not smaller or len(shingles & other) < .60 * smaller, title, "substantial text reuse from " + other_title)
            texts.append((title, shingles))
    print("PASS {} independent passages; no repeated titles/paragraphs or substantially copied text".format(len(titles)))


def main():
    docs = inventory()
    taught = lectures(docs[LECTURES])
    training = graduate_practice(docs[PRACTICE], taught)
    diagnostic(docs[EXAMS][0])
    first = mock(*docs[EXAMS][1:3], version=1)
    second = mock(*docs[EXAMS][3:5], version=2)
    independent((first, second, training))
    command = [sys.executable, str(ROOT / "scripts" / "verify_math_pack.py")]
    # Inherit the console for failures only. Avoid a second, identical 15-line success report.
    run = subprocess.run(command, cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if run.returncode:
        sys.stdout.flush()
        sys.stderr.buffer.write(run.stdout + run.stderr)
        raise InvalidPack("math regression exited {}".format(run.returncode))
    require(b"Verified 154/154 problems" in run.stdout, "math regression", "incomplete maths report")
    print("PASS math regression (same Python, exit 0, 154/154 problems)")
    print("English pack verified.")


if __name__ == "__main__":
    try:
        main()
    except (InvalidPack, OSError, UnicodeError, ArithmeticError) as error:
        print("FAIL " + str(error), file=sys.stderr)
        sys.exit(1)
