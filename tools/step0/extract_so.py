"""Step 0: extract every SO report, recompute all numbers, compare with the reported ones.

Writes (no student names anywhere):
  tools/step0/out/so_summary.json          SOs, PIs, sources, X, W, n, P per term
  tools/step0/out/fixtures/<term>_SO<n>.json  anonymized ratings (Student 001...) for the acceptance tests
Prints a check report. Names are used in memory only, to count roster overlaps between reports.
Usage: python tools/step0/extract_so.py reference_forms/so_reports
"""
import json, random, re, sys
from decimal import Decimal, ROUND_HALF_UP
from fractions import Fraction as F
from itertools import combinations
from pathlib import Path

from docx import Document
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph

THRESH, MAX = 4, 6
OUT = Path(__file__).parent / "out"
ROW = re.compile(r"^(\d{1,3})\.\s*(.+)$")
PI_PARA = re.compile(
    r"In performance indicator No\. (\d+), the evaluation result shows that ([\d.]+)% \((\d+) out of (\d+)\).*?"
    r"mean rating of ([\d.]+) \(([\d.]+)% of the maximum score\)\.(.*)$")


def fmt(x, pct=False):  # display rule: 2 decimals, half-up on the exact value
    d = (Decimal(x.numerator) / Decimal(x.denominator)).quantize(Decimal("0.01"), ROUND_HALF_UP)
    return f"{d}%" if pct else str(d)


def num(s):
    s = s.strip()
    try:
        return F(s)
    except ValueError:
        return None


def cells(row):
    out, prev = [], None
    for c in row.cells:
        if c._tc is not prev:
            out.append(c.text.strip())
        prev = c._tc
    return out


def code_of(label):
    m = re.search(r"\(([A-Z]{2,5} \d{3}[A-Z]?)\)", label)
    return m.group(1) if m else None


def section_of(label):
    m = re.search(r"(?:Section\s*|\bS)(\d+)", label)
    return m.group(1) if m else None


def parse(path):
    d = Document(path)
    rep = {"file": path.name, "blocks": [], "sources": [], "pi_tables": [], "solution": [], "comparison": None,
           "signatories": None, "texts": {}}
    head, cur = {}, None
    for el in d.element.body.iterchildren():
        if el.tag == qn("w:p"):
            t = Paragraph(el, d).text.strip()
            if not t:
                continue
            if t.startswith("Source of Assessment"):
                head = {}  # new course block: forget the previous block's Level of Contribution
            for key in ("Source of Assessment", "Level of Contribution", "Time of Data Collection"):
                if t.startswith(key):
                    head[key] = t.split(":", 1)[1].strip()
            if t.startswith("Student Outcome ("):
                rep["so_number"] = int(re.search(r"\((\d)\)", t).group(1))
                rep["so_statement"] = t.split(":", 1)[1].strip()
            m = PI_PARA.search(t)
            if m and cur is not None:
                tail = m.group(7)
                u = re.search(r"(\d+) students? obtained an Unsatisfactory", tail)
                a = re.search(r"(\d+) students? \(([\d.]+)%\) (?:were|was) rated exactly", tail)
                cur["reported_paras"][int(m.group(1))] = {
                    "pct": m.group(2) + "%", "P": int(m.group(3)), "n": int(m.group(4)), "mean": m.group(5),
                    "mean_pct": m.group(6) + "%", "unsat": int(u.group(1)) if u else 0,
                    "at4": int(a.group(1)) if a else 0, "at4_pct": (a.group(2) + "%") if a else None}
            if t.startswith("Degree of Attainment =") or t.startswith("="):
                rep["solution"].append(t)
            m = re.search(r"combined mean rating is ([\d.]+) out of 6, or ([\d.]+)%", t)
            if m:
                rep["combined_mean"] = (m.group(1), m.group(2) + "%")
            m = re.search(r"Target Level of Attainment for SO \(\d\): (\d+)%", t)
            if m:
                rep["target"] = int(m.group(1))
            m = re.search(r"\b(ATTAINED|NOT ATTAINED)\b", t)
            if m and t.startswith("Conclusion"):
                rep["verdict"] = m.group(1)
            if t.startswith("Calculation of Degree"):
                cur = None
            continue
        if el.tag != qn("w:tbl"):
            continue
        rows = [cells(r) for r in Table(el, d).rows]
        h = rows[0][0]
        if h == "Students":
            pis = rows[1][1:]
            blk = {"source": head.get("Source of Assessment"), "level": head.get("Level of Contribution"),
                   "time": head.get("Time of Data Collection"), "pis": pis, "students": [], "groups": [],
                   "reported": {}, "reported_paras": {}}
            group = None
            for r in rows[2:]:
                m = ROW.match(r[0])
                if len(r) == 1 or (not m and "students)" in r[0]):
                    group = r[0]
                    blk["groups"].append(r[0])
                elif m and len(r) == len(pis) + 1:
                    blk["students"].append({"no": int(m.group(1)), "name": m.group(2), "group": group,
                                            "ratings": [num(x) for x in r[1:]], "raw": r[1:]})
                else:
                    blk["reported"][r[0]] = r[1:]
            rep["blocks"].append(blk)
            cur = blk
        elif h == "Sources of Data":
            for r in rows[1:]:
                if r[0].startswith("Σ"):
                    rep["sum_nx"] = r[-1]
                else:
                    rep["sources"].append({"label": r[0], "N": int(r[1]), "X": r[2], "n": int(r[3]), "nX": r[4]})
        elif len(rows[0]) > 1 and rows[0][1] == "Performance Indicator":
            rep["pi_tables"].append({"label": h, "rows": [{"pi": r[0], "p": r[1], "W": r[2], "n": int(r[3]), "P": int(r[4])}
                                                          for r in rows[1:]]})
        elif h == "Comparison Item":
            rep["comparison"] = rows
        elif "Prepared by" in h:
            rep["signatories"] = [[x.strip() for x in c.split("\n") if x.strip()] for c in rows[0]]
    for s in d.sections:
        rep["footer"] = " ".join(p.text for p in s.footer.paragraphs if p.text.strip()) or None
    return rep


