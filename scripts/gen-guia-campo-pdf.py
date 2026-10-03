# -*- coding: utf-8 -*-
"""Gera docs/GUIA-DE-CAMPO.pdf a partir do conteúdo do guia de campo."""
from pathlib import Path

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
                    "Mileseey D9 Pro · trena de 5 m · marcenaria, gesso, cortinas",
                    styles["CoverSub"],
                )
            ],
            [
                Paragraph(
                    "Hierarquia · Medição · Fotos inteligentes · Revisão",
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
            "Cada cômodo tem <b>projetos</b> (objetivos completos ou locais), com seu roteiro de coleta. "
            "Não use o checklist como se fosse o nome da sala."
        )
    )
    story.append(Spacer(1, 6 * mm))

    story.append(p("1. Hierarquia em uma frase", "H1Doc"))
    story.append(
        p(
            "<b>Obra</b> (cliente/endereço) agrupa <b>cômodos</b> (nome curto). "
            "Cada cômodo contém <b>projetos</b>: objetivos de coleta, completos ou específicos. "
            "Hierarquia: <b>Obra › Cômodo › Objectivo</b>."
        )
    )
    story.append(Spacer(1, 3 * mm))
    story.append(
        make_table(
            ["No app", "Significado", "Exemplo"],
            [
                ["<b>Obra</b>", "Imóvel do cliente", "Casa Silva, Apt 302"],
                [
                    "<b>Cômodo</b>",
                    "Unidade que você está medindo agora",
                    "Cozinha, Salinha, Banheiro social",
                ],
                ["<b>Projeto</b>", "Objetivo da coleta no local", "Nicho, parede, sob pia, cortina, persiana"],
                [
                    "<b>Como medir</b>",
                    "Fluxo de coleta (workflow)",
                    "Medir · Profissional",
                ],
                [
                    "<b>Checklist</b>",
                    "Roteiro de pontos (perfil + módulos)",
                    "Essencial, Cozinha isolada, Rebaixo/gesso, Cortinas…",
                ],
                ["<b>Notas do local</b>", "Texto livre opcional", "“Janela na parede do fundo”"],
            ],
            [32 * mm, 70 * mm, 63 * mm],
        )
    )
    story.append(Spacer(1, 3 * mm))
    story.append(
        callout(
            "“Ambiente genérico” é <i>como medir / checklist</i>, <b>não</b> o nome da sala. "
            "Em <b>Abrangência do local</b>, use <b>Coleta geral do imóvel</b> para um levantamento "
            "sem dividir em cômodos. O nome desse local não é “cômodo”. Isso não mescla ambientes "
            "já cadastrados nem gera planta única."
        )
    )
    story.append(Spacer(1, 3 * mm))
    story.append(
        p(
            "<b>Projetos específicos:</b> a lista <b>Projetos deste local</b> abre, arquiva ou restaura cada alvo. "
            "Em <b>+ Novo projeto neste local</b>, informe nome e objetivo. "
            "Arquivar um projeto não apaga o cômodo, a obra nem os outros projetos. "
            "Na tela Projetos, a mesma lista fica sob o cômodo. "
            "Em parede ou nicho, o roteiro segue a intervenção: vão confirmado pede profundidade de fundo; "
            "nichos do móvel à frente da parede não pedem essa profundidade. A regularidade da superfície "
            "continua necessária; a grade 3×3 e as diagonais são um método, não a obrigação de todo caso. "
            "O rodapé só entra se permanecer e interferir. "
            "Uma coluna até o encontro superior pede as alturas desse encontro, mesmo com o topo do painel livre. "
            "A largura guarda a altura real da estação e a altura guarda a posição horizontal. "
            "Ponto elétrico afetado pede posição, espelho e função conhecida ou não identificada. "
            "Leitura desatualizada não conta como OK, e não se aplica num item crítico não conta como feito. "
            "Sob pia acrescenta face inferior da pedra, cuba, sifão, tubos e apoios. "
            "Cortina/persiana inclui pé-direito, vãos, obstáculos e espaços de fixação e recolhimento. "
            "Fora do vão ou no teto, a largura só existe com os dois recolhimentos medidos; "
            "um lado ausente não vira zero e zero medido continua zero. Dentro do vão, a largura é o mínimo. "
            "Informe quantos vãos e obstáculos existem; cada ponto tem três leituras reais. "
            "Projetos locais usam o modo Medir, sem exigir o perímetro completo."
        )
    )
    story.append(p(
        "<b>Forro e cortineiro:</b> escolha não conferido, sem forro, forro sem cortineiro, "
        "cortineiro existente ou futuro. Existente pede piso até face inferior do forro e "
        "dimensões livres do cortineiro em várias posições. Valores futuros ficam nas notas "
        "como <b>PREVISTO</b>, para conferir após execução. Registre superfície de fixação, "
        "reforço confirmado/desconhecido, comando/motor, energia e manutenção. Gesso não comprova suporte. "
        "Após registrar a checagem, marque <b>Conferi e registrei fixação...</b>. Mudar forro ou montagem "
        "pede nova conferência. A revisão cobra os pontos do projeto, sem exigir a planta inteira."
    ))
    story.append(p(
        "<b>Retomar e revisar:</b> selecione o projeto salvo. Arquivar preserva leituras e fotos "
        "e mantém o cômodo, a obra e os outros projetos; Restaurar ou selecionar um arquivado devolve-o. "
        "Fotos amplas e medidas do local são compartilhadas; "
        "cada alvo tem medidas próprias. Confira as medidas compartilhadas novamente após alterações. "
        "JSON de sessão guarda todos os projetos; a tabela exportada usa o projeto ativo. "
        "No editor, <b>Associar parede ou projeto</b> oferece a frente do alvo; calibre com "
        "largura inferior e altura esquerda medidas no mesmo plano. Cotas na foto são estimativas."
    ))
    story.append(
        p(
            "No <b>Profissional</b>, “Cozinha + Área de Serviço” é <b>um</b> cômodo. "
            "Pé-direito e rebaixo que mudam ficam <b>na parede</b> (ou no trecho / pano de forro). "
            "Armário, persiana e gesso <b>ancoram</b> nessa parede ou vão - não crie outro cômodo "
            "para cada um. Setor (Cozinha / Área de Serviço) é opcional e <b>não</b> nasce sozinho "
            "do nome com “+”. O modo <b>Essencial</b> não pede isso."
        )
    )

    story.append(p("2. Ritual de campo (PC, tablet e celular)", "H1Doc"))
    story.append(
        p(
            "Cada passo extra na obra é um ponto de falha. O setup é "
            "<b>uma vez na oficina</b>. Na visita só o kit + os atalhos. "
            "Vale igual no tablet e no celular (WebAPK)."
        )
    )
    story.append(p("2.1 Uma vez na oficina", "H2Doc"))
    story.append(p("<b>PC</b>", "BodyDoc"))
    for t in [
        "Atalho <b>Asbuildo</b> na área de trabalho (<b>start-asbuildo.bat</b>) - "
        "a janela <b>fica aberta</b> com os logs. Não feche.",
        "No .env: <b>ASBUILDO_SYNC_TOKEN</b> (≥ 16) e <b>MONGO_URI</b> (db asbuildo). "
        "Se for usar IA: <b>XAI_API_KEY</b>.",
        "Tailscale na <b>mesma conta</b> do tablet/celular.",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))
    story.append(p("<b>Tablet e celular (mesmo ritual)</b>", "BodyDoc"))
    for t in [
        "Tailscale na mesma conta, ligado.",
        "Chrome → <b>https://gbp360.tail1093e7.ts.net</b> (a URL que o atalho "
        "imprime - <b>não</b> http://192.168.x.x).",
        "Instalar o app (WebAPK). Origem nova = reinstalar.",
        "Abrir o <b>ícone Asbuildo</b>, Home → <b>Sync (Atlas)</b>, colar o token "
        "<b>uma vez</b>. Fica gravado neste aparelho. Cole de novo só se limpar "
        "os dados do site.",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))
    story.append(
        p(
            "Fallback sem Tailscale (laboratório, não é obra): cabo + "
            "<b>adb reverse tcp:5173 tcp:5173</b> e http://localhost:5173 no Chrome.",
            "BulletDoc",
        )
    )
    story.append(p("2.2 Toda visita", "H2Doc"))
    for t in [
        "Kit: bateria, calçado antiderrapante, fita crepe, D9 Pro + trena 5 m.",
        "PC: atalho <b>Asbuildo</b> (janela visível: Mongo + Tailscale + D-S5). "
        "Não feche.",
        "Tablet/celular: ícone <b>Asbuildo</b>. Token já no campo; "
        "o app sincroniza <b>sozinho</b> com o Atlas.",
        "Se for usar <b>Trena</b>: encerre o Smart Life e desconecte a trena dos outros aparelhos. "
        "Mantenha o Bluetooth ligado no aparelho que usará o Asbuildo; uma conexão por vez.",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))
    story.append(
        callout(
            "Não reinstale o PWA, não cole o token, não digite URL."
        )
    )
    story.append(p("2.3 Na obra, dois aparelhos", "H2Doc"))
    story.append(
        p(
            "Com o PC no atalho e o WebAPK aberto o sync é <b>automático</b>. "
            "Botões Enviar / Puxar só para forçar. Ver §3.6."
        )
    )

    story.append(p("3. Fluxo na obra (ordem recomendada)", "H1Doc"))

    story.append(p("3.1 Abrir a Home", "H2Doc"))
    story.append(
        p(
            "• Toque <b>Asbuildo</b> (logo) ou o breadcrumb <b>Obra › Cômodo › Projeto</b> no topo.",
            "BulletDoc",
        )
    )
    story.append(p("• Tela: <b>Projetos e cômodos</b>.", "BulletDoc"))

    story.append(p("3.2 Criar obra e cômodo", "H2Doc"))
    for t in [
        "<b>+ Nova obra</b> → nome (ex.: Casa Silva) → Continuar.",
        "No diálogo <b>Novo cômodo</b>: obra (já preenchida ou avulso); "
        "<b>nome do cômodo</b> (obrigatório - chips Cozinha/Banheiro/…); "
        "<b>como medir</b> (2 cards - ver §4).",
        "<b>Criar cômodo</b>.",
        "Cancelar esse primeiro cômodo (Escape ou Cancelar) apaga só a obra que acabou de ser nomeada, "
        "e só se ela ainda não tem cômodo. Uma obra vazia que já estava na biblioteca, aberta por Cômodo, permanece. "
        "Obra que já tem cômodo também permanece; a exclusão explícita só remove a obra vazia.",
        "Sem obra: <b>+ Novo cômodo</b> / “Cômodo avulso” na empty state.",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))

    story.append(p("3.3 Escopo (aba 1)", "H2Doc"))
    story.append(p(
        "Duas faixas. A aberta é <b>Obrigatório para medir</b>; o resto fica em "
        "<b>Ajustar depois</b>, fechado e abaixo do botão principal."
    ))
    order_intro = p("<b>Obrigatório para medir</b> — quatro níveis", "BodyDoc")
    order_intro.keepWithNext = True
    story.append(order_intro)
    for i, t in enumerate(
        [
            "<b>Responsável</b> - texto no topo, com o nome guardado neste aparelho.",
            "<b>Obra</b> - toque a obra recente ou Avulso. O breadcrumb acompanha.",
            "<b>Abrangência</b> - Cômodo isolado ou Imóvel inteiro (coleta geral; "
            "o rótulo do nome não diz “cômodo”). No cômodo, use o nome ou Suíte, Cozinha, Fachada.",
            "<b>Estratégia</b> - no cômodo: parede ou trecho, perímetro completo (360°) ou "
            "nicho para guarda-roupa. Essa escolha não confirma vão arquitetônico. "
            "No imóvel: fila de ambientes isolados (não mescla nem apaga cômodos) "
            "ou planta baixa contínua (percurso Profissional desta coleta).",
            "<b>Fotos amplas</b> (1-5, anti-horário desde a entrada) - "
            "<b>obrigatório</b> para Medir. O botão principal é <b>Tirar foto</b>. "
            "Use <b>← / →</b> para ordenar; toque para ampliar e use <b>Mais (...)</b> "
            "para editar, organizar ou excluir. A edição mantém o original. "
            "Vale no Escopo e em Medir / Profissional.",
            "CTA <b>Continuar a medir</b>, fixo na base. Sem nome e sem foto, não abre o guia.",
        ],
        1,
    ):
        story.append(p(f"{i}. {t}", "BulletDoc"))
    story.append(p(
        "<b>Ajustar depois</b> (fechado): notas do local, documento (espessura do piso "
        "só depois de contrapiso; interferências futuras em pílulas; obstáculos com − e +), "
        "como medir (badge + Alterar), organizar a coleta e sugestões pelas fotos / roteiros. "
        "Módulos avançados começam recolhidos."
    ))
    story.append(p(
        "Na Revisão, <b>Falta (vermelho)</b> é só o obrigatório; <b>Atenção (amarelo)</b> "
        "é recomendável no catálogo do cômodo. Em parede ou nicho, o recomendável vazio "
        "(diagonais de esquadro e a terceira estação) aparece como <b>Recomendável</b> "
        "e não bloqueia a coleta de campo."
    ))

    story.append(p("O croqui da convenção P1…N aparece nos dois modos como exemplo. "
                   "A planta real do Profissional usa as paredes coletadas."))

    story.append(p("3.4 Medir (aba 2)", "H2Doc"))
    for t in [
        "<b>Medir:</b> toque o ponto na lista; Confirmar ou Próxima da lista abre o próximo. "
        "“+ Adicionar elemento” se faltar algo.",
        "<b>Profissional:</b> “+ Parede” (comprimento + ângulo) e “+ Abertura” na parede certa.",
        "<b>Rebaixo nesta parede:</b> início, fim, queda, profundidade e os quatro cantos da face inferior. "
        "O contador começa em 1 de 8. Depois da oitava cota a parede volta e <b>Janela nesta parede</b> fica visível.",
        "<b>Tomada, interruptor e registro:</b> a fila automática é só X, Y e Z. "
        "Largura, altura e profundidade entram em <b>Medir tamanho</b>. "
        "Confirmado o Z, a elevação desenha o ponto.",
        "Páginas e coletas começam <b>no topo</b>, sem abrir o teclado. Salvar ou atualizar "
        "a mesma tela mantém a posição. Atalhos abrem no início da seção. Ajuda, diálogos "
        "e fotos também reabrem no início do conteúdo.",
        "Preparação e segurança e Obrigatório para planejar vêm antes da coleta. "
        "Dicas ficam em i ou frases clicáveis. <b>Falta</b> (vermelho) é só o obrigatório; "
        "<b>Atenção</b> (amarelo) é recomendável. Os desenhos nomeiam piso, parede e teto.",
        "Em <b>Fotos desta etapa</b>, toque no i para a Foto recomendada: vistas e cobertura "
        "ausente, parcial ou atingida. A foto recebe o nome da etapa como legenda.",
        "No editor use Mão, Pino, Seta, Cota, Caixa, Texto e Traço. Original e croqui têm "
        "posições independentes. <b>Voltar ao original</b> retorna ao nível zero persistente.",
        "Calibrar rodapé usa dois cantos e só a linha X. Parede inteira exige <b>4 cantos</b> "
        "+ largura/altura medidas. Foto não valida a geometria nem substitui as 3 leituras.",
        "Original/croqui podem ser sobrepostos ou vistos lado a lado; alinhamento usa quatro "
        "pares ou calibrações válidas. Lente ultra-wide e HDR são ajustes manuais.",
        "<b>Valor calculado</b> é a prévia. Antes da câmera, galeria ou editor, trios completos "
        "passam pelo validador. Foto salva confirma a foto. Adicionar cota coloca quantas cotas "
        "validadas quiser na mesma imagem; Excluir cota remove só a selecionada. "
        "O número vem da coleta, não dos pixels.",
        "Em cada ponto numérico: <b>3 leituras</b> (ou <b>N/A</b> se não existir).",
        "Em pé-direito, comprimento de parede e vãos, siga os <b>três pontos distintos</b> "
        "indicados. Em tomada, posição e espessura, repita no mesmo ponto. Confira a "
        "orientação da etapa; não transforme uma coleta espacial em três disparos no mesmo alvo.",
        "Diagonais 1 e 2 da porta/janela/corrida: <b>opcional</b>, prova de esquadro "
        "do vão (aviso se |D1 − D2| &gt; 15 mm). Não substituem as diagonais do ambiente. "
        "No Essencial o app não pede; N/A se não for medir.",
        "Instrumento: D9 Pro vs trena 5 m muda a tolerância de spread.",
        "Spread alto: reconverja <b>ou</b> “Aceitar assim mesmo” (fica ressalva nos exports).",
        "Opcional: falar leitura (onde o browser suportar).",
        "<b>Trena</b> conecta a D9 Pro: TY no seletor; unidade ensaiada DC:23:52:71:90:FF. "
        "MEASURE físico preenche a próxima leitura. No perfil compatível, abra Medir com a D9 Pro "
        "pelo app, confira a referência no visor, apoie e toque Medir pelo app. Cada aquisição "
        "leva cerca de 9 segundos e exige novo preparo/toque. O indicador acompanha o ciclo; "
        "instruções em Como medir com a trena.",
        "O croqui xAI é apoio visual sujeito à conferência; não fornece medidas pela escala da imagem.",
        "<b>Resíduo da grade</b> fica ao lado do pico a pico cru e não é o prumo. "
        "<b>Grau A–D</b> só com incerteza combinada de modelo nomeado; sem modelo continua "
        "“incerteza não avaliada”. <b>Área varrida pela folha</b> é o giro de 90° para dentro "
        "ou para fora. <b>Cantos da face inferior do rebaixo</b>: mínimo e máximo só dos cantos "
        "medidos; canto ausente não vira zero. O i da etapa guarda o como medir.",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))

    story.append(p("3.5 Revisão (aba 3)", "H2Doc"))
    story.append(
        p(
            "Comece por Pendências e <b>Cobertura fotográfica</b>: restrições sem prova, "
            "vistas recomendadas e etapas cobertas. A foto organiza evidência; não valida a medida. "
            "Depois confira tabela, planta/elevações, esquadro, desníveis e export. "
            "M04 está fechado: uma cadeia partida não assume junta na origem."
        )
    )

    story.append(p("3.6 Sync (Atlas)", "H2Doc"))
    for t in [
        "Cada aparelho funciona sem rede: sessão no localStorage e fotos de medição no IndexedDB. "
        "Com o PC no atalho, o app <b>sincroniza sozinho com o Atlas</b>: "
        "sobe ao gravar e baixa o que falta na Home.",
        "PC no atalho <b>Asbuildo</b> (.env com <b>ASBUILDO_SYNC_TOKEN</b> "
        "+ <b>MONGO_URI</b>). Janela visível, não fechar.",
        "Tablet/celular: ícone <b>Asbuildo</b>. Token já preenchido; "
        "status <b>Online - … no Atlas</b>.",
        "Botões <b>Enviar</b> / <b>Puxar</b> só se quiser forçar "
        "(fotos: marque a opção).",
        "O browser não fala com o Mongo - só o Node no PC. "
        "Limpar dados do site apaga o token.",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))

    story.append(p("Fotos cotadas e aquisições têm revisão e reconciliação. Conflitos de leituras "
                   "preservam as séries para escolha; confira pendências antes de encerrar o uso em dois aparelhos."))

    story.append(p("4. Qual modo escolher?", "H1Doc"))
    story.append(
        make_table(
            ["Modo", "Use quando", "Não use quando"],
            [
                [
                    "<b>Medir</b>",
                    "Checklist do cômodo; ordem livre de toque; 1ª visita ou já conhece o local",
                    "Precisa de ângulos reais de parede",
                ],
                [
                    "<b>Profissional</b>",
                    "Polígono fora do retângulo/L; quer planta com ângulos reais",
                    "Só quer checklist rápido de 22 pontos",
                ],
            ],
            [32 * mm, 70 * mm, 63 * mm],
        )
    )
    story.append(Spacer(1, 3 * mm))
    story.append(
        p(
            "• Sair do <b>Profissional</b> com percurso já inserido: o app <b>confirma</b>; "
            "nada é apagado, mas o percurso some da tela até você voltar ao Pro.",
            "BulletDoc",
        )
    )
    story.append(
        p(
            "<b>Default:</b> sessão nova → Medir.",
            "BodyDoc",
        )
    )

    story.append(p("5. Convenção de numeração (não negociar)", "H1Doc"))
    story.append(
        p(
            "Vale no modo <b>Medir</b>. No <b>Profissional</b>, a ordem das paredes "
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
            "<b>3 leituras</b> por ponto (ou N/A - não invente zero).",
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
                ["<b>NPA</b>", "Nível do piso acabado - zero vertical"],
                ["<b>Int / Ext</b>", "Face interna vs externa (Lint/Lext, Cint/Cext…)"],
                ["<b>Par no piso</b>", "2 pontos no chão + distância L (se o piso “anda”)"],
                [
                    "<b>Parede p/ prumo</b>",
                    "Trecho se a parede “cai” (Δx, H) - não é pano de prato",
                ],
                [
                    "<b>Vãos cortina</b>",
                    "Cortina/persiana/rolo - <b>não</b> substitui o módulo Porta",
                ],
                [
                    "<b>Esquadro do vão</b>",
                    "Diagonais 1 e 2 da porta/janela/corrida; aviso se |D1−D2| &gt; 15 mm. "
                    "<b>Não</b> substitui as diagonais do ambiente",
                ],
                ["<b>As-built</b>", "Valor de registro (média ou mediana se outlier)"],
                [
                    "<b>Seguro</b>",
                    "Mínimo legado das 3 leituras. Em ocupação a confirmação, a revisão "
                    "e a ajuda mostram o máximo observado ao lado desse mínimo. "
                    "M02 e M03 estão fechados: corpo e projeção da coifa, corpo da geladeira, "
                    "largura externa do quadro, dimensão externa da cuba e espessura de arremate "
                    "da porta, da janela e do guarda-corpo usam esse máximo. O vão do fogão continua no mínimo. "
                    "O relatório manda não usar o mínimo também na recoleta, sem adoptar valor.",
                ],
                [
                    "<b>Spread</b>",
                    "Máx − mín; se alto → recoleta ou “Aceitar assim mesmo”",
                ],
                ["<b>Voltar ao original</b>", "Zera edições; preserva original e organização"],
                ["<b>Cobertura fotográfica</b>", "Confere evidências; não aprova a medida"],
            ],
            [40 * mm, 125 * mm],
        )
    )

    story.append(p("7. Checklist de 2 minutos (fim da visita)", "H1Doc"))
    for t in [
        "Todos os cômodos da obra criados e nomeados",
        "Fotos amplas ordenadas e cobertura revisada nos pontos críticos",
        "Sem pontos presos em recoleta sem ressalva",
        "Planta/elevação (Pro) ou croqui coerente com o percurso",
        "Export ou <b>backup da biblioteca</b> baixado (não vive só no browser)",
        "Se usou dois aparelhos: Home mostra <b>Online - … no Atlas</b> "
        "(token já no aparelho; PC no atalho)",
    ]:
        story.append(p(f"[ ]  {t}", "CheckItem"))

    story.append(p("8. Onde achar ajuda no app", "H1Doc"))
    for t in [
        "Logo <b>Asbuildo</b> / breadcrumb → Home",
        "<b>?</b> → manual básico completo, inclusive fotos e referência",
        "<b>i</b> ao lado dos rótulos → painéis de ajuda",
        "Ajustes (engrenagem) → unidade, precisão, modo sol, privacidade, recuperação",
    ]:
        story.append(p(f"• {t}", "BulletDoc"))

    doc = SimpleDocTemplate(
        str(OUT),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=16 * mm,
        title="Asbuildo - Guia de campo",
        author="Asbuildo",
        subject="Guia de obra: hierarquia, modo de medição, convenção e checklist de visita",
    )
    doc.build(story, onFirstPage=header_footer, onLaterPages=header_footer)
    print(f"OK {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    build()
