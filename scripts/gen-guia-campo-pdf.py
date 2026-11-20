# -*- coding: utf-8 -*-
"""Gera docs/GUIA-DE-CAMPO.pdf a partir do conteúdo do guia de campo."""
from pathlib import Path
from html import escape
import re

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (  # noqa: I001
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "GUIA-DE-CAMPO.pdf"

ACCENT = colors.HexColor("#1a6fb5")
ACCENT_SOFT = colors.HexColor("#e8f2fb")
INK = colors.HexColor("#1a2332")
MUTED = colors.HexColor("#4a5a6e")
LINE = colors.HexColor("#c5d0dc")
WARN_BG = colors.HexColor("#fff8e6")
HEADER_BG = colors.HexColor("#0f1419")

# Embed a Unicode family so arrows, checks and units survive printing.
font_pairs = [
    (Path("C:/Windows/Fonts/segoeui.ttf"), Path("C:/Windows/Fonts/segoeuib.ttf")),
    (Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
     Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")),
]
regular, bold = next(((a, b) for a, b in font_pairs if a.exists() and b.exists()), (None, None))
if regular is None:
    raise RuntimeError("Instale Segoe UI ou DejaVu Sans para gerar o guia com símbolos legíveis.")
pdfmetrics.registerFont(TTFont("Guide", str(regular)))
pdfmetrics.registerFont(TTFont("Guide-Bold", str(bold)))
pdfmetrics.registerFontFamily("Guide", normal="Guide", bold="Guide-Bold", italic="Guide", boldItalic="Guide-Bold")

styles = getSampleStyleSheet()
styles.add(
    ParagraphStyle(
        name="CoverTitle",
        fontName="Guide-Bold",
        fontSize=22,
        leading=26,
        textColor=colors.white,
        alignment=TA_CENTER,
        spaceAfter=6,
    )
)
styles.add(
    ParagraphStyle(
        name="CoverSub",
        fontName="Guide",
        fontSize=11,
        leading=15,
        textColor=colors.HexColor("#b8c9dc"),
        alignment=TA_CENTER,
        spaceAfter=4,
    )
)
styles.add(
    ParagraphStyle(
        name="H1Doc",
        keepWithNext=True,
        fontName="Guide-Bold",
        fontSize=14,
        leading=18,
        textColor=ACCENT,
        spaceBefore=14,
        spaceAfter=8,
    )
)
styles.add(
    ParagraphStyle(
        name="H2Doc",
        keepWithNext=True,
        fontName="Guide-Bold",
        fontSize=11.5,
        leading=15,
        textColor=INK,
        spaceBefore=10,
        spaceAfter=5,
    )
)
styles.add(
    ParagraphStyle(
        name="BodyDoc",
        fontName="Guide",
        fontSize=9.5,
        leading=13,
        textColor=INK,
        alignment=TA_JUSTIFY,
        spaceAfter=5,
    )
)
styles.add(
    ParagraphStyle(
        name="BulletDoc",
        fontName="Guide",
        fontSize=9.5,
        leading=12.5,
        textColor=INK,
        leftIndent=12,
        spaceAfter=2,
    )
)
styles.add(
    ParagraphStyle(
        name="CellHead",
        fontName="Guide-Bold",
        fontSize=8.5,
        leading=11,
        textColor=colors.white,
    )
)
styles.add(
    ParagraphStyle(
        name="CellBody",
        fontName="Guide",
        fontSize=8.5,
        leading=11,
        textColor=INK,
    )
)
styles.add(
    ParagraphStyle(
        name="Callout",
        fontName="Guide",
        fontSize=9,
        leading=12,
        textColor=INK,
        leftIndent=4,
        rightIndent=4,
    )
)
styles.add(
    ParagraphStyle(
        name="CheckItem",
        fontName="Guide",
        fontSize=9.5,
        leading=14,
        textColor=INK,
        leftIndent=4,
    )
)


def p(text, style="BodyDoc"):
    return Paragraph(text, styles[style])


def make_table(headers, rows, col_widths):
    head = [Paragraph(f"<b>{h}</b>", styles["CellHead"]) for h in headers]
    body = []
    for row in rows:
        body.append([Paragraph(str(c), styles["CellBody"]) for c in row])
    data = [head] + body
    t = Table(data, colWidths=col_widths, repeatRows=1)
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), ACCENT),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("BACKGROUND", (0, 1), (-1, -1), colors.white),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, ACCENT_SOFT]),
                ("GRID", (0, 0), (-1, -1), 0.4, LINE),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return t


def callout(text, bg=WARN_BG):
    inner = Paragraph(text, styles["Callout"])
    t = Table([[inner]], colWidths=[165 * mm])
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), bg),
                ("BOX", (0, 0), (-1, -1), 0.8, ACCENT),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    return t


def header_footer(canvas, doc):
    canvas.saveState()
    w, h = A4
    canvas.setFillColor(HEADER_BG)
    canvas.rect(0, h - 12 * mm, w, 12 * mm, fill=1, stroke=0)
    canvas.setFillColor(colors.white)
    canvas.setFont("Guide-Bold", 8)
    canvas.drawString(18 * mm, h - 7.5 * mm, "Asbuildo - Guia de campo")
    canvas.setFont("Guide", 8)
    canvas.drawRightString(w - 18 * mm, h - 7.5 * mm, "Marcenaria de precisão · as-built")
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.5)
    canvas.line(18 * mm, 12 * mm, w - 18 * mm, 12 * mm)
    canvas.setFillColor(MUTED)
    canvas.setFont("Guide", 8)
    canvas.drawRightString(w - 18 * mm, 7 * mm, f"Pág. {doc.page}")
    canvas.restoreState()



