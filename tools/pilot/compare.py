"""Compare a generated SO report with its reference, text and layout (Step 6; used by tools/pilot/run.ts).
Student names are masked in both (the generated one uses Student 001...; the fixture is shuffled within each
section, so rows are compared as sorted sets of ratings per section). Prints differences only, no names.
Usage: python tools/pilot/compare.py <reference.docx> <generated.docx>
"""
import difflib, re, sys
from docx import Document
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph

ROW = re.compile(r"^\d{1,3}\.\s")


def dump(path):
    d = Document(path)
    out, rows = [], []
    for el in d.element.body.iterchildren():
        if el.tag == qn("w:p"):
            t = Paragraph(el, d).text.strip()
            if t:
                out.append(t)
        elif el.tag == qn("w:tbl"):
            for r in Table(el, d).rows:
                cells = []
                for c in r.cells:
                    if not cells or c._tc is not cells[-1][1]:
                        cells.append((c.text.strip(), c._tc))
                vals = [x[0] for x in cells]
                if ROW.match(vals[0]):
                    rows.append(" | ".join(vals[1:]))  # ratings only
                else:
                    if rows:
                        out.append(f"[{len(rows)} student rows, ratings {hash(tuple(sorted(rows)))}]")
                        rows = []
                    out.append("ROW: " + " | ".join(vals))
            if rows:
                out.append(f"[{len(rows)} student rows, ratings {hash(tuple(sorted(rows)))}]")
                rows = []
    s = d.sections[0]
    out.append(f"PAGE {s.page_width.inches:.2f}x{s.page_height.inches:.2f} in, margins {s.left_margin.inches:.2f}/{s.right_margin.inches:.2f}/{s.top_margin.inches:.2f}/{s.bottom_margin.inches:.2f}")
    out.append("FOOTER: " + " ".join(p.text for p in s.footer.paragraphs if p.text.strip()))
    return out


ref, gen = dump(sys.argv[1]), dump(sys.argv[2])
sys.stdout.reconfigure(encoding="utf-8")
same = sum(n for _, _, n in difflib.SequenceMatcher(None, ref, gen, autojunk=False).get_matching_blocks())
print(f"{len(ref)} reference lines, {len(gen)} generated lines, {same} identical")
for line in difflib.unified_diff(ref, gen, "reference", "generated", n=0, lineterm=""):
    print(line)