def stats(students, k):
    out = []
    for j in range(k):
        v = [s["ratings"][j] for s in students if s["ratings"][j] is not None]
        n = len(v)
        P = sum(1 for x in v if x >= THRESH)
        mean = sum(v, F(0)) / n
        out.append({"n": n, "P": P, "pct": F(P * 100, n), "mean": mean, "mean_pct": mean * 100 / MAX,
                    "at4": sum(1 for x in v if x == THRESH), "unsat": sum(1 for x in v if x < THRESH)})
    return out


def weights(ws):
    w = [F(x) for x in ws]
    if len(set(ws)) == 1:  # equal weights: 0.33 shown means 1/3
        return [F(1, len(ws))] * len(ws)
    return w


def check(rep, log):
    bad = 0

    def cmp(what, got, exp):
        nonlocal bad
        if str(got) != str(exp):
            bad += 1
            log.append(f"   DIFF {what}: computed {got} | reported {exp}")

    # per-course blocks
    for b in rep["blocks"]:
        k = len(b["pis"])
        st = stats(b["students"], k)
        b["stats"] = st
        R = b["reported"]
        keys = list(R)
        for j, s in enumerate(st):
            tag = f"{code_of('(' + b['source'].split(' – ')[0] + ')') or b['source'][:12]} PI{j + 1}"
            cmp(tag + " n", s["n"], R[keys[0]][j])
            cmp(tag + " P", s["P"], R[keys[1]][j])
            cmp(tag + " P/n", fmt(s["pct"], True), R[keys[2]][j])
            cmp(tag + " mean", fmt(s["mean"]), R[keys[3]][j])
            cmp(tag + " mean%", fmt(s["mean_pct"], True), R[keys[4]][j])
            p = b["reported_paras"].get(j + 1)
            if p:
                cmp(tag + " text P", s["P"], p["P"]); cmp(tag + " text n", s["n"], p["n"])
                cmp(tag + " text pct", fmt(s["pct"], True), p["pct"])
                cmp(tag + " text mean", fmt(s["mean"]), p["mean"]); cmp(tag + " text mean%", fmt(s["mean_pct"], True), p["mean_pct"])
                cmp(tag + " text unsat", s["unsat"], p["unsat"]); cmp(tag + " text at4", s["at4"], p["at4"])
                if p["at4_pct"]:
                    cmp(tag + " text at4%", fmt(F(s["at4"] * 100, s["n"]), True), p["at4_pct"])
        if b["groups"]:
            for g in b["groups"]:
                cnt = int(re.search(r"\((\d+) students\)", g).group(1))
                cmp(f"group size '{g}'", sum(1 for s in b["students"] if s["group"] == g), cnt)
        nos = [s["no"] for s in b["students"]]
        cmp("row numbering 1..N continuous", nos == list(range(1, len(nos) + 1)), True)

    # sources -> students (a source may be a whole course or one section of it)
    def students_for(label):
        code = code_of(label)
        for b in rep["blocks"]:
            if code and code in b["source"]:
                sec = section_of(label.split(")")[-1]) if "Section" in label.split(")")[-1] else None
                if sec:
                    return b, [s for s in b["students"] if s["group"] and section_of(s["group"]) == sec]
                return b, b["students"]
        raise KeyError(label)

    num_sum, den_sum, cm_num = F(0), F(0), F(0)
    course_rows = []
    rep["source_students"] = []
    for src, pt in zip(rep["sources"], rep["pi_tables"]):
        b, studs = students_for(src["label"])
        rep["source_students"].append((rep["blocks"].index(b), studs))
        X = F(src["X"])
        W = weights([r["W"] for r in pt["rows"]])
        st = stats(studs, len(b["pis"]))
        n_i = st[0]["n"]
        cmp(f"{src['label']} N", len(studs), src["N"]); cmp(f"{src['label']} n", n_i, src["n"])
        cmp(f"{src['label']} nX", fmt(X * n_i), src["nX"])
        for j, r in enumerate(pt["rows"]):
            cmp(f"{src['label']} W-table P{j + 1} n", st[j]["n"], r["n"]); cmp(f"{src['label']} W-table P{j + 1} P", st[j]["P"], r["P"])
        wp = sum((W[j] * st[j]["P"] for j in range(len(W))), F(0))
        att = sum((W[j] * F(st[j]["P"], st[j]["n"]) for j in range(len(W))), F(0)) * 100
        cmean = sum((W[j] * st[j]["mean_pct"] for j in range(len(W))), F(0))
        num_sum += X * wp
        den_sum += X * n_i
        cm_num += n_i * X * cmean
        course_rows.append((src["label"], att, cmean, X * wp))
    doa = num_sum / den_sum * 100
    comb = cm_num / den_sum
    rep["computed"] = {"doa": doa, "combined_mean_pct": comb, "courses": course_rows}
    cmp("Σ nX", fmt(den_sum), rep.get("sum_nx"))
    last = rep["solution"][-1] if rep["solution"] else ""
    m = re.search(r"= ([\d.]+) ÷ ([\d.]+) × 100 = ([\d.]+)%", last)
    if m:
        cmp("solution numerator", fmt(num_sum), m.group(1)); cmp("solution denominator", fmt(den_sum), m.group(2))
        cmp("DEGREE OF ATTAINMENT", fmt(doa, True), m.group(3) + "%")
    mid = next((s for s in rep["solution"] if s.startswith("= (")), "")
    parts = re.findall(r"[\d.]+", mid.split("÷")[0]) if mid else []
    for (lab, _, _, xp), p in zip(course_rows, parts):
        cmp(f"solution term {lab}", fmt(xp), p)
    if "combined_mean" in rep:
        cmp("combined mean /6", fmt(comb * MAX / 100), rep["combined_mean"][0])
        cmp("combined mean %", fmt(comb, True), rep["combined_mean"][1])
    if rep["comparison"]:
        last = rep["comparison"][-1]
        for i, (lab, att, cmean, _) in enumerate(course_rows):
            cmp(f"course attainment {lab}", fmt(att, True), last[1 + 2 * i])
            cmp(f"course mean {lab}", fmt(cmean, True), last[2 + 2 * i])
    verdict = "ATTAINED" if doa >= rep.get("target", 80) else "NOT ATTAINED"
    cmp("verdict", verdict, rep.get("verdict"))
    return bad