SOURCE = ROOT / "docs" / "GUIA-DE-CAMPO.md"


def inline_markdown(text):
    """Render the guide's inline syntax, keeping print-safe symbols and links."""
    text = re.sub(r"[\U00010000-\U0010ffff\ufe0f]", "", text)
    text = text.replace("⚙", "engrenagem")
    text = text.replace("\u2011", "-").replace("\u2013", "-").replace("\u2014", "-")
    text = text.replace(r"\|", "|")
    tokens = {}

    def protect(value):
        key = f"INLINE_TOKEN_{len(tokens)}_END"
        tokens[key] = value
        return key

    text = re.sub(r"`([^`]+)`", lambda match: protect(escape(match.group(1))), text)
    text = re.sub(
        r"\[([^\]]+)\]\(([^)]+)\)",
        lambda match: protect(
            f'<link href="{escape(match.group(2), quote=True)}" color="#1a6fb5">'
            f'{escape(match.group(1))}</link>'
        ),
        text,
    )
    text = escape(text)
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
    text = re.sub(r"(?<!\*)\*([^*]+)\*(?!\*)", r"<i>\1</i>", text)
    for key, value in tokens.items():
        text = text.replace(key, value)
    return text


def markdown_table_rows(lines):
    return [
        [inline_markdown(cell.strip()) for cell in re.split(r"(?<!\\)\|", line.strip().strip("|"))]
        for line in lines
        if not re.fullmatch(r"\s*\|?[\s:|\-]+\|?\s*", line)
    ]


def guide_flowables(markdown):
    """The Markdown guide is the sole source; do not duplicate its paragraphs."""
    lines = markdown.splitlines()
    story = []
    index = 0
    while index < len(lines):
        line = lines[index].strip()
        if not line or line == "---" or line.startswith("# "):
            index += 1
            continue
        if line.startswith("| "):
            table_lines = []
            while index < len(lines) and lines[index].strip().startswith("|"):
                table_lines.append(lines[index])
                index += 1
            rows = markdown_table_rows(table_lines)
            count = len(rows[0])
            if any(len(row) != count for row in rows):
                raise ValueError("Número de células inconsistente na tabela do guia.")
            ratios = {2: [0.24, 0.76], 3: [0.195, 0.425, 0.38]}.get(count)
            widths = [165 * mm * ratio for ratio in (ratios or [1 / count] * count)]
            story.append(make_table(rows[0], rows[1:], widths))
            story.append(Spacer(1, 3 * mm))
            continue
        if line.startswith("## "):
            story.append(p(inline_markdown(line[3:]), "H1Doc"))
        elif line.startswith("### "):
            story.append(p(inline_markdown(line[4:]), "H2Doc"))
        elif line.startswith("- [ ] "):
            story.append(p("[ ]  " + inline_markdown(line[6:]), "CheckItem"))
        elif line.startswith("- "):
            indent = len(lines[index]) - len(lines[index].lstrip())
            style = ParagraphStyle(
                "NestedBullet", parent=styles["BulletDoc"],
                leftIndent=12 + indent * 4,
            )
            story.append(Paragraph("• " + inline_markdown(line[2:]), style))
        elif re.match(r"\d+\. ", line):
            story.append(p(inline_markdown(line), "BulletDoc"))
        else:
            paragraph = [line]
            index += 1
            while index < len(lines):
                next_line = lines[index].strip()
                if not next_line or next_line.startswith(("#", "|", "- ")) or re.match(r"\d+\. ", next_line):
                    break
                paragraph.append(next_line)
                index += 1
            story.append(p("<br/>".join(inline_markdown(part) for part in paragraph)))
            continue
        index += 1
    return story


def build():
    markdown = SOURCE.read_text(encoding="utf-8")
    cover = Table(
        [
            [p("ASBUILDO", "CoverTitle")],
            [p("Guia de campo", "CoverTitle")],
            [p("Celular + D9 Pro ou trena de 5 m", "CoverSub")],
            [p("Hierarquia · Medição · Fotos · Revisão", "CoverSub")],
        ],
        colWidths=[A4[0] - 36 * mm],
    )
    cover.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), HEADER_BG),
        ("TOPPADDING", (0, 0), (-1, 0), 18),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 16),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
    ]))
    story = [cover, Spacer(1, 6 * mm), *guide_flowables(markdown)]
    doc = SimpleDocTemplate(
        str(OUT), pagesize=A4,
        leftMargin=18 * mm, rightMargin=18 * mm,
        topMargin=18 * mm, bottomMargin=16 * mm,
        title="Asbuildo - Guia de campo", author="Asbuildo",
        subject="Guia de campo vigente: coleta, evidência, revisão e sincronização",
    )
    doc.build(story, onFirstPage=header_footer, onLaterPages=header_footer)
    print(f"OK {OUT} ({OUT.stat().st_size} bytes; fonte {SOURCE.name})")


if __name__ == "__main__":
    build()
