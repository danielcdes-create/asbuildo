import { drawingColor } from '../js/domain/drawingPalette.js';
/**
 * js/domain/export.js — buildIllustratedReportHtml (relatório ilustrado HTML
 * autocontido, impressão/PDF). Cobre: documento válido em sessão vazia,
 * medidas aparecendo na tabela, disciplina de escaping (XSS), privacidade
 * de fotos por padrão (includePhoto), seção de planta à escala (presente/
 * ausente), assinatura informal do cliente (válida/ausente/malformada).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIllustratedReportHtml,
  exportHumanReport,
  exportCadBimJson,
} from '../js/domain/export.js';
import {
  createSession,
  recordTripleMeasure,
  markMeasureAbsent,
  setGuideViewMode,
} from '../js/domain/session.js';
import { setSurveyQuantity } from '../js/domain/sessionScope.js';
import { getMeasureSteps } from '../js/domain/guide.js';
import { addProWall, addProOpening } from '../js/domain/proSequence.js';
import { stepsForSession } from '../js/app/sessionHelpers.js';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const TINY_PNG_PAYLOAD_FRAGMENT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk';

/**
 * Sessão com settings determinísticos (locale/unit/precisão fixos) para que
 * as asserções de texto formatado não dependam do locale do SO rodando o teste.
 * @param {{ profileId?: string }} [opts]
 */
function newSession(opts = {}) {
  return createSession({
    profileId: opts.profileId || 'generic',
    settings: { locale: 'pt-BR', unit: 'mm', precisionMm: 1 },
  });
}

/**
 * @param {import('../js/domain/session.js').Session} session
 * @param {number[]} lengthsMm
 */
function withWallLengths(session, lengthsMm) {
  let s = session;
  for (let i = 0; i < lengthsMm.length; i++) {
    s = recordTripleMeasure(
      s,
      `wall_${i + 1}_length`,
      lengthsMm[i],
      lengthsMm[i],
      lengthsMm[i]
    ).session;
  }
  return s;
}

describe('buildIllustratedReportHtml — documento mínimo', () => {
  it('sessão vazia (sem medidas) ainda produz HTML válido, sem lançar', () => {
    let s = newSession();
    s = { ...s, basicDescription: 'Apto 302 - sala de estar' };
    const steps = getMeasureSteps(s.surveyScope);
    let html;
    assert.doesNotThrow(() => {
      html = buildIllustratedReportHtml(s, steps);
    });
    assert.match(html.slice(0, 20).toLowerCase(), /<!doctype html/);
    assert.ok(html.includes('Apto 302 - sala de estar'));
    assert.ok(html.includes('<html'));
    assert.ok(html.includes('</html>'));
  });
});

describe('buildIllustratedReportHtml — medidas aparecem no relatório', () => {
  it('medida gravada (recordTripleMeasure) aparece na tabela de medidas', () => {
    let s = newSession();
    s = setSurveyQuantity(s, 'door', 1);
    s = recordTripleMeasure(s, 'door_1_width', 800, 800, 800).session;
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.ok(html.includes('Porta') || html.includes('porta') || html.includes('Largura'));
    assert.doesNotMatch(html, /\[door_1_width\]/);
    assert.ok(html.includes('800 mm'));
    assert.ok(html.includes('>OK<')); // status da linha
  });

  it('medida marcada ausente (markMeasureAbsent) aparece como Ausente/N/A', () => {
    let s = newSession();
    s = setSurveyQuantity(s, 'window', 1);
    s = markMeasureAbsent(s, 'window_1_width');
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.ok(html.includes('Janela') || html.includes('janela') || html.includes('Largura'));
    assert.doesNotMatch(html, /\[window_1_width\]/);
    assert.ok(html.includes('Ausente/N/A'));
  });

  it('medida com customLabel usa o rótulo customizado como título do item', () => {
    let s = newSession();
    s = setSurveyQuantity(s, 'door', 1);
    s = recordTripleMeasure(s, 'door_1_width', 900, 900, 900, '', 'Porta da varanda').session;
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.ok(html.includes('Porta da varanda'));
    assert.ok(html.includes('900 mm'));
  });
});

