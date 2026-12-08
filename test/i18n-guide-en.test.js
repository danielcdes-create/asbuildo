/**
 * js/domain/i18n-guide-en.js — tradutor mecânico pt→en do guia, sem nenhum
 * teste dedicado antes desta rodada (achado médio #7 da auditoria 2026-07-25).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { guideEnFromPt, GUIDE_LEXICON } from '../js/domain/i18n-guide-en.js';
import { GUIDE_STEPS } from '../js/domain/guide.js';
import { PROFILES } from '../js/domain/profiles.js';

// Heurística: qualquer palavra com acentuação/cedilha pt-BR comum que ainda
// sobrevive no texto "traduzido" é sinal de que a tradução não pegou.
const PT_ACCENT_RE = /[a-zà-ÿ]*[çãõáéíóúâêôàü][a-zà-ÿ]*/i;

describe('guideEnFromPt', () => {
  it('preserva tokens do léxico técnico intocados', () => {
    for (const tok of GUIDE_LEXICON) {
      const en = guideEnFromPt(`prefixo ${tok} sufixo`);
      assert.ok(en.includes(tok), `${tok} deveria sobreviver intocado`);
    }
  });

  it('é determinístico e traduz efetivamente a entrada pt→en', () => {
    const pt = 'Parede 1 — comprimento (Cint / perímetro)';
    const en1 = guideEnFromPt(pt);
    const en2 = guideEnFromPt(pt);
    assert.equal(en1, en2);
    assert.notEqual(en1, pt);
    assert.match(en1, /Wall 1/i);
  });

  it('string vazia/nula passa direto', () => {
    assert.equal(guideEnFromPt(''), '');
    assert.equal(guideEnFromPt(null), null);
  });

  it('frase composta vence frase genérica mais curta que é substring dela (ordem por comprimento)', () => {
    // Bug real encontrado nesta auditoria: "profundidade" (genérica, mapeada
    // para "depth") vinha ANTES de "folga de profundidade" (composta,
    // mapeada para "depth clearance") na lista manual, então a genérica
    // consumia o texto primeiro e a composta nunca casava.
    const en = guideEnFromPt('folga de profundidade (parede → obstáculo)');
    assert.match(en, /depth clearance/);
    assert.doesNotMatch(en, /folga/i);
  });

  it('casa a variante capitalizada de uma frase mapeada só em minúsculo (case-sensitivity)', () => {
    // "pé-direito" (minúsculo) estava no dicionário, mas os títulos do guia
    // começam com "Pé-direito" (maiúsculo) — nunca casava antes do fix.
    const en = guideEnFromPt('Pé-direito — canto 1');
    assert.doesNotMatch(en, /Pé-direito/);
    assert.match(en, /Ceiling height/i);
  });

  it('as 5 descrições de perfil (profiles.js) traduzem sem sobra de palavra pt-BR acentuada (achado médio #11)', () => {
    const flagged = [];
    for (const [id, profile] of Object.entries(PROFILES)) {
      const en = guideEnFromPt(profile.description);
      if (PT_ACCENT_RE.test(en)) flagged.push({ id, en });
    }
    assert.deepEqual(
      flagged,
      [],
      `descrições com resíduo pt-BR: ${flagged.map((f) => `${f.id}: "${f.en}"`).join(' | ')}`
    );
  });

  it('todos os 158 títulos reais do guia traduzem sem sobra de palavra pt-BR acentuada', () => {
    const flagged = [];
    for (const step of GUIDE_STEPS) {
      if (!step.title) continue;
      const en = guideEnFromPt(step.title);
      if (PT_ACCENT_RE.test(en)) flagged.push({ id: step.id, pt: step.title, en });
    }
    assert.deepEqual(
      flagged,
      [],
      `títulos com resíduo pt-BR: ${flagged.map((f) => `${f.id}: "${f.en}"`).join(' | ')}`
    );
  });
});