def anonymized(rep, seed):
    """Course blocks with Student 001... ids, students shuffled within their section group (so the order says
    nothing about the alphabetical class list), and each source's student ids."""
    rng = random.Random(seed)
    out, new_id = [], {}
    for b in rep["blocks"]:
        groups = {}
        for s in b["students"]:
            groups.setdefault(s["group"], []).append(s)
        studs = []
        for g in groups.values():
            g = g[:]
            rng.shuffle(g)
            studs += g
        rows = []
        for i, s in enumerate(studs):
            new_id[id(s)] = f"Student {i + 1:03d}"
            rows.append({"id": new_id[id(s)], "group": s["group"], "ratings": s["raw"]})
        out.append({"source": b["source"], "pis": b["pis"], "students": rows})
    for k, (bi, studs) in enumerate(rep["source_students"]):
        out_src = rep["sources"][k]
        out_src_ids = [new_id[id(s)] for s in studs]
        out_src["block"], out_src["students"] = bi, out_src_ids
    return out


def main(root):
    root = Path(root)
    OUT.mkdir(exist_ok=True); (OUT / "fixtures").mkdir(exist_ok=True)
    reps, log, summary = [], [], {"terms": {}}
    for f in sorted(root.rglob("*.docx")):
        rep = parse(f)
        term = "1st Sem SY 2025-2026" if "1st_Sem" in f.name else "2nd Sem SY 2025-2026"
        rep["term"] = term
        log.append(f"== {f.name}")
        bad = check(rep, log)
        c = rep["computed"]
        log.append(f"   -> DoA {fmt(c['doa'], True)}, combined mean {fmt(c['combined_mean_pct'] * 6 / 100)} ({fmt(c['combined_mean_pct'], True)}), "
                   f"{'ALL NUMBERS MATCH' if bad == 0 else str(bad) + ' DIFFERENCES'}")
        reps.append(rep)
        # summary (no names)
        summary["terms"].setdefault(term, {})[f"SO{rep['so_number']}"] = {
            "so_statement": rep["so_statement"], "target_pct": rep.get("target"), "verdict": rep.get("verdict"),
            "degree_of_attainment": fmt(c["doa"], True), "combined_mean_pct": fmt(c["combined_mean_pct"], True),
            "footer": rep.get("footer"), "signatories": rep["signatories"],
            "blocks": [{"source": b["source"], "level_of_contribution": b["level"], "time": b["time"],
                        "pi_headers": b["pis"], "section_groups": b["groups"], "students": len(b["students"]),
                        "non_integer_ratings": sum(1 for s in b["students"] for x in s["ratings"] if x is not None and x.denominator != 1),
                        "blank_ratings": sum(1 for s in b["students"] for x in s["ratings"] if x is None)}
                       for b in rep["blocks"]],
            "sources": [{**s, "weights": [r["W"] for r in pt["rows"]], "P": [r["P"] for r in pt["rows"]],
                         "pi_statements": [r["pi"] for r in pt["rows"]]}
                        for s, pt in zip(rep["sources"], rep["pi_tables"])]}
        fx = {"term": term, "so": rep["so_number"], "threshold": THRESH, "max": MAX,
              "sources": [{"label": s["label"], "X": s["X"], "weights": [r["W"] for r in pt["rows"]]}
                          for s, pt in zip(rep["sources"], rep["pi_tables"])],
              "courses": anonymized(rep, f"{term} SO{rep['so_number']}"),
              "expected": {"degree_of_attainment": fmt(c["doa"], True), "combined_mean": fmt(c["combined_mean_pct"] * 6 / 100),
                           "combined_mean_pct": fmt(c["combined_mean_pct"], True)},
              # Every number as printed in the report, for the app's acceptance tests.
              "reported": {
                  "blocks": [{"level": b["level"], "time": b["time"], "groups": b["groups"],
                              "summary": [v for v in b["reported"].values()], "paras": b["reported_paras"]} for b in rep["blocks"]],
                  "table1": rep["sources"], "sum_nx": rep.get("sum_nx"),
                  "pi_tables": [[{"W": r["W"], "n": r["n"], "P": r["P"]} for r in pt["rows"]] for pt in rep["pi_tables"]],
                  "solution": rep["solution"], "combined_mean": rep.get("combined_mean"),
                  "comparison": rep["comparison"], "target": rep.get("target"), "verdict": rep.get("verdict")}}
        (OUT / "fixtures" / f"{term.replace(' ', '_')}_SO{rep['so_number']}.json").write_text(json.dumps(fx, indent=1), encoding="utf-8")
    (OUT / "so_summary.json").write_text(json.dumps(summary, indent=1, ensure_ascii=False), encoding="utf-8")

    # roster / rating overlap between course blocks (names compared in memory, only counts printed)
    log.append("== Overlap between course blocks (same name; same name AND identical ratings)")
    blocks = [(f"{r['term'][:3]} SO{r['so_number']} {b['source'].split(' – ')[0]}", b) for r in reps for b in r["blocks"]]
    norm = lambda s: re.sub(r"[^A-Z]", "", s.upper())
    for (la, a), (lb, b) in combinations(blocks, 2):
        na = {norm(s["name"]): s["raw"] for s in a["students"]}
        nb = {norm(s["name"]): s["raw"] for s in b["students"]}
        same = set(na) & set(nb)
        ident = sum(1 for k in same if na[k] == nb[k])
        pos = sum(1 for x, y in zip(a["students"], b["students"]) if x["raw"] == y["raw"])
        if (ident and len(a["pis"]) == len(b["pis"])) or pos > 0.5 * min(len(a["students"]), len(b["students"])):
            log.append(f"   {la} [{len(a['students'])}] vs {lb} [{len(b['students'])}]: same names {len(same)}, "
                       f"same name+ratings {ident}, same ratings at same row no. {pos}")
    sys.stdout.reconfigure(encoding="utf-8")
    print("\n".join(log))


if __name__ == "__main__":
    main(sys.argv[1])