describe('buildIllustratedReportHtml — escaping/XSS', () => {
  it('basicDescription com payload de script é escapado, nunca renderizado cru', () => {
    let s = newSession();
    s = { ...s, basicDescription: '<script>alert(1)</script>' };
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(!html.includes('<script>alert(1)'));
  });

  it('customLabel de medida com payload de script é escapado na tabela', () => {
    let s = newSession();
    s = setSurveyQuantity(s, 'door', 1);
    s = recordTripleMeasure(
      s,
      'door_1_width',
      800,
      800,
      800,
      '',
      '<script>alert(2)</script>'
    ).session;
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.ok(html.includes('&lt;script&gt;alert(2)&lt;/script&gt;'));
    assert.ok(!html.includes('<script>alert(2)'));
  });

  it('surveyorName com payload de script é escapado na capa', () => {
    let s = newSession();
    s = { ...s, surveyorName: '<script>alert(3)</script>' };
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.ok(html.includes('&lt;script&gt;alert(3)&lt;/script&gt;'));
    assert.ok(!html.includes('<script>alert(3)'));
  });
});

describe('buildIllustratedReportHtml — fotos (privacidade por padrão)', () => {
  it('opts.includePhoto omitido: dataUrl de foto NÃO vaza no HTML', () => {
    const s = newSession();
    s.widePhotos = [
      {
        id: 'p1',
        dataUrl: TINY_PNG,
        fileName: 'x.png',
        addedAt: new Date().toISOString(),
      },
    ];
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.ok(!html.includes(TINY_PNG_PAYLOAD_FRAGMENT));
    assert.ok(!html.includes('<h2>Fotos</h2>'));
  });

  it('opts.includePhoto: false explícito: dataUrl de foto também não vaza', () => {
    const s = newSession();
    s.widePhotos = [
      {
        id: 'p1',
        dataUrl: TINY_PNG,
        fileName: 'x.png',
        addedAt: new Date().toISOString(),
      },
    ];
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps, { includePhoto: false });
    assert.ok(!html.includes(TINY_PNG_PAYLOAD_FRAGMENT));
  });

  it('opts.includePhoto: true: dataUrl da foto aparece no HTML', () => {
    const s = newSession();
    s.widePhotos = [
      {
        id: 'p1',
        dataUrl: TINY_PNG,
        fileName: 'x.png',
        addedAt: new Date().toISOString(),
      },
    ];
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps, { includePhoto: true });
    assert.ok(html.includes(TINY_PNG_PAYLOAD_FRAGMENT));
    assert.ok(html.includes('<h2>Fotos</h2>'));
  });

  it('opts.includePhoto: true também inclui clarifiedPhotos', () => {
    const s = newSession();
    s.clarifiedPhotos = [
      {
        id: 'c1',
        dataUrl: TINY_PNG,
        sourceIndex: 0,
        fileName: 'clarified.png',
        addedAt: new Date().toISOString(),
      },
    ];
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps, { includePhoto: true });
    assert.ok(html.includes(TINY_PNG_PAYLOAD_FRAGMENT));
  });
});

