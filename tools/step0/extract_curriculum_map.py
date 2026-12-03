"""Step 0: parse the curriculum map DOCX cell by cell (with hyperlink targets) into JSON.
Usage: python tools/step0/extract_curriculum_map.py <map.docx>  -> tools/step0/out/curriculum_map.json"""
import json, re, sys
from pathlib import Path
from docx import Document
from docx.oxml.ns import qn

OUT = Path(__file__).parent / "out" / "curriculum_map.json"


def links(cell, rels):
    urls = []
    for h in cell._tc.iter(qn("w:hyperlink")):
        rid = h.get(qn("r:id"))
        if rid and rid in rels:
            urls.append(rels[rid].target_ref)
    # field-code hyperlinks: HYPERLINK "url"
    urls += re.findall(r'HYPERLINK\s+"([^"]+)"', "".join(t.text or "" for t in cell._tc.iter(qn("w:instrText"))))
    return urls


def main(path):
    d = Document(path)
    rels = d.part.rels
    t = d.tables[0]
    rows = []
    for r in t.rows[2:]:
        c = r.cells
        course = c[1].text.strip()
        m = re.match(r"^([A-Z]{2,5})\s*(\d{3}[A-Z]?)\s+(.*)$", course)
        rows.append({
            "group": c[0].text.strip(),
            "code": f"{m.group(1)} {m.group(2)}" if m else None, "title": m.group(3).strip() if m else course,
            "so": {str(i): c[1 + i].text.strip().upper() for i in range(1, 7)},
            "syllabus": links(c[8], rels), "wlap": links(c[9], rels), "lab_manual": links(c[10], rels),
            "link_text": [c[8].text.strip(), c[9].text.strip(), c[10].text.strip()],
        })
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(rows, indent=1, ensure_ascii=False), encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(f"{'Group':<32}{'Code':<10}{'Title':<52} 1 2 3 4 5 6  Syl WLAP Lab")
    for x in rows:
        so = " ".join(x["so"][k] or "." for k in "123456")
        print(f"{x['group'][:31]:<32}{x['code'] or '?':<10}{x['title'][:51]:<52} {so}  "
              f"{len(x['syllabus'])}/{x['link_text'][0][:4]:<4} {len(x['wlap'])}/{x['link_text'][1][:4]:<4} {len(x['lab_manual'])}/{x['link_text'][2][:4]}")
    bad = [x for x in rows if any(v not in ("", "I", "E", "D") for v in x["so"].values())]
    print(f"\n{len(rows)} course rows; cells not in I/E/D/blank: {[(x['code'], x['so']) for x in bad]}")


if __name__ == "__main__":
    main(sys.argv[1])
