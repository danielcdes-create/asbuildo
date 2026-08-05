import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GUIDE_STEPS,
  getAllSteps,
  getMeasureSteps,
  getSections,
  toolMentionsPresent,
  getStepById,
} from '../js/domain/guide.js';

describe('guia as-built — cobertura e ferramentas', () => {
  it('tem etapas de medida e seções A–F relevantes', () => {
    const steps = getAllSteps();
    assert.ok(steps.length >= 20);
    const measures = getMeasureSteps();
    assert.ok(measures.length >= 10);
    const sections = getSections().join(' | ').toLowerCase();
    // Cobertura temática do guia (planta, alturas, aberturas, fixos, instalações, esquadro)
    assert.match(sections, /planta|perímetro|a\./i);
    assert.ok(
      steps.some((s) => /abertura|porta|janela/i.test(s.section + s.title)),
      'deve cobrir aberturas'
    );
    assert.ok(
      steps.some((s) => /altura|pé-direito|bancada/i.test(s.section + s.title)),
      'deve cobrir alturas'
    );
    assert.ok(
      steps.some((s) => /eletro|geladeira|fogão|fixo|bancada/i.test(s.section + s.title)),
      'deve cobrir fixos/eletros'
    );
    assert.ok(
      steps.some((s) => /instala|tomada|água|gás|mep/i.test(s.section + s.title + s.how)),
      'deve cobrir instalações'
    );
    assert.ok(
      steps.some((s) => /diagonal|esquadro/i.test(s.section + s.title)),
      'deve cobrir esquadro/diagonais'
    );
  });

  it('pé-direito: cantos, centro, pilar e plano de amostragem 100–150 cm', () => {
    const steps = getAllSteps();
    const blob = steps.map((s) => `${s.id} ${s.title} ${s.how}`).join('\n');
    assert.match(blob, /ceiling_corner_1/);
    assert.match(blob, /ceiling_corner_4/);
    assert.match(blob, /ceiling_center/);
    assert.match(blob, /ceiling_near_pillar|pilar estrutural/i);
    assert.match(blob, /100\s*[–-]\s*150\s*cm|1,0\s*a\s*1,5\s*m/i);
    assert.match(blob, /parede curta|ponto médio|extremos/i);
    assert.match(blob, /50\s*[–-]\s*100\s*cm|densif/i);
  });

  it('inclui procedimento de inclinação (Δh, %, razão, graus)', () => {
    const steps = getAllSteps();
    const blob = steps.map((s) => `${s.id} ${s.title} ${s.how}`).join('\n');
    assert.match(blob, /ceiling_slope_howto|inclinação/i);
    assert.match(blob, /Δh|delta/i);
    assert.match(blob, /arctan|razão|1:\s*\(|porcentagem|i\s*\(%\)/i);
  });

  it('cada etapa tem ilustração de exemplo mapeada', () => {
    const steps = getAllSteps();
    for (const s of steps) {
      assert.ok(s.image, `step ${s.id} deve ter image`);
      assert.match(s.image, /^assets\/guide\/.+\.svg$/);
    }
  });

  it('inclui coleta de rodapé (altura, espessura e intro multi-trecho)', () => {
    const steps = getAllSteps();
    const ids = steps.map((s) => s.id);
    assert.ok(ids.includes('baseboard_1_height'));
    assert.ok(ids.includes('baseboard_1_thickness'));
    assert.ok(ids.includes('baseboard_intro'));
    assert.ok(ids.includes('baseboard_2_height')); // catálogo tem 1..N
    // intro vem antes das medidas
    assert.ok(ids.indexOf('baseboard_intro') < ids.indexOf('baseboard_1_height'));
    const h = steps.find((s) => s.id === 'baseboard_1_height');
    assert.match(h.title + h.how, /rodapé|NPA|piso|N\/A|trecho/i);
    assert.equal(h.kind, 'measure');
    assert.equal(h.unit, 'mm');
    assert.equal(h.required, false);
    const th = steps.find((s) => s.id === 'baseboard_1_thickness');
    assert.equal(th.required, false);
  });

  it('menciona explicitamente Mileseey D9 Pro e trena de 5 m', () => {
    const m = toolMentionsPresent();
    assert.equal(m.hasD9, true);
    assert.equal(m.hasTape5m, true);
    const blob = GUIDE_STEPS.map((s) => s.toolTip).join('\n');
    assert.match(blob, /Mileseey D9 Pro/);
    assert.match(blob, /trena de 5\s*m/i);
  });

  it('getStepById resolve ids conhecidos', () => {
    assert.ok(getStepById('diagonal_1'));
    assert.equal(getStepById('nao_existe'), undefined);
  });

  it('cada step de medida tem unit mm e toolTip', () => {
    for (const s of getMeasureSteps()) {
      assert.equal(s.unit, 'mm');
      assert.ok(s.toolTip.length > 10);
      assert.ok(s.how.length > 10);
    }
  });
});