describe('buildIllustratedReportHtml — planta à escala', () => {
  it('opts.includeFloorPlan: false — seção/SVG da planta ausente mesmo com paredes completas', () => {
    const s = withWallLengths(newSession(), [4000, 3000, 4000, 3000]);
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps, { includeFloorPlan: false });
    assert.ok(!html.includes('class="fp-title"'));
    assert.ok(!html.includes('<h2>Planta à escala</h2>'));
  });

  it('sem paredes medidas (layout ok:false): seção da planta simplesmente ausente, sem erro', () => {
    const s = newSession();
    const steps = getMeasureSteps(s.surveyScope);
    let html;
    assert.doesNotThrow(() => {
      html = buildIllustratedReportHtml(s, steps);
    });
    assert.ok(!html.includes('<h2>Planta à escala</h2>'));
    assert.ok(!html.includes('class="fp-title"'));
  });

  it('paredes completas + includeFloorPlan padrão (true): planta SVG presente', () => {
    const s = withWallLengths(newSession(), [4000, 3000, 4000, 3000]);
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.ok(html.includes('<h2>Planta à escala</h2>'));
    assert.ok(html.includes('class="fp-title"'));
  });

  it('sessão legada sem proSequence (apenas medidas catalogadas wall_1..4): planta retangular clássica sem elevações por parede', () => {
    const s = withWallLengths(newSession(), [4000, 3000, 4000, 3000]);
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.ok(!html.includes('Modo Profissional'));
    assert.ok(!html.includes('Elevações por parede'));
    assert.ok(!html.includes('pfp-'));
    assert.ok(!html.includes('pev-'));
  });
});

describe('buildIllustratedReportHtml — Modo Profissional (planta + elevações por parede)', () => {
  it('sem nenhuma parede na sequência: seção de planta ausente (mesmo com session.proSequence=[])', () => {
    let s = newSession();
    s = setGuideViewMode(s, 'pro');
    const html = buildIllustratedReportHtml(s, stepsForSession(s));
    assert.ok(!html.includes('<h2>Planta à escala'));
    assert.ok(!html.includes('Elevações por parede'));
  });

  it('4 paredes fechadas + pé-direito padrão: seções de planta E elevações presentes, uma elevação por parede', () => {
    let s = newSession();
    s = setGuideViewMode(s, 'pro');
    for (const mm of [4000, 3000, 4000, 3000]) {
      const r = addProWall(s);
      s = recordTripleMeasure(r.session, r.item.lengthMeasureId, mm, mm, mm).session;
    }
    s = recordTripleMeasure(s, 'pro_ceiling_height_default', 2700, 2700, 2700).session;
    const html = buildIllustratedReportHtml(s, stepsForSession(s));
    assert.ok(html.includes('<h2>Planta à escala (Modo Profissional)</h2>'));
    assert.ok(html.includes('<h2>Elevações por parede</h2>'));
    // 4 SVGs de elevação, uma por parede (título "Parede N" de cada uma).
    for (const n of [1, 2, 3, 4]) {
      assert.match(html, new RegExp(`Parede ${n} ·`));
    }
  });

  it('opts.includeFloorPlan:false suprime as duas seções (planta e elevações), mesmo com paredes completas', () => {
    let s = newSession();
    s = setGuideViewMode(s, 'pro');
    const r = addProWall(s);
    s = recordTripleMeasure(r.session, r.item.lengthMeasureId, 4000, 4000, 4000).session;
    const html = buildIllustratedReportHtml(s, stepsForSession(s), { includeFloorPlan: false });
    assert.ok(!html.includes('<h2>Planta à escala'));
    assert.ok(!html.includes('Elevações por parede'));
  });

  it('porta hospedada aparece marcada na planta (cor de tipo) — diferença central em relação ao modo antigo', () => {
    let s = newSession();
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    const door = addProOpening(s, 'door', wall.item.id);
    s = recordTripleMeasure(door.session, door.item.offsetMeasureId, 500, 500, 500).session;
    const html = buildIllustratedReportHtml(s, stepsForSession(s));
    assert.match(html, new RegExp('stroke="' + drawingColor('door', 'sun') + '"'));
  });

  // Achado P2-5 da auditoria de UX: a tabela de paredes/ângulos era a única
  // forma de reconstruir a forma do ambiente fora do desenho SVG — útil
  // pro PDF impresso em preto e branco.
  it('tabela textual de paredes/ângulos + perímetro/área aparece abaixo da planta', () => {
    let s = newSession();
    s = setGuideViewMode(s, 'pro');
    for (const mm of [4000, 3000, 4000, 3000]) {
      const r = addProWall(s);
      s = recordTripleMeasure(r.session, r.item.lengthMeasureId, mm, mm, mm).session;
    }
    s = recordTripleMeasure(s, 'pro_ceiling_height_default', 2700, 2700, 2700).session;
    const html = buildIllustratedReportHtml(s, stepsForSession(s));
    assert.match(html, /Ângulo do canto/);
    for (const n of [1, 2, 3, 4]) {
      assert.match(html, new RegExp(`Parede ${n}</td><td>[^<]*</td><td>90°</td>`));
    }
    assert.match(html, /Perímetro: 14\.000 mm/);
  });
});

