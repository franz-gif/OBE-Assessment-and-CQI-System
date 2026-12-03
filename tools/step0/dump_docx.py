"""Dump a DOCX in body order: paragraphs + tables cell by cell, page setup, header/footer.
Student-name cells (2nd cell of rows whose 1st cell is a row number) are masked.
Usage: python dump_docx.py <file.docx> [--full]   (--full prints every table row)"""
import re, sys
from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph
from docx.oxml.ns import qn

NUM = re.compile(r"^\d{1,3}\.?$")


def cells(row):
    # one entry per grid column; merged cells repeat, marked with ~
    out, prev = [], None
    for c in row.cells:
        t = c.text.strip().replace("\n", " / ")
        out.append("~" if c._tc is prev else t)
        prev = c._tc
    return out


NUMNAME = re.compile(r"^(\d{1,3})\.\s+[^\W\d_]")


def mask(r):
    if r and NUM.match(r[0]) and len(r) > 1:
        r = [r[0], "<NAME>"] + r[2:]
    elif r and NUMNAME.match(r[0]):
        r = [NUMNAME.match(r[0]).group(1) + ". <NAME>"] + r[1:]
    return r


def para_style(p):
    runs = [x for x in p.runs if x.text.strip()]
    f = runs[0].font if runs else None
    bits = [p.style.name]
    if p.alignment is not None:
        bits.append(str(p.alignment).split(".")[-1].split(" ")[0])
    if f:
        if f.name: bits.append(f.name)
        if f.size: bits.append(f"{f.size.pt}pt")
        if f.bold: bits.append("B")
        if f.italic: bits.append("I")
    return ",".join(bits)


def main(path, full=False):
    d = Document(path)
    for i, s in enumerate(d.sections):
        print(f"## SECTION {i}: {s.page_width.inches if s.page_width else '?'}x{s.page_height.inches if s.page_height else '?'}in "
              f"orient={s.orientation} margins T{s.top_margin.inches if s.top_margin else '?'} B{s.bottom_margin.inches if s.bottom_margin else '?'} "
              f"L{s.left_margin.inches if s.left_margin else '?'} R{s.right_margin.inches if s.right_margin else '?'}")
        for kind, hf in (("HEADER", s.header), ("FOOTER", s.footer)):
            xml = hf._element.xml
            txt = " | ".join(p.text for p in hf.paragraphs if p.text.strip())
            fld = re.findall(r"<w:instrText[^>]*>([^<]*)<", xml) + re.findall(r'w:instr="([^"]*)"', xml)
            pics = xml.count("<pic:pic")
            tbls = len(hf.tables)
            if txt or fld or pics or tbls:
                print(f"   {kind}: text={txt!r} fields={fld} images={pics} tables={tbls}")
                for t in hf.tables:
                    for r in t.rows:
                        print("      ", cells(r))
    st = d.styles["Normal"].font
    print(f"## Normal style font: {st.name} {st.size.pt if st.size else '?'}pt")
    print(f"## inline images in body: {d.element.body.xml.count('<pic:pic')}")
    ti = 0
    for el in d.element.body.iterchildren():
        if el.tag == qn("w:p"):
            p = Paragraph(el, d)
            if p.text.strip():
                print(f"P[{para_style(p)}] {p.text}")
        elif el.tag == qn("w:tbl"):
            t = Table(el, d)
            rows = [mask(cells(r)) for r in t.rows]
            ncol = max(len(r) for r in rows)
            print(f"T{ti} rows={len(rows)} cols={ncol} style={t.style.name if t.style else None}")
            show = rows if full or len(rows) <= 14 else rows[:5] + [["..."]] + rows[-8:]
            for r in show:
                print("   ", r)
            ti += 1


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main(sys.argv[1], "--full" in sys.argv)
