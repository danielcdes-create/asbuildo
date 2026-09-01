# -*- coding: utf-8 -*-
"""Gera docs/GUIA-DE-CAMPO.pdf a partir do conteúdo do guia de campo."""
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (  # noqa: I001
    HRFlowable,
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

styles = getSampleStyleSheet()
styles.add(
    ParagraphStyle(
        name="CoverTitle",
        fontName="Helvetica-Bold",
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
        fontName="Helvetica",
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
        fontName="Helvetica-Bold",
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
        fontName="Helvetica-Bold",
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
        fontName="Helvetica",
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
        fontName="Helvetica",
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
        fontName="Helvetica-Bold",
        fontSize=8.5,
        leading=11,
        textColor=colors.white,
    )
)
styles.add(
    ParagraphStyle(
        name="CellBody",
        fontName="Helvetica",
        fontSize=8.5,
        leading=11,
        textColor=INK,
    )
)
styles.add(
    ParagraphStyle(
        name="Callout",
        fontName="Helvetica",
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
        fontName="Helvetica",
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
    canvas.setFont("Helvetica-Bold", 8)
    canvas.drawString(18 * mm, h - 7.5 * mm, "Asbuildo — Guia de campo")
    canvas.setFont("Helvetica", 8)
    canvas.drawRightString(w - 18 * mm, h - 7.5 * mm, "Marcenaria de precisão · as-built")
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.5)
    canvas.line(18 * mm, 12 * mm, w - 18 * mm, 12 * mm)
    canvas.setFillColor(MUTED)
    canvas.setFont("Helvetica", 8)
    canvas.drawString(18 * mm, 7 * mm, "Atualizado 2026-08-31 · docs/GUIA-DE-CAMPO.md")
    canvas.drawRightString(w - 18 * mm, 7 * mm, f"Pág. {doc.page}")
    canvas.restoreState()


def build():
    story = []
    page_w = A4[0] - 36 * mm

    cover = Table(
        [
            [Paragraph("ASBUILDO", styles["CoverTitle"])],
            [Paragraph("Guia de campo", styles["CoverTitle"])],
            [
                Paragraph(
                    "Para quem está na obra com celular + trena<br/>"
                    "Mileseey D9 Pro · trena de 5 m",
                    styles["CoverSub"],
                )
            ],
            [
                Paragraph(
                    "Hierarquia · Modo de medição · Convenção · Checklist de visita",
                    styles["CoverSub"],
                )
            ],
        ],
        colWidths=[page_w],
    )
    cover.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), HEADER_BG),
                ("TOPPADDING", (0, 0), (-1, 0), 18),
                ("BOTTOMPADDING", (0, -1), (-1, -1), 16),
                ("TOPPADDING", (0, 1), (-1, -2), 2),
                ("BOTTOMPADDING", (0, 0), (-1, -2), 2),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ]
        )
    )
    story.append(cover)
    story.append(Spacer(1, 10 * mm))

    story.append(
        callout(
            "<b>Regra de ouro:</b> <b>Obra</b> (cliente/endereço) agrupa <b>cômodos</b> (nome curto). "
            "Em cada cômodo você escolhe <b>como medir</b> e o <b>checklist</b> (o que o app pede). "
            "Não use o checklist como se fosse o nome da sala."
        )
    )
    story.append(Spacer(1, 6 * mm))

    story.append(p("1. Hierarquia em uma frase", "H1Doc"))
    story.append(
        p(
            "<b>Obra</b> (cliente/endereço) agrupa <b>cômodos</b> (nome curto). "
            "Em cada cômodo você escolhe <b>como medir</b> e o <b>checklist</b> "
            "(o que o app vai pedir)."
        )
    )
    story.append(Spacer(1, 3 * mm))
    story.append(
        make_table(
            ["No app", "Significado", "Exemplo"],
            [
                ["<b>Obra / projeto</b>", "Pasta do cliente ou endereço", "Casa Silva, Apt 302"],
                [
                    "<b>Cômodo</b>",
                    "Unidade que você está medindo agora",
                    "Cozinha, Salinha, Banheiro social",
                ],
                [
                    "<b>Como medir</b>",
                    "Fluxo de coleta (workflow)",
                    "Guiado · Lista livre · Profissional",
                ],
                [
                    "<b>Checklist</b>",
                    "Roteiro de pontos (perfil + módulos)",
                    "Essencial, Cozinha isolada, Genérico…",
                ],
                ["<b>Notas do local</b>", "Texto livre opcional", "“Janela na parede do fundo”"],
            ],
            [32 * mm, 70 * mm, 63 * mm],
        )
    )
    story.append(Spacer(1, 3 * mm))
    story.append(
        callout(
            "“Ambiente genérico” é <i>como medir / checklist</i>, <b>não</b> o nome da sala."
        )
    )

    story.append(p("2. Antes de sair de casa", "H1Doc"))
    for t in [
        "Instale o Asbuildo no celular (PWA) se for usar offline depois.",
        "Confirme bateria, calçado antiderrapante, fita crepe, D9 Pro + trena 5 m.",
        "Se for usar IA de escopo: <b>npm start</b> (ou o atalho Asbuildo na área de "
        "trabalho) no PC com <b>XAI_API_KEY</b> no .env (LAN só em rede confiável).",
        "Se for preencher pelo <b>📡 Trena</b>: Tailscale no PC e no celular, mesma "
        "conta. Abra no Chrome a URL <b>https://….ts.net</b> do start "
        "(neste PC: gbp360.tail1093e7.ts.net) — não o IP 192.168. "
        "Force-stop o Smart Life; Bluetooth do celular off.",
        "Se tablet e PC forem editar os mesmos cômodos: "
        "<b>ASBUILDO_SYNC_TOKEN</b> (≥ 16) no .env do PC. No tablet, Home → "
        "<b>Sync na LAN</b>, cole o mesmo token (ver §3.6).",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))

    story.append(p("3. Fluxo na obra (ordem recomendada)", "H1Doc"))

    story.append(p("3.1 Abrir a Home", "H2Doc"))
    story.append(
        p(
            "• Toque <b>Asbuildo</b> (logo) ou o breadcrumb <b>Obra › Cômodo</b> no topo.",
            "BulletDoc",
        )
    )
    story.append(p("• Tela: <b>Projetos e cômodos</b>.", "BulletDoc"))

    story.append(p("3.2 Criar obra e cômodo", "H2Doc"))
    for t in [
        "<b>+ Nova obra</b> → nome (ex.: Casa Silva) → Continuar.",
        "No diálogo <b>Novo cômodo</b>: obra (já preenchida ou avulso); "
        "<b>nome do cômodo</b> (obrigatório — chips Cozinha/Banheiro/…); "
        "<b>como medir</b> (3 cards — ver §4).",
        "<b>Criar cômodo</b>.",
        "Sem obra: <b>+ Novo cômodo</b> / “Cômodo avulso” na empty state.",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))

    story.append(p("3.3 Escopo (aba 1)", "H2Doc"))
    story.append(p("Ordem na tela:", "BodyDoc"))
    for i, t in enumerate(
        [
            "<b>Onde estou medindo</b> — obra + nome do cômodo (pode ajustar).",
            "<b>Fotos amplas</b> (1–5, anti-horário desde a entrada) — "
            "<b>obrigatório</b> para Medir.",
            "<b>Notas do local</b> — opcional.",
            "<b>Como medir este cômodo</b> — painel compacto (ajuste se mudou de ideia).",
            "<b>Checklist</b> — perfil/módulos/quantidades "
            "(no Profissional, só o que fica fora do percurso).",
            "IA de escopo — opcional; <b>nunca</b> inventa mm; aplicar exige confirmação.",
        ],
        1,
    ):
        story.append(p(f"{i}. {t}", "BulletDoc"))

    story.append(p("3.4 Medir (aba 2)", "H2Doc"))
    for t in [
        "<b>Guiado:</b> passo a passo (segurança → convenção → pontos).",
        "<b>Lista livre:</b> toque o ponto que quiser; “+ Adicionar elemento” se faltar algo.",
        "<b>Profissional:</b> “+ Parede” (comprimento + ângulo) e “+ Abertura” na parede certa.",
        "Em cada ponto numérico: <b>3 leituras</b> (ou <b>N/A</b> se não existir).",
        "Instrumento: D9 Pro vs trena 5 m muda a tolerância de spread.",
        "Spread alto: reconverja <b>ou</b> “Aceitar assim mesmo” (fica ressalva nos exports).",
        "Opcional: falar leitura (onde o browser suportar).",
        "Opcional: <b>📡 Trena</b> — um toque liga; cada MEASURE preenche o próximo "
        "r1/r2/r3 e segue nas etapas seguintes. Toque de novo só para pausar.",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))

    story.append(p("3.5 Revisão (aba 3)", "H2Doc"))
    story.append(
        p(
            "Tabela, pendências, planta (e elevações no Pro), desníveis, export, "
            "relatório ilustrado, backup da biblioteca."
        )
    )

    story.append(p("3.6 Sync na LAN (dois aparelhos)", "H2Doc"))
    for t in [
        "Cada navegador guarda a biblioteca no próprio localStorage.",
        "PC: <b>ASBUILDO_SYNC_TOKEN</b> no .env (≥ 16) e <b>npm start</b>.",
        "Tablet: abrir o mesmo endereço (http://IP:5173 ou https://….ts.net).",
        "Home → <b>Sync na LAN</b> → colar o token.",
        "<b>Enviar ambiente ativo</b> (fotos só se marcar a opção) ou "
        "<b>Puxar como novo</b> / <b>Puxar e mesclar no ativo</b>.",
        "Não é nuvem nem tempo real. O PC grava em <b>.asbuildo-data/</b>.",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))

    story.append(p("4. Qual modo escolher?", "H1Doc"))
    story.append(
        make_table(
            ["Modo", "Use quando", "Não use quando"],
            [
                [
                    "<b>Guiado</b>",
                    "1ª vez no app / no cômodo; quer roteiro ilustrado",
                    "Já sabe o que falta e quer pular",
                ],
                [
                    "<b>Lista livre</b>",
                    "Já conhece o cômodo; quer ordem livre de toque",
                    "Precisa de ângulos reais de parede",
                ],
                [
                    "<b>Profissional</b>",
                    "Polígono fora do retângulo/L; quer planta com ângulos reais",
                    "Só quer checklist rápido de 19 pontos",
                ],
            ],
            [32 * mm, 70 * mm, 63 * mm],
        )
    )
    story.append(Spacer(1, 3 * mm))
    story.append(
        p(
            "• Guiado ⟷ Lista livre: troca a qualquer momento <b>sem perder medidas</b>.",
            "BulletDoc",
        )
    )
    story.append(
        p(
            "• Sair do <b>Profissional</b> com percurso já inserido: o app <b>confirma</b>; "
            "nada é apagado, mas o percurso some da tela até você voltar ao Pro.",
            "BulletDoc",
        )
    )
    story.append(
        p(
            "<b>Default:</b> primeiro uso do navegador → Guiado; "
            "depois do onboarding → Lista livre.",
            "BodyDoc",
        )
    )

    story.append(p("5. Convenção de numeração (não negociar)", "H1Doc"))
    story.append(
        p(
            "Vale em <b>Guiado e Lista livre</b>. No <b>Profissional</b>, a ordem das paredes "
            "é a do percurso que você inserir (ângulos reais)."
        )
    )
    for i, t in enumerate(
        [
            "<b>Origem:</b> batente interno da porta de entrada (ou canto marcado com fita).",
            "<b>Planta:</b> perímetro <b>anti-horário</b> → Parede 1, Porta 1, Janela 1…",
            "<b>Vertical:</b> alturas do <b>NPA</b> (piso acabado) para cima.",
            "<b>Horizontal:</b> faces acabadas.",
            "<b>Int / Ext:</b> padrão <b>Int</b> (dentro); Ext só se o projeto pedir fachada.",
            "<b>3 leituras</b> por ponto (ou N/A — não invente zero).",
        ],
        1,
    ):
        story.append(p(f"{i}. {t}", "BulletDoc"))
    story.append(Spacer(1, 2 * mm))
    story.append(
        p(
            "No Escopo e na etapa <b>Convenção de levantamento</b> do guia, o croqui SVG "
            "mostra P1…N e a seta anti-horária."
        )
    )

    story.append(p("6. Glossário rápido de campo", "H1Doc"))
    story.append(
        make_table(
            ["Termo", "Significado"],
            [
                ["<b>NPA</b>", "Nível do piso acabado — zero vertical"],
                ["<b>Int / Ext</b>", "Face interna vs externa (Lint/Lext, Cint/Cext…)"],
                ["<b>Par no piso</b>", "2 pontos no chão + distância L (se o piso “anda”)"],
                [
                    "<b>Parede p/ prumo</b>",
                    "Trecho se a parede “cai” (Δx, H) — não é pano de prato",
                ],
                [
                    "<b>Vãos cortina</b>",
                    "Cortina/persiana/rolo — <b>não</b> substitui o módulo Porta",
                ],
                ["<b>As-built</b>", "Valor de registro (média ou mediana se outlier)"],
                ["<b>Seguro</b>", "Mínimo das 3 leituras (móvel precisa caber)"],
                [
                    "<b>Spread</b>",
                    "Máx − mín; se alto → recoleta ou “Aceitar assim mesmo”",
                ],
            ],
            [40 * mm, 125 * mm],
        )
    )

    story.append(p("7. Checklist de 2 minutos (fim da visita)", "H1Doc"))
    for t in [
        "Todos os cômodos da obra criados e nomeados",
        "Fotos amplas no Escopo (e anexos nos pontos críticos)",
        "Sem pontos presos em recoleta sem ressalva",
        "Planta/elevação (Pro) ou croqui coerente com o percurso",
        "Export ou <b>backup da biblioteca</b> baixado (não vive só no browser)",
        "Se usou dois aparelhos: <b>Sync na LAN</b> enviado/puxado (token do .env do PC)",
    ]:
        story.append(p(f"☐  {t}", "CheckItem"))

    story.append(p("8. Onde achar ajuda no app", "H1Doc"))
    for t in [
        "Logo <b>Asbuildo</b> / breadcrumb → Home",
        "<b>?</b> → drawer de ajuda / glossário",
        "<b>i</b> ao lado dos rótulos → painéis de ajuda",
        "Ajustes (engrenagem) → unidade, precisão, modo sol, privacidade, recuperação",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))

    story.append(Spacer(1, 8 * mm))
    story.append(
        HRFlowable(width="100%", thickness=0.6, color=LINE, spaceBefore=2, spaceAfter=6)
    )
    story.append(
        p(
            "Fonte: <b>docs/GUIA-DE-CAMPO.md</b> · Manual técnico: <b>docs/DOCUMENTACAO.md</b> · "
            "Projeto: Asbuildo (as-built para marcenaria de precisão).",
            "BodyDoc",
        )
    )

    doc = SimpleDocTemplate(
        str(OUT),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=16 * mm,
        title="Asbuildo — Guia de campo",
        author="Asbuildo",
        subject="Guia de obra: hierarquia, modo de medição, convenção e checklist de visita",
    )
    doc.build(story, onFirstPage=header_footer, onLaterPages=header_footer)
    print(f"OK {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    build()