describe('exportHumanReport — glossário locationKind work', () => {
  it('coleta geral do imóvel não diz Obra inteira', () => {
    const s = {
      ...newSession(),
      locationKind: 'work',
      roomName: 'Levantamento geral 2304',
      workName: 'Casa Silva',
    };
    const text = exportHumanReport(s, stepsForSession(s));
    assert.match(text, /Coleta geral do imóvel: Levantamento geral 2304/);
    assert.doesNotMatch(text, /Obra inteira/);
  });

  it('cômodo permanece Cômodo no relatório de local room', () => {
    const s = { ...newSession(), locationKind: 'room', roomName: 'Suíte', workName: 'Casa Silva' };
    const text = exportHumanReport(s, stepsForSession(s));
    assert.match(text, /Cômodo: Suíte/);
    assert.doesNotMatch(text, /Coleta geral do imóvel:/);
  });
});

describe('exportHumanReport — Modo Profissional (seção "Percurso")', () => {
  it('sessão não-pro: nenhuma seção "Percurso" (guarda de regressão)', () => {
    const s = newSession();
    const text = exportHumanReport(s, stepsForSession(s));
    assert.ok(!text.includes('--- Percurso (Modo Profissional) ---'));
  });

  it('4 paredes + 1 porta: seção "Percurso" com comprimento, ângulo do canto, abertura hospedada, perímetro/área/fechamento', () => {
    let s = newSession();
    s = setGuideViewMode(s, 'pro');
    const wallIds = [];
    for (const mm of [4000, 3000, 4000, 3000]) {
      const r = addProWall(s);
      s = recordTripleMeasure(r.session, r.item.lengthMeasureId, mm, mm, mm).session;
      wallIds.push(r.item.id);
    }
    const door = addProOpening(s, 'door', wallIds[0]);
    s = recordTripleMeasure(door.session, door.item.offsetMeasureId, 500, 500, 500).session;
    const text = exportHumanReport(s, stepsForSession(s));
    assert.match(text, /--- Percurso \(Modo Profissional\) ---/);
    assert.match(text, /Parede 1: 4\.000 mm\s+→ canto 90°/);
    assert.match(text, /Porta 1 na Parede 1, 500 mm do canto esquerdo até a borda esquerda/);
    assert.match(text, /Perímetro: 14\.000 mm \(14,00 m\) · Área:/);
    assert.match(text, /Fechamento: percurso em andamento no guia\./);
  });
});

describe('exportCadBimJson — Modo Profissional (chave pro_sequence)', () => {
  it('sessão não-pro: pro_sequence é null (guarda de regressão)', () => {
    const s = newSession();
    const json = exportCadBimJson(s, stepsForSession(s));
    assert.equal(json.pro_sequence, null);
  });

  it('4 paredes fechadas + 1 janela: vértices, comprimento/ângulo por parede, perímetro/área — dado suficiente pra reconstruir a planta fora do app', () => {
    let s = newSession();
    s = setGuideViewMode(s, 'pro');
    const wallIds = [];
    for (const mm of [4000, 3000, 4000, 3000]) {
      const r = addProWall(s);
      s = recordTripleMeasure(r.session, r.item.lengthMeasureId, mm, mm, mm).session;
      wallIds.push(r.item.id);
    }
    const win = addProOpening(s, 'window', wallIds[1]);
    s = recordTripleMeasure(win.session, win.item.offsetMeasureId, 300, 300, 300).session;
    const json = exportCadBimJson(s, stepsForSession(s));
    assert.ok(json.pro_sequence);
    assert.equal(json.pro_sequence.perimeter_mm, 14000);
    assert.equal(json.pro_sequence.walls.length, 4);
    assert.equal(json.pro_sequence.walls[0].length_mm, 4000);
    assert.equal(json.pro_sequence.walls[0].interior_angle_deg, 90);
    assert.equal(json.pro_sequence.walls[0].turn_deg, 90);
    assert.equal(json.pro_sequence.walls[0].turn_direction, 'left');
    assert.equal(json.pro_sequence.vertices.length, 5); // N+1, mesmo critério do SVG
    assert.equal(json.pro_sequence.openings.length, 1);
    assert.equal(json.pro_sequence.openings[0].type_id, 'window');
    assert.equal(json.pro_sequence.openings[0].order, 1);
    assert.equal(json.pro_sequence.openings[0].host_wall_order, 2);
    assert.equal(json.pro_sequence.openings[0].offset_mm, 300);
  });
});

describe('buildIllustratedReportHtml — assinatura/confirmação do cliente', () => {
  it('opts.signature válido: nome escapado + fragmento da imagem + aviso de que não é assinatura digital certificada', () => {
    const s = newSession();
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps, {
      signature: { dataUrl: TINY_PNG, signerName: 'Maria Teste' },
    });
    assert.ok(html.includes('Maria Teste'));
    assert.ok(html.includes(TINY_PNG_PAYLOAD_FRAGMENT));
    assert.ok(html.includes('NÃO é uma assinatura digital certificada'));
    assert.ok(html.includes('<h2>Confirmação do cliente</h2>'));
  });

  it('opts.signature omitido: seção de confirmação/aviso ausente', () => {
    const s = newSession();
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.ok(!html.includes('<h2>Confirmação do cliente</h2>'));
    assert.ok(!html.includes('NÃO é uma assinatura digital certificada'));
  });

  it('opts.signature com dataUrl inválida: não lança, e o valor cru não aparece no HTML', () => {
    const s = newSession();
    const steps = getMeasureSteps(s.surveyScope);
    let html;
    assert.doesNotThrow(() => {
      html = buildIllustratedReportHtml(s, steps, {
        signature: { dataUrl: 'not-a-real-data-url', signerName: 'X' },
      });
    });
    assert.ok(!html.includes('not-a-real-data-url'));
    assert.ok(!html.includes('<h2>Confirmação do cliente</h2>'));
  });

  it('AUD-06: HTML gerado não contém <script> nem onclick= inline (100% compatível com CSP script-src self)', () => {
    const s = newSession();
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.ok(!html.toLowerCase().includes('<script'));
    assert.ok(!html.toLowerCase().includes('onclick='));
    assert.ok(html.includes('<button type="button" class="no-print">'));
  });

  it('AUD-03: grade de 10 mm preserva leituras de 997 mm e quantiza referência conservadora para 990 mm sem inflar vão para 1.000 mm', () => {
    let s = createSession({
      profileId: 'generic',
      settings: { locale: 'pt-BR', unit: 'mm', precisionMm: 10 },
    });
    s = setSurveyQuantity(s, 'door', 1);
    s = recordTripleMeasure(s, 'door_1_width', 997, 997, 997).session;
    const steps = getMeasureSteps(s.surveyScope);
    const html = buildIllustratedReportHtml(s, steps);
    assert.equal(s.measures.door_1_width.minMm, 997);
    assert.ok(!html.includes('1.000 mm'), 'Nunca deve publicar 997 mm como 1.000 mm');
    assert.ok(html.includes('997 mm / 997 mm / 997 mm'), 'Anexo conserva as 3 leituras de 997 mm');
    assert.ok(
      html.includes('997 mm (grade: 990 mm ↓)'),
      'Referência conservadora mostra observação 997 mm e quantização conservadora 990 mm'
    );
  });
});
